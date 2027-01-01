<script setup lang="ts">
import { computed } from "vue";
import { slideColors } from "@composables/habitsYearRecap";

/**
 * What the year's look back is told in front of: two soft blobs in the page's
 * colour, drifting over dark blue, which take on a new shape with every page.
 * The idea is the quiz's.
 *
 * The blur is the expensive part, above all where there is no graphics card to
 * do it. So a shape is never changed: each is drawn once, and the next one fades
 * in over it. Letting one turn into the other redraws the blur for every frame.
 */
interface HabitsYearBackgroundProps {
  color: string;
  /** Which page this is. Another number is another shape. */
  page: number;
  /** Without the loose tiles, on a page that is full of tiles as it is. */
  bare?: boolean;
  /** Holds its breath while the story is stopped. */
  paused?: boolean;
  still?: boolean;
}

const {
  color,
  page,
  bare = false,
  paused = false,
  still = false,
} = defineProps<HabitsYearBackgroundProps>();

/** Random to look at, but the same every time for the same number. */
const scatter = (seed: number) => {
  const wave = Math.sin(seed * 127.1 + 11.7) * 43758.5453;

  return wave - Math.floor(wave);
};

const CORNERS = 9;

/** An uneven ring of corners. The blur makes something rounder of it. */
const shape = (seed: number) => {
  const corners = Array.from({ length: CORNERS }, (_, corner) => {
    const angle =
      ((corner + scatter(seed + corner) * 0.7) / CORNERS) * 2 * Math.PI;
    const reach = 26 + scatter(seed * 3 + corner) * 24;

    return `${(50 + Math.cos(angle) * reach).toFixed(1)}% ${(50 + Math.sin(angle) * reach).toFixed(1)}%`;
  });

  return `polygon(${corners.join(", ")})`;
};

const colors = computed(() => slideColors(color));

const blobs = computed(() => [
  {
    name: "near",
    backgroundColor: colors.value.near,
    clipPath: shape(page * 17 + 3),
  },
  {
    name: "far",
    backgroundColor: colors.value.far,
    clipPath: shape(page * 29 + 8),
  },
]);

/** A handful of loose days. Kept to the edges, where nothing is being read. */
const TILES = [
  { left: 84, top: 13, size: 2.6, turn: 18 },
  { left: 68, top: 17, size: 1.1, turn: -24 },
  { left: 92, top: 31, size: 1.4, turn: 40 },
  { left: 5, top: 16, size: 1.5, turn: -14 },
  { left: 88, top: 82, size: 1.9, turn: -32 },
  { left: 71, top: 91, size: 3, turn: 12 },
  { left: 42, top: 88, size: 1.2, turn: 52 },
  { left: 8, top: 86, size: 2.2, turn: -20 },
];
</script>

<template>
  <div
    class="absolute inset-0 overflow-hidden bg-space-blue"
    :class="[paused && 'paused', still && 'still']"
    aria-hidden="true"
  >
    <div
      v-for="blob in blobs"
      :key="blob.name"
      class="drift"
      :class="blob.name"
    >
      <Transition name="melt" :css="!still">
        <div :key="page" class="melt">
          <div class="blob-blur">
            <div
              class="size-full"
              :style="{
                backgroundColor: blob.backgroundColor,
                clipPath: blob.clipPath,
              }"
            />
          </div>
        </div>
      </Transition>
    </div>

    <span
      v-for="(tile, index) in bare ? [] : TILES"
      :key="index"
      class="tile"
      :style="{
        left: `${tile.left}%`,
        top: `${tile.top}%`,
        width: `${tile.size}em`,
        height: `${tile.size}em`,
        '--turn': `${tile.turn}deg`,
        animationDuration: `${7 + index * 1.3}s`,
        animationDelay: `${index * -2.1}s`,
      }"
    />
  </div>
</template>

<style scoped>
.drift {
  position: absolute;
  width: 190%;
  aspect-ratio: 1;
  animation: 13s ease-in-out infinite alternate;
  will-change: transform;
}

.near {
  top: -22%;
  left: -62%;
  animation-name: drift-near;
}

.far {
  right: -70%;
  bottom: -26%;
  animation-name: drift-far;
  animation-duration: 17s;
}

.melt {
  position: absolute;
  inset: 0;
  will-change: transform, opacity;
}

.melt-enter-active {
  transition:
    opacity 0.8s ease-out,
    transform 1.4s cubic-bezier(0.3, 1.3, 0.5, 1);
}

/* Later and slower out than the next one is in, or the dark would show between
   the two. */
.melt-leave-active {
  transition:
    opacity 0.8s ease-in 0.25s,
    transform 1.2s ease-in;
}

.melt-enter-from {
  opacity: 0;
  transform: scale(0.72) rotate(-35deg);
}

.melt-leave-to {
  opacity: 0;
  transform: scale(1.08) rotate(25deg);
}

.blob-blur {
  width: 100%;
  height: 100%;
  filter: blur(3em);
}

.tile {
  position: absolute;
  border-radius: 22%;
  background: rgb(255 255 255 / 0.13);
  transform: rotate(var(--turn));
  animation: float 8s ease-in-out infinite alternate;
}

.paused .drift,
.paused .tile {
  animation-play-state: paused;
}

.still .drift,
.still .tile {
  animation: none;
}

@keyframes drift-near {
  from {
    transform: translate(-3%, -2%) rotate(-10deg) scale(0.96);
  }
  to {
    transform: translate(9%, 7%) rotate(24deg) scale(1.1);
  }
}

@keyframes drift-far {
  from {
    transform: translate(3%, 3%) rotate(12deg) scale(1.08);
  }
  to {
    transform: translate(-9%, -7%) rotate(-26deg) scale(0.95);
  }
}

@keyframes float {
  from {
    transform: translateY(-0.9em) rotate(calc(var(--turn) - 14deg));
  }
  to {
    transform: translateY(0.9em) rotate(calc(var(--turn) + 14deg));
  }
}
</style>

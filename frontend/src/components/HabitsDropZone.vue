<script setup lang="ts">
import { computed } from "vue";

interface HabitsDropZoneProps {
  /**
   * What the board calls this zone. Written to the DOM as well, because a
   * finger sends no `dragover`: a touch drag finds the zone under the pointer
   * by hit-testing for this attribute.
   */
  zone: string;
  /** A lane across the board, or a seam down the side of a panel. */
  orientation: "row" | "seam";
  /** A drag is under way; zones are invisible otherwise. */
  active: boolean;
  /** The pointer is over this zone. */
  aimed?: boolean;
  /** Dropping here would leave the board exactly as it stands. */
  unchanged?: boolean;
  /** Only offered from `xl` up, where a row can hold two panels. */
  wideOnly?: boolean;
  /** The dragged habit's colour. The preview is drawn in it. */
  color: string;
  /** The row this drop would make, and which half the panel would take. */
  layout: "full" | "left" | "right";
  label: string;
  /**
   * The panel this drop would push into a row of its own, when the row being
   * joined is already full. Empty when nobody has to move.
   */
  bumped?: string;
}

const {
  zone,
  orientation,
  active,
  aimed = false,
  unchanged = false,
  wideOnly = false,
  color,
  layout,
  label,
  bumped = "",
} = defineProps<HabitsDropZoneProps>();

const emit = defineEmits<{ aim: []; drop: [] }>();

// Firefox shows the copy badge for the whole gesture unless every `dragover`
// says otherwise.
const over = (event: DragEvent) => {
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";

  emit("aim");
};

/** Lit only when a drop here would actually move something. */
const lit = computed(() => aimed && !unchanged);

/** Asleep until a drag starts, half-lit for a zone that leads nowhere. */
const shade = computed(() => {
  if (!active) return "pointer-events-none opacity-0";

  return unchanged ? "opacity-40" : "opacity-100";
});

/**
 * The strip the zone occupies.
 *
 * A lane straddles the gap above a row. A seam fills the gap beside a panel
 * exactly, rather than straddling its edge: a hairline drawn on a panel's own
 * edge reads as belonging to that panel, where the gap is the place actually
 * being offered. The `after` ring widens what the pointer has to hit without
 * moving what it sees.
 */
const band = computed(() =>
  orientation === "row"
    ? "h-10 -translate-y-1/2"
    : "w-4 after:absolute after:-inset-x-2 after:inset-y-0 after:content-['']",
);

/**
 * A hairline in the gap the panel would drop into. A lane and a seam are the same
 * rail turned ninety degrees, and that shape is the caption: one runs the width
 * of the board, the other stands between two panels.
 */
const rail = computed(() =>
  orientation === "row"
    ? ["w-full", lit.value ? "h-2.5" : "h-1.5"]
    : ["h-full", lit.value ? "w-2.5" : "w-1.5"],
);

/**
 * What the pill says. A full row has to make space, and which panel moves out of
 * it is the part that would otherwise be a surprise, so it is named outright.
 */
const caption = computed(() => {
  if (unchanged) return { key: "habits.drop.unchanged", values: {} };
  if (bumped) return { key: "habits.drop.bumps", values: { name: bumped } };

  return { key: "", values: {} };
});

/** The resulting row as bars: the dragged panel coloured, its neighbour grey. */
const bars = computed(() => {
  if (layout === "full") return [true];

  return layout === "left" ? [true, false] : [false, true];
});
</script>

<template>
  <div
    :data-zone="zone"
    :class="[
      'absolute z-10 items-center justify-center transition-opacity duration-200',
      wideOnly ? 'hidden xl:flex' : 'flex',
      shade,
      band,
    ]"
    @dragenter.prevent.stop="over"
    @dragover.prevent.stop="over"
    @drop.prevent.stop="emit('drop')"
  >
    <span
      class="pointer-events-none rounded-full transition-all duration-200 ease-out"
      :class="[rail, !lit && 'bg-light/15']"
      :style="
        lit
          ? { backgroundColor: color, boxShadow: `0 0 14px ${color}` }
          : undefined
      "
    />

    <!-- Floated over the rail, which stays a hairline and cannot carry a word. -->
    <div
      v-if="aimed"
      class="pointer-events-none absolute top-1/2 left-1/2 flex w-max -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-surface border bg-surface px-2 py-1 text-sm shadow-overlay"
      :class="!lit && 'border-hairline text-accent'"
      :style="lit ? { color, borderColor: color } : undefined"
    >
      <span class="flex h-2.5 w-12 gap-1">
        <span
          v-for="(taken, bar) in bars"
          :key="bar"
          class="flex-1 rounded-xs transition-colors"
          :class="!(taken && lit) && 'bg-light/25'"
          :style="taken && lit ? { backgroundColor: color } : undefined"
        />
      </span>

      <span>{{ caption.key ? $t(caption.key, caption.values) : label }}</span>
    </div>
  </div>
</template>

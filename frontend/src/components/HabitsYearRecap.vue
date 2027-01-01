<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import { formatNumber } from "@composables/habits";
import { drawYearImage } from "@composables/habitsYearImage";
import { yearSlides } from "@composables/habitsYearRecap";
import { useMediaQuery } from "@composables/mediaQuery";
import { useScrollLock } from "@composables/scrollLock";
import { useToast } from "@composables/toast";
import HabitsYearBackground from "@components/HabitsYearBackground.vue";
import HabitsYearSlide from "@components/HabitsYearSlide.vue";
import type { HabitYearRecap } from "@/types/Habit.ts";

/**
 * A year looked back on, told a page at a time like a story on a phone: it runs
 * by itself, a tap goes on or back, and holding a finger on it stops the clock.
 */
interface HabitsYearRecapProps {
  recap: HabitYearRecap | null;
}

const { recap } = defineProps<HabitsYearRecapProps>();

const show = defineModel<boolean>({ default: false });

const i18n = useI18n();
const { create } = useToast();

/** How long a page stays. The ones with a list on them take longer to read. */
const DURATIONS = {
  intro: 5000,
  active: 8000,
  top: 8000,
  totals: 9000,
  run: 7000,
  month: 8000,
  measure: 8000,
  compare: 8000,
  character: 7000,
  summary: 0,
};

/** A press longer than this was meant to hold the page, not to turn it. */
const HOLD = 250;

const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");

const stage = useTemplateRef<HTMLElement>("stage");
const page = useTemplateRef<InstanceType<typeof HabitsYearSlide>>("page");

const at = ref(0);
/** Stopped by the button or the space bar, until it is started again. */
const stopped = ref(false);
/** Stopped by a finger, for as long as it is down. */
const held = ref(false);
/** Told from the beginning again: the same pages, but new to the template. */
const showing = ref(0);

const slides = computed(() => (recap ? yearSlides(recap) : []));
const slide = computed(() => slides.value[at.value]);
const last = computed(() => at.value === slides.value.length - 1);

// The last page stays until it is closed, and so does every page for somebody
// who has asked for less movement: they turn them by hand.
const runs = computed(() => !reduced.value && !last.value);

const close = () => {
  show.value = false;
};

const go = (direction: number) => {
  at.value = Math.min(
    Math.max(at.value + direction, 0),
    slides.value.length - 1,
  );
};

const replay = () => {
  at.value = 0;
  stopped.value = false;
  showing.value += 1;
};

let pressedAt = 0;

const press = () => {
  pressedAt = performance.now();
  held.value = true;
};

const release = () => {
  held.value = false;
};

const turn = (event: MouseEvent, direction: number) => {
  // A click made with the keyboard has no press before it.
  if (event.detail > 0 && performance.now() - pressedAt > HOLD) return;

  go(direction);
};

const onKeydown = (event: KeyboardEvent) => {
  if (!show.value) return;

  // The two that turn the page do not count. One of them has the focus after
  // every tap, and the space bar would otherwise go on turning.
  const onButton =
    event.target instanceof HTMLElement &&
    event.target.closest("button:not(.turn)");

  if (event.key === "Escape") close();
  else if (event.key === "ArrowRight") go(1);
  else if (event.key === "ArrowLeft") go(-1);
  else if (event.key === " " && !onButton) {
    event.preventDefault();
    stopped.value = !stopped.value;
  } else if (event.key === "Tab") {
    // Kept inside: behind this is a page that cannot be seen.
    const buttons = [
      ...(stage.value?.querySelectorAll<HTMLElement>("button") ?? []),
    ];
    const edge = event.shiftKey ? buttons[0] : buttons[buttons.length - 1];

    if (
      document.activeElement === edge ||
      (event.shiftKey && document.activeElement === stage.value)
    ) {
      event.preventDefault();
      (event.shiftKey ? buttons[buttons.length - 1] : buttons[0])?.focus();
    }
  }
};

let cameFrom: Element | null = null;

// At once as well: this is loaded the first time it is opened, and by then it
// already is.
watch(
  show,
  async (open) => {
    if (!open) {
      if (cameFrom instanceof HTMLElement) cameFrom.focus();

      return;
    }

    cameFrom = document.activeElement;
    held.value = false;
    replay();

    await nextTick();
    stage.value?.focus();
  },
  { immediate: true },
);

onMounted(() => document.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => document.removeEventListener("keydown", onKeydown));

useScrollLock(show);

/**
 * Whether to hand the picture on rather than save it. Only where there is a
 * finger: a desktop may have a share sheet too, but a file is what is wanted.
 */
const canShare = (() => {
  try {
    return (
      window.matchMedia("(pointer: coarse)").matches &&
      !!navigator.canShare?.({
        files: [new File([""], "x.png", { type: "image/png" })],
      })
    );
  } catch {
    return false;
  }
})();

const drawing = ref(false);

const handOver = async () => {
  if (!recap || !page.value) return;

  const blob = await drawYearImage(recap, slide.value.color, {
    title: i18n.t("habits.year_recap.summary", { year: recap.year }),
    figures: page.value.figures,
    ranking: page.value.podium.map((habit) => ({
      name: habit.name,
      value: formatNumber(habit.done ?? 0, i18n.locale.value),
      color: habit.color,
    })),
    character: slides.value.some(({ kind }) => kind === "character")
      ? i18n.t(`habits.year_recap.characters.${recap.character}.name`)
      : null,
  });
  const file = new File([blob], `momentum-${recap.year}.png`, {
    type: "image/png",
  });

  if (canShare) {
    await navigator.share({ files: [file] });
    return;
  }

  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  // Not at once: the download has to have taken hold of it first.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

const share = () => {
  if (drawing.value) return;

  drawing.value = true;

  handOver()
    .catch((error: unknown) => {
      // Backing out of the share sheet is not a failure.
      if (error instanceof DOMException && error.name === "AbortError") return;

      create({
        body: i18n.t("habits.year_recap.share_failed"),
        variant: "danger",
        position: "bottom-start",
      });
    })
    .finally(() => {
      drawing.value = false;
    });
};
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-300"
      leave-active-class="transition-opacity duration-200"
      enter-from-class="opacity-0"
      leave-to-class="opacity-0"
    >
      <div
        v-if="show && recap && slide"
        class="fixed inset-0 z-1055 flex items-center justify-center bg-black/85"
        @click.self="close"
      >
        <!-- The whole screen wherever there is a finger, edge to edge, and a
             phone to look at on a desktop. -->
        <div
          ref="stage"
          role="dialog"
          aria-modal="true"
          tabindex="-1"
          :aria-label="$t('habits.year_recap.label', { year: recap.year })"
          class="stage relative size-full overflow-hidden text-white outline-none select-none"
        >
          <HabitsYearBackground
            class="scale"
            :color="slide.color"
            :page="at"
            :bare="slide.kind === 'intro' || last"
            :paused="stopped || held"
            :still="reduced"
          />

          <div
            :key="`${showing}-${at}`"
            class="scale column absolute inset-0 px-[1.6em] pt-[5em]"
            :class="last ? 'pb-[6.2em]' : 'pb-[2.6em]'"
            aria-live="polite"
          >
            <HabitsYearSlide
              ref="page"
              :recap="recap"
              :slide="slide"
              :still="reduced"
            />
          </div>

          <!-- Turning the page. Over the whole of it, a third to go back. -->
          <div
            class="absolute inset-0 flex touch-manipulation"
            @pointerdown="press"
            @pointerup="release"
            @pointercancel="release"
            @pointerleave="release"
            @contextmenu.prevent
          >
            <button
              type="button"
              class="turn w-1/3 justify-start"
              :disabled="at === 0"
              :aria-label="$t('habits.year_recap.previous')"
              @click="turn($event, -1)"
            >
              <iconify-icon icon="fa6-solid:chevron-left" />
            </button>
            <button
              type="button"
              class="turn grow justify-end"
              :disabled="last"
              :aria-label="$t('habits.year_recap.next')"
              @click="turn($event, 1)"
            >
              <iconify-icon icon="fa6-solid:chevron-right" />
            </button>
          </div>

          <div
            class="scale pointer-events-none absolute inset-x-0 top-0 p-[1em]"
          >
            <div
              class="flex gap-[0.25em]"
              role="img"
              :aria-label="
                $t('habits.year_recap.position', {
                  at: at + 1,
                  count: slides.length,
                })
              "
            >
              <span
                v-for="(part, index) in slides"
                :key="`${showing}-${index}`"
                class="h-[3px] grow overflow-hidden rounded-full bg-white/30"
              >
                <!-- The bar is the clock: the page turns when it is full, so
                     the two can never disagree about how long is left. -->
                <span
                  v-if="index <= at"
                  class="block h-full origin-left rounded-full bg-white"
                  :class="index === at && runs && 'animate-story'"
                  :style="
                    index === at && runs
                      ? {
                          animationDuration: `${DURATIONS[part.kind]}ms`,
                          animationPlayState:
                            stopped || held ? 'paused' : 'running',
                        }
                      : undefined
                  "
                  @animationend="index === at && go(1)"
                />
              </span>
            </div>

            <div class="mt-[0.5em] flex items-center">
              <span class="grow font-semibold text-white/85">
                <iconify-icon icon="fa6-solid:bolt" />
                {{ $t("habits.title") }} {{ recap.year }}
              </span>

              <button
                v-if="runs"
                type="button"
                class="control"
                :aria-label="
                  $t(
                    stopped
                      ? 'habits.year_recap.play'
                      : 'habits.year_recap.pause',
                  )
                "
                @click="stopped = !stopped"
              >
                <iconify-icon
                  :icon="stopped ? 'fa6-solid:play' : 'fa6-solid:pause'"
                />
              </button>
              <button
                type="button"
                class="control -mr-2"
                :aria-label="$t('habits.year_recap.close')"
                @click="close"
              >
                <iconify-icon icon="fa6-solid:xmark" class="text-xl" />
              </button>
            </div>
          </div>

          <div
            v-if="last"
            class="scale column absolute inset-x-0 bottom-0 flex gap-[0.7em] p-[1.6em]"
          >
            <button
              type="button"
              class="h-[3em] grow cursor-pointer rounded-lg bg-white font-bold text-dark-gray-900 outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 disabled:opacity-65"
              :disabled="drawing"
              @click="share"
            >
              <iconify-icon
                :icon="
                  canShare ? 'fa6-solid:share-nodes' : 'fa6-solid:download'
                "
              />
              {{
                $t(
                  canShare
                    ? "habits.year_recap.share"
                    : "habits.year_recap.save",
                )
              }}
            </button>
            <button
              type="button"
              class="h-[3em] cursor-pointer rounded-lg bg-white/15 px-[1.2em] font-bold outline-none hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white"
              @click="replay"
            >
              {{ $t("habits.year_recap.replay") }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.stage {
  container-type: size;
}

/* By what it is used with rather than by how wide it is: a tablet, or a phone
   turned on its side, is wide too, and a card would waste most of it. */
@media (hover: hover) and (pointer: fine) and (width >= 576px) {
  .stage {
    width: auto;
    height: min(52rem, 100dvh);
    border-radius: 1rem;
    aspect-ratio: 9 / 16;
  }
}

/* One size everything on a page is measured in. By the width or the height,
   whichever is scarcer, so that a page always fits without scrolling. */
.scale {
  font-size: clamp(8px, min(4.3cqw, 2.35cqh), 26px);
}

/* As wide as a phone held upright, in that size. Where there is more room than
   that it stands in the middle, and only the background goes to the edges. */
.column {
  max-width: 23.5em;
  margin-inline: auto;
}

.turn {
  display: flex;
  align-items: center;
  padding-inline: 0.75rem;
  outline: none;
  cursor: pointer;
  color: transparent;
  transition: color 150ms;
}

.turn:disabled {
  cursor: default;
}

.turn:focus-visible:not(:disabled) {
  color: white;
}

@media (hover: hover) {
  .turn:hover:not(:disabled) {
    color: rgb(255 255 255 / 0.7);
  }
}

.control {
  display: flex;
  width: 2.5rem;
  height: 2.5rem;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  outline: none;
  cursor: pointer;
  pointer-events: auto;
}

.control:focus-visible {
  box-shadow: 0 0 0 2px white;
}
</style>

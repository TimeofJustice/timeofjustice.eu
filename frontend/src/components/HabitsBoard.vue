<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { useMediaQuery } from "@composables/mediaQuery";
import {
  applyLanding,
  boardLandings,
  liftPanel,
  packRows,
  sameArrangement,
} from "@composables/habitsBoard";
import { resetViews } from "@composables/habitsView";
import HabitsBoardPanel from "@components/HabitsBoardPanel.vue";
import HabitsDropZone from "@components/HabitsDropZone.vue";
import type { BoardLanding } from "@composables/habitsBoard";
import type { Habit, HabitEntries } from "@/types/Habit.ts";

interface HabitsBoardProps {
  /** In the order they are laid out; `wide` decides who gets a whole row. */
  habits: Habit[];
  entries: HabitEntries;
  /** Readings from before the year, for the measurements' trend lines. */
  carried?: HabitEntries;
  year: number;
  today: string;
  loading?: boolean;
  /**
   * Whether the panels can be rearranged. The archive shows the same panels
   * read-only: its running order is not something anybody arranges.
   */
  sortable?: boolean;
}

const {
  habits,
  entries,
  carried = {},
  year,
  today,
  loading = false,
  sortable = true,
} = defineProps<HabitsBoardProps>();

const emit = defineEmits<{
  edit: [habit: Habit];
  select: [habit: Habit, date: string];
  /** The finished arrangement, ready to be saved. */
  arrange: [habits: Habit[]];
}>();

/** The `xl` breakpoint, where two panels can share a row. */
const isWide = useMediaQuery("(min-width: 1200px)");

/** The board as it is laid out on screen. `wide` is what pairs panels up. */
const rows = computed(() => packRows(habits, isWide.value));

const dragged = ref<Habit | null>(null);

/** The zone the pointer is currently over, by key. */
const aimed = ref<string | null>(null);

/**
 * The board a drop lands on: the rows with the dragged panel lifted out. The
 * panel stays on screen, faded, so what is aimed at and what is arranged are
 * not the same board.
 */
const lifted = computed(() => liftPanel(rows.value, dragged.value?.id ?? null));

/** Every zone and what dropping on it would mean. See `habitsBoard`. */
const landings = computed(() =>
  boardLandings(
    rows.value,
    lifted.value,
    dragged.value?.id ?? null,
    isWide.value,
  ),
);

/**
 * Shared, so a habit with nothing logged keeps the same `values` prop from one
 * render to the next. A fresh `{}` would count as a change and rebuild its grid.
 */
const NO_VALUES: Record<string, number> = Object.freeze({});

const valuesOf = (habit: Habit) => entries[String(habit.id)] ?? NO_VALUES;

const carriedOf = (habit: Habit) => carried[String(habit.id)] ?? NO_VALUES;

/**
 * The drag image: a chip naming the habit, instead of the browser's snapshot of
 * the grip button.
 *
 * Built by hand because `setDragImage` only counts during `dragstart` itself,
 * and a node Vue is asked for there does not exist until the tick after. The
 * browser photographs it once, so it waits off-screen and goes on the next frame.
 */
const chipFor = (habit: Habit, floating = false) => {
  const chip = document.createElement("div");

  chip.textContent = habit.name;
  chip.style.cssText = `
    position: fixed; top: 0; left: 0; z-index: 60;
    ${floating ? "pointer-events: none;" : "transform: translate(-1000px, -1000px);"}
    padding: 0.35rem 0.85rem 0.35rem 1.85rem;
    border: 1px solid ${habit.color};
    border-radius: 9999px;
    background: var(--color-surface);
    color: var(--color-light);
    font: 500 0.875rem/1.3 Inter, sans-serif;
    white-space: nowrap;
    box-shadow: var(--shadow-overlay);
  `;

  const dot = document.createElement("span");

  dot.style.cssText = `
    position: absolute; left: 0.7rem; top: 50%;
    width: 0.7rem; height: 0.7rem; margin-top: -0.35rem;
    border-radius: 9999px; background: ${habit.color};
  `;

  chip.append(dot);
  document.body.append(chip);

  return chip;
};

/**
 * A drag being run by hand, for a finger or a pen.
 *
 * The browser's own drag and drop is a mouse affair: no `dragstart` ever
 * arrives from a touch, so the board would sit there while the page scrolled
 * underneath. Everything below is the same gesture driven from pointer events
 * instead, which is why it reuses the zones, the landings and `drop()` whole
 * rather than handing the board to a sorting library: those zones are not a
 * list to reorder. They also say which panels share a row, and that is the
 * thing being arranged.
 */
const touchId = ref<number | null>(null);

/** The chip that follows the finger, standing in for the drag image. */
let floatingChip: HTMLElement | null = null;

/** Where the finger last was, so the edge scroll can re-aim without a move. */
let pointer = { x: 0, y: 0 };
let scrolling = 0;

/**
 * What actually scrolls. The layout keeps the page in a box of its own and the
 * window never moves, so it is looked for rather than assumed.
 */
let scroller: Element | null = null;

const scrollerOf = (from: Element | null) => {
  for (let box = from; box; box = box.parentElement) {
    if (
      box.scrollHeight > box.clientHeight &&
      /auto|scroll/.test(getComputedStyle(box).overflowY)
    ) {
      return box;
    }
  }

  return document.scrollingElement;
};

/** How close to the top or bottom of the window the board starts scrolling. */
const EDGE = 96;

/** How fast it scrolls there, at most, in pixels a frame. */
const EDGE_SPEED = 16;

const placeChip = () => {
  // Above the finger rather than under it, where it would be covered.
  if (floatingChip) {
    floatingChip.style.transform = `translate(${pointer.x - 24}px, ${pointer.y - 44}px)`;
  }
};

/**
 * The zone under a point, by the name it writes to the DOM. `elementFromPoint`
 * rather than the board's own geometry: the zones already know where they are.
 */
const zoneAt = (x: number, y: number) =>
  document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-zone]")?.dataset
    .zone ?? null;

const aimAt = (x: number, y: number) => {
  const zone = zoneAt(x, y);

  // Off every zone: nothing is aimed at, so letting go leaves the board alone.
  if (zone === null) aimed.value = null;
  else aim(zone);
};

/**
 * Scrolls the page while the finger is held near the top or the bottom of it.
 * A year of habits is taller than a phone, and a finger cannot reach a row that
 * is not on the screen.
 */
const edgeScroll = () => {
  scrolling = requestAnimationFrame(edgeScroll);

  const height = window.innerHeight;
  let by = 0;

  if (pointer.y < EDGE) by = -EDGE_SPEED * (1 - pointer.y / EDGE);
  else if (pointer.y > height - EDGE) {
    by = EDGE_SPEED * (1 - (height - pointer.y) / EDGE);
  }

  if (by === 0) return;

  scroller?.scrollBy(0, by);

  // The board has moved under a finger that has not: whatever is under it now
  // is what a drop would land on.
  aimAt(pointer.x, pointer.y);
};

const onPointerMove = (event: PointerEvent) => {
  if (event.pointerId !== touchId.value) return;

  pointer = { x: event.clientX, y: event.clientY };

  placeChip();
  aimAt(pointer.x, pointer.y);
};

const endTouch = () => {
  window.removeEventListener("pointermove", onPointerMove);
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("pointercancel", onPointerCancel);
  cancelAnimationFrame(scrolling);

  floatingChip?.remove();
  floatingChip = null;
  touchId.value = null;
};

function onPointerUp(event: PointerEvent) {
  if (event.pointerId !== touchId.value) return;

  endTouch();
  drop();
}

function onPointerCancel(event: PointerEvent) {
  if (event.pointerId !== touchId.value) return;

  // A cancelled gesture is not a drop: the panel goes back where it was.
  endTouch();
  stop();
}

const grab = (event: PointerEvent, habit: Habit) => {
  // The mouse has the browser's own drag, which draws a proper drag image and
  // scrolls the page by itself.
  if (event.pointerType === "mouse" || touchId.value !== null) return;

  touchId.value = event.pointerId;
  dragged.value = habit;
  pointer = { x: event.clientX, y: event.clientY };
  scroller = scrollerOf(event.target as Element | null);

  floatingChip = chipFor(habit, true);
  placeChip();

  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);

  scrolling = requestAnimationFrame(edgeScroll);
};

// A page left mid-drag would otherwise keep its listeners and its chip.
onBeforeUnmount(() => {
  if (touchId.value !== null) endTouch();

  resetViews();
});

const start = (event: DragEvent, habit: Habit) => {
  // Android fires a native drag from a long press on a draggable element, on
  // top of the one the finger has already begun. One gesture, one drag.
  if (touchId.value !== null) {
    event.preventDefault();

    return;
  }

  // Firefox abandons a drag whose `dragstart` set no data, though nothing reads
  // it back.
  event.dataTransfer?.setData("text/plain", String(habit.id));

  if (event.dataTransfer) {
    const chip = chipFor(habit);

    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setDragImage(chip, 24, 18);

    requestAnimationFrame(() => chip.remove());
  }

  dragged.value = habit;
};

const stop = () => {
  dragged.value = null;
  aimed.value = null;
};

// `aim` and `drop` are both used by the touch handlers above and declared below
// them. That is fine: nothing up there runs during setup, only once a finger is
// actually on a grip.

// `dragover` fires for every pointer move, and nearly all of them land on the
// zone that is already aimed at.
const aim = (zone: string) => {
  if (!dragged.value || aimed.value === zone) return;

  aimed.value = zone;
};

const settled = (arranged: Habit[]) => sameArrangement(arranged, habits);

/** The board as it would stand if the drag ended on this zone. */
const arrangeWith = (landing: BoardLanding) => {
  const moving = dragged.value;

  return moving
    ? applyLanding(lifted.value, landing, moving, isWide.value)
    : habits;
};

/**
 * The zones that would put the panel back where it already is. Every panel
 * carries zones on both sides, so several always lead nowhere; they render
 * half-lit. Only the panel being dragged decides this, never the pointer, so it
 * is settled once when the drag picks up.
 */
const unchangedZones = computed(() => {
  const idle = new Set<string>();

  if (!dragged.value) return idle;

  for (const [zone, landing] of landings.value) {
    if (settled(arrangeWith(landing))) idle.add(zone);
  }

  return idle;
});

const drop = () => {
  const landing = aimed.value ? landings.value.get(aimed.value) : undefined;

  // Before `stop()`, which is what clears `dragged` out from under `arrangeWith`.
  const arranged = dragged.value && landing ? arrangeWith(landing) : habits;

  stop();

  // Nothing moved: not worth a request.
  if (!settled(arranged)) emit("arrange", arranged);
};

/** What the zone currently aimed at would do, or null between zones. */
const aiming = computed(() =>
  dragged.value && aimed.value
    ? (landings.value.get(aimed.value) ?? null)
    : null,
);

/**
 * The outline each panel wears while a seam is aimed at: the dragged habit's own
 * colour around the one it would pair with, and a plain one around the one that
 * would be pushed into a row of its own to make space.
 */
const outlineOf = (habit: Habit) => {
  if (aiming.value?.partner === habit.id) return dragged.value?.color;
  if (aiming.value?.bumped === habit.id) return "var(--color-accent)";

  return undefined;
};

/**
 * Which half of the row a seam would give the panel, for the pill's bars. A
 * seam is a caret, so the middle of a full row hands over the right-hand half
 * while the same seam one panel along hands over the left: only the landing
 * knows which, and drawing it from the zone's position used to get it wrong.
 */
const layoutOf = (zone: string) => landings.value.get(zone)?.side ?? "left";

/** The panel a drop would move out of the way, so the pill can name it. */
const bumpedName = computed(
  () => habits.find((habit) => habit.id === aiming.value?.bumped)?.name ?? "",
);
</script>

<template>
  <!-- Without this a drag selects text across every year grid it passes over. -->
  <div class="flex flex-col gap-4" :class="dragged && 'select-none'">
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="relative flex flex-col gap-4 xl:flex-row xl:items-start"
    >
      <!-- Straddling the gap above the row: the panel arrives as a row of its own. -->
      <HabitsDropZone
        v-if="sortable"
        class="inset-x-0 top-0 -mt-2"
        :zone="`row-${index}`"
        orientation="row"
        layout="full"
        :active="!!dragged"
        :aimed="aimed === `row-${index}`"
        :unchanged="unchangedZones.has(`row-${index}`)"
        :color="dragged?.color ?? ''"
        :label="$t('habits.drop.own_row')"
        @aim="aim(`row-${index}`)"
        @drop="drop"
      />

      <div
        v-for="(habit, position) in row"
        :key="habit.id"
        class="relative min-w-0 flex-1"
      >
        <!-- Beside every panel, not only between two: this is the way back
             from a whole row to half of one. Inset top and bottom so it does
             not reach into the bands above and below, which are the other
             thing being aimed at. -->
        <HabitsDropZone
          v-if="sortable && landings.has(`share-${habit.id}`)"
          class="top-4 -left-4 h-[calc(100%-2rem)]"
          :zone="`share-${habit.id}`"
          orientation="seam"
          :layout="layoutOf(`share-${habit.id}`)"
          wide-only
          :active="!!dragged"
          :aimed="aimed === `share-${habit.id}`"
          :unchanged="unchangedZones.has(`share-${habit.id}`)"
          :color="dragged?.color ?? ''"
          :label="$t('habits.drop.share_row')"
          :bumped="aimed === `share-${habit.id}` ? bumpedName : ''"
          @aim="aim(`share-${habit.id}`)"
          @drop="drop"
        />

        <!-- And down the right edge of the last one, so a row can be joined
             from that side too. -->
        <HabitsDropZone
          v-if="
            sortable &&
            position === row.length - 1 &&
            landings.has(`end-${index}`)
          "
          class="top-4 -right-4 h-[calc(100%-2rem)]"
          :zone="`end-${index}`"
          orientation="seam"
          :layout="layoutOf(`end-${index}`)"
          wide-only
          :active="!!dragged"
          :aimed="aimed === `end-${index}`"
          :unchanged="unchangedZones.has(`end-${index}`)"
          :color="dragged?.color ?? ''"
          :label="$t('habits.drop.share_row')"
          :bumped="aimed === `end-${index}` ? bumpedName : ''"
          @aim="aim(`end-${index}`)"
          @drop="drop"
        />

        <HabitsBoardPanel
          :habit="habit"
          :year="year"
          :values="valuesOf(habit)"
          :carried="carriedOf(habit)"
          :today="today"
          :loading="loading"
          :dragging="dragged?.id === habit.id"
          :outline="outlineOf(habit)"
          :sortable="sortable"
          @edit="emit('edit', habit)"
          @select="emit('select', habit, $event)"
          @dragstart="start($event, habit)"
          @dragend="stop"
          @grab="grab($event, habit)"
        />
      </div>

      <!-- A row of its own at the very bottom, below the last row. -->
      <HabitsDropZone
        v-if="sortable && index === rows.length - 1"
        class="inset-x-0 top-full mt-2"
        zone="row-last"
        orientation="row"
        layout="full"
        :active="!!dragged"
        :aimed="aimed === 'row-last'"
        :unchanged="unchangedZones.has('row-last')"
        :color="dragged?.color ?? ''"
        :label="$t('habits.drop.own_row')"
        @aim="aim('row-last')"
        @drop="drop"
      />
    </div>
  </div>
</template>

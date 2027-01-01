<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  fromIsoDate,
  monthGrid,
  shiftDay,
  shiftMonth,
} from "@composables/calendar";
import { FOCUS_RING } from "./focus";

export interface UiCalendarProps {
  /** The first and last day that may be picked, as "YYYY-MM-DD". */
  min?: string;
  max?: string;
  /** Today, for the ring around it. */
  today?: string;
}

const { min, max, today } = defineProps<UiCalendarProps>();

/** The picked day, as "YYYY-MM-DD". */
const model = defineModel<string | null>({ default: null });

const emit = defineEmits<{ pick: [day: string] }>();

const i18n = useI18n();

/** Years on one page: as many as there are months, so both fill the same grid. */
const YEARS = 12;

/**
 * What is being chosen. The heading leads from the days out to the months and on
 * to the years; choosing one leads back in.
 */
const view = ref<"days" | "months" | "years">("days");

/** The day the keyboard is on. Its month is the one on screen. */
const cursor = ref(model.value || today || max || "2000-01-01");

watch(model, (day) => {
  if (day) cursor.value = day;
});

const year = computed(() => Number(cursor.value.slice(0, 4)));
const month = computed(() => Number(cursor.value.slice(5, 7)) - 1);

const firstYear = computed(() => Math.floor(year.value / YEARS) * YEARS);

const named = (day: string, options: Intl.DateTimeFormatOptions) =>
  fromIsoDate(day).toLocaleDateString(i18n.locale.value, options);

/** Any Monday and the six days after it. */
const weekdays = computed(() =>
  Array.from({ length: 7 }, (_, index) =>
    named(shiftDay("2024-01-01", index), { weekday: "short" }),
  ),
);

/** Whether none of a stretch of days may be picked. */
const outside = (from: string, to: string) =>
  (!!max && from > max) || (!!min && to < min);

const clamp = (day: string) => {
  if (min && day < min) return min;
  if (max && day > max) return max;

  return day;
};

interface Cell {
  key: string;
  label: string;
  title?: string;
  /** Where the keyboard lands when this one is chosen. */
  day: string;
  selected: boolean;
  /** Under the keyboard: the one cell that Tab reaches. */
  current: boolean;
  /** The day, month or year it is now. */
  now: boolean;
  /** Belongs to the month before or after. */
  faded: boolean;
  disabled: boolean;
}

const pad = (number: number, length = 2) =>
  String(number).padStart(length, "0");

const cells = computed<Cell[]>(() => {
  if (view.value === "days") {
    const shown = cursor.value.slice(0, 7);

    return monthGrid(year.value, month.value).map((day) => ({
      key: day,
      label: String(Number(day.slice(8))),
      title: named(day, { dateStyle: "full" }),
      day,
      selected: day === model.value,
      current: day === cursor.value,
      now: day === today,
      faded: day.slice(0, 7) !== shown,
      disabled: outside(day, day),
    }));
  }

  // Months and years are the same thing one size apart: a stretch of days that
  // starts with a prefix.
  const stretches =
    view.value === "months"
      ? Array.from({ length: 12 }, (_, index) => {
          const key = `${pad(year.value, 4)}-${pad(index + 1)}`;

          return {
            key,
            label: named(`${key}-01`, { month: "short" }),
            title: named(`${key}-01`, { month: "long", year: "numeric" }),
            day: shiftMonth(cursor.value, index - month.value),
            from: `${key}-01`,
            to: `${key}-31`,
          };
        })
      : Array.from({ length: YEARS }, (_, index) => {
          const key = pad(firstYear.value + index, 4);

          return {
            key,
            label: String(firstYear.value + index),
            title: undefined,
            day: shiftMonth(
              cursor.value,
              (firstYear.value + index - year.value) * 12,
            ),
            from: `${key}-01-01`,
            to: `${key}-12-31`,
          };
        });

  return stretches.map(({ key, label, title, day, from, to }) => ({
    key,
    label,
    title,
    day: clamp(day),
    // The one on screen, not the one the picked day is in: paged to another
    // year, that would leave twelve months with none of them marked.
    selected: cursor.value.startsWith(key),
    current: cursor.value.startsWith(key),
    now: !!today?.startsWith(key),
    faded: false,
    disabled: outside(from, to),
  }));
});

const heading = computed(() => {
  if (view.value === "years") {
    return `${firstYear.value} – ${firstYear.value + YEARS - 1}`;
  }

  return view.value === "months"
    ? String(year.value)
    : named(cursor.value, { month: "long", year: "numeric" });
});

/** How many months one press of an arrow turns. */
const page = computed(
  () => ({ days: 1, months: 12, years: 12 * YEARS })[view.value],
);

/** Whether there is anything to pick on the page before, or the one after. */
const canTurn = (direction: number) => {
  if (view.value === "years") {
    const from = firstYear.value + direction * YEARS;

    return !outside(
      `${pad(from, 4)}-01-01`,
      `${pad(from + YEARS - 1, 4)}-12-31`,
    );
  }

  const there = shiftMonth(cursor.value, direction * page.value);

  return view.value === "months"
    ? !outside(`${there.slice(0, 4)}-01-01`, `${there.slice(0, 4)}-12-31`)
    : !outside(`${there.slice(0, 7)}-01`, `${there.slice(0, 7)}-31`);
};

const turn = (direction: number) => {
  if (!canTurn(direction)) return;

  cursor.value = clamp(shiftMonth(cursor.value, direction * page.value));
};

const grid = useTemplateRef<HTMLElement>("grid");

/** Puts the keyboard on the current cell, which is a new one after every move. */
const focus = async () => {
  await nextTick();

  grid.value
    ?.querySelector<HTMLElement>("[tabindex='0']")
    ?.focus({ preventScroll: true });
};

defineExpose({ focus });

const zoomOut = () => {
  view.value = { days: "months", months: "years", years: "days" }[
    view.value
  ] as typeof view.value;
};

const choose = (cell: Cell) => {
  if (cell.disabled) return;

  cursor.value = cell.day;

  if (view.value === "days") {
    model.value = cell.day;
    emit("pick", cell.day);
    return;
  }

  view.value = view.value === "years" ? "months" : "days";

  // The cell that was pressed is gone, and the focus would go with it.
  focus();
};

/** The arrows walk the cells, whichever size they are. */
const onKeydown = (event: KeyboardEvent) => {
  const row = view.value === "days" ? 7 : 3;

  const moves: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -row,
    ArrowDown: row,
  };

  const move = moves[event.key];

  if (move !== undefined) {
    event.preventDefault();

    const unit = { days: 0, months: 1, years: 12 }[view.value];

    cursor.value = clamp(
      unit === 0
        ? shiftDay(cursor.value, move)
        : shiftMonth(cursor.value, move * unit),
    );
    focus();
  }

  if (event.key === "PageUp" || event.key === "PageDown") {
    event.preventDefault();
    turn(event.key === "PageUp" ? -1 : 1);
    focus();
  }
};
</script>

<template>
  <div class="flex flex-col gap-2 select-none">
    <div class="flex items-center gap-1">
      <UiButton
        variant="tertiary"
        square
        :disabled="!canTurn(-1)"
        :title="$t('general.calendar.previous')"
        @click="turn(-1)"
      >
        <iconify-icon icon="fa6-solid:chevron-left" />
      </UiButton>

      <UiButton
        variant="tertiary"
        class="min-w-0 grow px-1 font-semibold"
        :title="$t(`general.calendar.from_${view}`)"
        @click="zoomOut"
      >
        <span aria-live="polite">{{ heading }}</span>
        <iconify-icon
          icon="fa6-solid:chevron-down"
          class="ml-1.5 text-[0.65em] opacity-65 transition-transform duration-200"
          :class="view === 'years' && 'rotate-180'"
        />
      </UiButton>

      <UiButton
        variant="tertiary"
        square
        :disabled="!canTurn(1)"
        :title="$t('general.calendar.next')"
        @click="turn(1)"
      >
        <iconify-icon icon="fa6-solid:chevron-right" />
      </UiButton>
    </div>

    <!-- One height for all three, so the calendar never moves while it is being
         paged through: seven rows of days, or four of months and years. -->
    <div ref="grid" class="flex h-60 flex-col" @keydown="onKeydown">
      <div
        v-if="view === 'days'"
        class="grid h-7 shrink-0 grid-cols-7 items-center text-center text-xs text-accent"
        aria-hidden="true"
      >
        <span v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span>
      </div>

      <div
        class="grid min-h-0 grow auto-rows-fr"
        :class="view === 'days' ? 'grid-cols-7 gap-0.5' : 'grid-cols-3 gap-1.5'"
      >
        <button
          v-for="cell in cells"
          :key="cell.key"
          type="button"
          class="cursor-pointer rounded-md text-sm tabular-nums transition-colors duration-100 disabled:cursor-default disabled:opacity-30"
          :class="[
            FOCUS_RING,
            cell.selected
              ? 'bg-success font-semibold text-white'
              : 'enabled:hover:bg-light/10',
            !cell.selected && cell.faded && 'text-accent/85',
            cell.now && !cell.selected && 'ring-1 ring-light/40 ring-inset',
          ]"
          :tabindex="cell.current ? 0 : -1"
          :disabled="cell.disabled"
          :aria-label="cell.title"
          :aria-pressed="cell.selected"
          :aria-current="cell.now ? 'date' : undefined"
          @click="choose(cell)"
        >
          {{ cell.label }}
        </button>
      </div>
    </div>
  </div>
</template>

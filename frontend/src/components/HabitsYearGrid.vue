<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import {
  fillOf,
  formatNumber,
  goalRange,
  GRID,
  gridBlocks,
  gridHeight,
  inPeriod,
  rangeColumns,
  rangePeriod,
  splitWeeks,
  LEVEL_MIX,
  levelColor,
  levelInk,
  monthColumns,
  OVER_RING,
  restRing,
  weekdayOf,
  yearWeeks,
} from "@composables/habits";
import type { TrendRange } from "@composables/habits";
import type { Habit, HabitDay } from "@/types/Habit.ts";

interface HabitsYearGridProps {
  habit: Habit;
  year: number;
  /** "YYYY-MM-DD" -> value, for this habit and this year only. */
  values: Record<string, number>;
  /** Today's date, so the current day can be marked and later ones ruled out. */
  today: string;
  /** How much of the year is on screen, and how far back from the live week. */
  range?: TrendRange;
  back?: number;
}

const {
  habit,
  year,
  values,
  today,
  range = "year",
  back = 0,
} = defineProps<HabitsYearGridProps>();

const emit = defineEmits<{ select: [date: string] }>();

const i18n = useI18n();

const weeks = computed(() => yearWeeks(habit, year, values, today));

/**
 * How wide the grid has to play with. Measured rather than guessed: the panel
 * is half a row on a wide screen and a whole one on a narrow, and how many
 * blocks the year needs follows from that and nothing else.
 */
const frame = useTemplateRef<HTMLElement>("frame");
const available = ref(0);

let observer: ResizeObserver | undefined;

onMounted(() => {
  if (!frame.value) return;

  observer = new ResizeObserver(([entry]) => {
    available.value = entry.contentRect.width;
  });

  observer.observe(frame.value);
});

onBeforeUnmount(() => observer?.disconnect());

/**
 * The year, cut into the stacked blocks it is drawn in, each with the months
 * that sit above it. One block on anything but a phone.
 */
const blocks = computed(() =>
  splitWeeks(weeks.value, gridBlocks(width.value)).map((columns) => ({
    columns,
    months: monthColumns(columns),
  })),
);

/** The measured width, or a wide panel's until there is a measurement. */
const width = computed(() => available.value || GRID.columns * 20);

/**
 * What every range stands at: the height of the year. Switching the range, or
 * stepping from a month of four weeks to one of six, then never moves the
 * panels below.
 */
const height = computed(() => `${gridHeight(width.value)}px`);

/** The month or week on screen. Null for the year. */
const period = computed(() => rangePeriod(year, today, range, back));

const columns = computed(() => rangeColumns(weeks.value, period.value));

/**
 * A week, or a month with the room for it, is one strip of days: a tile each,
 * filled from the bottom by how much of the goal was reached.
 *
 * A wide panel is flat, and a calendar is not. Squares big enough to fill its
 * width made it twice as tall as its neighbour, and smaller ones left it mostly
 * margin. The strip takes the width and keeps the height of the year.
 */
const strip = computed(() => {
  // The same line the year draws: one block is a flat panel, stacked ones are
  // a phone, with the height a calendar needs.
  const wide = gridBlocks(width.value) === 1;

  return columns.value && (range === "week" || wide)
    ? columns.value.flat().filter((day) => day.date && !outside(day))
    : null;
});

/**
 * A month on a phone, as the calendar it is usually read in: weekdays across,
 * weeks down, squares big enough to hit with a thumb.
 */
const calendar = computed(() => (strip.value ? null : columns.value));

const stripStyle = computed(() => ({
  height: height.value,
}));

const narrowWeekday = computed(
  () => new Intl.DateTimeFormat(i18n.locale.value, { weekday: "narrow" }),
);

/** Thirty-one columns have room for a letter, seven for the day in full. */
const stripHead = (day: HabitDay) =>
  range === "week"
    ? `${i18n.t(`habits.weekdays.${weekdayOf(day.date!)}`)} ${dayNumber(day)}`
    : narrowWeekday.value.format(new Date(`${day.date}T00:00:00`));

/** A week says what was logged; in a month that space is the date's. */
const stripFoot = (day: HabitDay) => {
  if (range === "month") return dayNumber(day);

  return day.future ? "" : format(day.value);
};

/** A day of the months either side, carried along by the week it falls in. */
const outside = (day: HabitDay) =>
  !!period.value && !inPeriod(day.date!, period.value);

// Every other row. At this pitch, seven labels would touch.
const WEEKDAY_ROWS = [0, 2, 4, 6];

/** The calendar's columns: the seven weekdays, Monday first. */
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

/** The day of the month, which is the only label a calendar square needs. */
const dayNumber = (day: HabitDay) => Number(day.date!.slice(8));

/**
 * The weeks share the height out between them, so the days of a long month are
 * a little flatter than square rather than the panel a little taller.
 */
const calendarStyle = computed(() => ({
  height: height.value,
  gridTemplateColumns: `repeat(${GRID.rows}, minmax(0, 1fr))`,
  gridTemplateRows: `${GRID.header}px repeat(${calendar.value?.length ?? 1}, minmax(0, 1fr))`,
  gap: `${GRID.cellGap}px`,
}));

/** The same dwell r/place uses. Every one of 365 squares is a trigger. */
const HOVER_DELAY = 700;

const format = (number: number) => formatNumber(number, i18n.locale.value);

// Kept, rather than `toLocaleDateString`, which builds one of these each call.
// The labels below want 365 of them.
const dayFormat = computed(() => new Intl.DateTimeFormat(i18n.locale.value));

/**
 * The goal of one day, as one number or the two ends of a zone. Not always the
 * goal of today: a habit whose bar has been raised keeps the old one behind the
 * day it moved, and the square was filled against that.
 */
const dayGoal = (day: HabitDay) =>
  goalRange(day.goal, day.goalMax, i18n.locale.value);

const label = (day: HabitDay) =>
  day.rest
    ? i18n.t("habits.grid.day_rest", {
        date: dayFormat.value.format(new Date(`${day.date}T00:00:00`)),
      })
    : i18n.t("habits.grid.day_title", {
        date: dayFormat.value.format(new Date(`${day.date}T00:00:00`)),
        value: day.value,
        goal: dayGoal(day),
        unit: habit.unit,
      });

/** The ring that marks a day nothing was asked on. Mixed once, not per square. */
const ring = computed(() => restRing(habit.color));

/** The six shades of the habit's colour, mixed once instead of per square. */
const palette = computed(() =>
  LEVEL_MIX.map((_, level) => levelColor(habit.color, level) ?? undefined),
);

/** And the ink that reads on each of them, for the calendar's dates. */
const inks = computed(() =>
  LEVEL_MIX.map((_, level) => levelInk(habit.color, level)),
);

/**
 * No fixed square size, which is what lets two habits sit side by side and a
 * wide panel fill its whole row. Rows are `auto`, so an `aspect-square` cell
 * makes its own row as tall as it is wide.
 *
 * Every block is ruled into the same number of columns, the longest one's, so
 * a short final block keeps its squares the size of all the others rather than
 * stretching them across the width.
 */
const columnCount = computed(() =>
  Math.max(...blocks.value.map((block) => block.columns.length), 1),
);

const gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${columnCount.value}, minmax(0, 1fr))`,
  gridTemplateRows: `repeat(${GRID.rows}, auto)`,
  gap: `${GRID.gap}px`,
}));

/** Inline style, not Tailwind: a chart beside this one reads the same `GRID`. */
const frameStyle = computed(() => ({ gap: `${GRID.labelGap}px` }));

const labelStyle = computed(() => ({
  gridTemplateRows: `repeat(${GRID.rows}, minmax(0, 1fr))`,
  gap: `${GRID.gap}px`,
}));

// One tooltip moved from square to square; 365 wrapped ones would be hundreds
// of components per habit.
const hovered = ref<HabitDay | null>(null);
const hoveredSquare = ref<HTMLElement | null>(null);

const hoveredDate = computed(() =>
  hovered.value?.date
    ? new Date(`${hovered.value.date}T00:00:00`).toLocaleDateString(
        i18n.locale.value,
        { weekday: "short", day: "numeric", month: "long", year: "numeric" },
      )
    : "",
);

const enter = (event: Event, day: HabitDay) => {
  hovered.value = day;
  hoveredSquare.value = event.currentTarget as HTMLElement;
};

/**
 * Whether the day under the pointer was kept under a goal that has since moved.
 * Worth saying outright: a full square against 6000 steps wants a word of
 * explanation once the habit asks for 8000.
 */
const hoveredMoved = computed(() => {
  const day = hovered.value;

  return (
    !!day?.date && (day.goal !== habit.goal || day.goalMax !== habit.goalMax)
  );
});

const leave = () => {
  // The day stays, so the pill keeps its text while it fades out.
  hoveredSquare.value = null;
};
</script>

<template>
  <div ref="frame" class="relative">
    <!-- One row of days. Each column is a single button, labels included, so
         a fifteen-pixel tile is still easy to hit. The margin takes back the
         gap the outer two would leave at the sides. -->
    <div v-if="strip" class="-mx-px flex" :style="stripStyle">
      <component
        :is="day.future ? 'div' : 'button'"
        v-for="(day, index) in strip"
        :key="day.date!"
        :type="day.future ? undefined : 'button'"
        class="group flex min-w-0 flex-1 flex-col px-px text-center text-[0.6rem] leading-none focus:outline-none"
        :class="[
          day.date === today ? 'font-semibold text-light' : 'text-accent',
          day.future ? 'opacity-45' : 'cursor-pointer',
          // A breath between weeks, which is what makes thirty-one tiles
          // countable.
          range === 'month' &&
            index > 0 &&
            weekdayOf(day.date!) === 0 &&
            'ml-1.5',
        ]"
        :aria-label="day.future ? undefined : label(day)"
        @mouseenter="!day.future && enter($event, day)"
        @focus="!day.future && enter($event, day)"
        @mouseleave="leave"
        @blur="leave"
        @click="!day.future && emit('select', day.date!)"
      >
        <span class="h-3.5 shrink-0 whitespace-nowrap">{{
          stripHead(day)
        }}</span>

        <span
          class="relative min-h-0 w-full grow overflow-hidden rounded-sm bg-dark-gray-500/40 transition duration-150 group-hover:brightness-125 group-focus-visible:ring-2 group-focus-visible:ring-light"
        >
          <span
            class="absolute inset-x-0 bottom-0 transition-[height] duration-300 motion-reduce:transition-none"
            :style="{
              height: `${fillOf(day)}%`,
              backgroundColor: palette[day.level],
            }"
          />
          <!-- Over the fill, which would otherwise paint across the ring. -->
          <span
            v-if="day.over || day.rest"
            class="absolute inset-0 rounded-sm"
            :style="{ boxShadow: day.over ? OVER_RING : ring }"
          />
        </span>

        <span
          class="flex h-3.5 shrink-0 items-end justify-center whitespace-nowrap"
          >{{ stripFoot(day) }}</span
        >
      </component>
    </div>

    <!-- A month on a phone. -->
    <div
      v-else-if="calendar"
      class="grid"
      :style="calendarStyle"
      :aria-label="$t(`habits.trend.range_${range}`)"
    >
      <div
        v-for="weekday in WEEKDAYS"
        :key="`head-${weekday}`"
        class="text-center text-[0.6rem] text-accent"
      >
        {{ $t(`habits.weekdays.${weekday}`) }}
      </div>

      <template v-for="(week, row) in calendar" :key="`week-${row}`">
        <template v-for="(day, weekday) in week" :key="weekday">
          <!-- The turn of the year. A calendar shows the gap rather than
               closing it, so the weekdays above stay true. -->
          <div v-if="!day.date" />

          <!-- The last days of the month before and the first of the one
               after. Drawn, faintly, because the week they belong to is the
               week the calendar is ruled by. -->
          <div
            v-else-if="outside(day)"
            class="flex min-h-0 items-center justify-center text-[0.65rem] text-accent/35"
          >
            {{ dayNumber(day) }}
          </div>

          <div
            v-else-if="day.future"
            class="flex min-h-0 items-center justify-center rounded-sm bg-dark-gray-500/15 text-[0.65rem] text-accent/40"
          >
            {{ dayNumber(day) }}
          </div>

          <button
            v-else
            type="button"
            class="flex min-h-0 cursor-pointer items-center justify-center rounded-sm text-[0.65rem] transition-transform duration-100 hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-light"
            :class="[
              day.level === 0 && 'bg-dark-gray-500/40',
              day.date === today && 'ring-1 ring-light/70',
            ]"
            :style="{
              backgroundColor: palette[day.level],
              color: inks[day.level],
              boxShadow: day.over ? OVER_RING : day.rest ? ring : undefined,
            }"
            :aria-label="label(day)"
            @mouseenter="enter($event, day)"
            @focus="enter($event, day)"
            @mouseleave="leave"
            @blur="leave"
            @click="emit('select', day.date)"
          >
            {{ dayNumber(day) }}
          </button>
        </template>
      </template>
    </div>

    <!-- No scroller: the year is cut into stacked blocks until it fits, so
         nothing here ever reaches past the panel. -->
    <div v-else class="flex flex-col" :style="{ gap: `${GRID.blockGap}px` }">
      <div
        v-for="(block, part) in blocks"
        :key="part"
        class="flex items-stretch"
        :style="frameStyle"
      >
        <div
          class="flex shrink-0 flex-col text-[0.6rem] text-accent"
          :style="{ width: `${GRID.labelWidth}px` }"
        >
          <!-- Lines the weekdays up under the month row next to them. -->
          <div :style="{ height: `${GRID.header}px` }" />

          <!-- `h-0 min-h-0` keeps these in step with the squares. Seven lines of
               text are taller than seven small squares, and a flex item is never
               shrunk below its content unless told to, so without it the labels
               would set the row height and drift from their rows. -->
          <div class="grid h-0 min-h-0 grow" :style="labelStyle">
            <div
              v-for="row in GRID.rows"
              :key="row"
              class="flex items-center leading-none"
            >
              {{
                WEEKDAY_ROWS.includes(row - 1)
                  ? $t(`habits.weekdays.${row - 1}`)
                  : ""
              }}
            </div>
          </div>
        </div>

        <div class="min-w-0 grow">
          <div
            class="grid text-[0.6rem] text-accent"
            :style="{ ...gridStyle, height: `${GRID.header}px` }"
          >
            <div
              v-for="month in block.months"
              :key="month.month"
              class="whitespace-nowrap"
              :style="{ gridColumn: month.column + 1 }"
            >
              {{ $t(`habits.months.${month.month}`) }}
            </div>
          </div>

          <div class="grid grid-flow-col" :style="gridStyle">
            <template v-for="(week, column) in block.columns" :key="column">
              <template v-for="(day, row) in week" :key="row">
                <!-- Padding around the year keeps the columns aligned. -->
                <div v-if="!day.date" class="aspect-square" />

                <!-- Drawn, but nothing to log on them and nothing to say. -->
                <div
                  v-else-if="day.future"
                  class="aspect-square rounded-xs bg-dark-gray-500/15"
                />

                <!-- The `after` hit area is larger than its square. A day is
                     about nine pixels wide, and the two-pixel gaps either side
                     were dead ground: the pointer sat in one, the neighbour
                     showed as hovered, and the click landed on nothing. -->
                <button
                  v-else
                  type="button"
                  class="relative aspect-square cursor-pointer rounded-xs transition-transform duration-100 after:absolute after:-inset-1 after:content-[''] hover:scale-125 focus:outline-none focus-visible:ring-2 focus-visible:ring-light"
                  :class="[
                    day.level === 0 && 'bg-dark-gray-500/40',
                    day.date === today && 'ring-1 ring-light/70',
                  ]"
                  :style="{
                    backgroundColor: palette[day.level],
                    boxShadow: day.over
                      ? OVER_RING
                      : day.rest
                        ? ring
                        : undefined,
                  }"
                  :aria-label="label(day)"
                  @mouseenter="enter($event, day)"
                  @focus="enter($event, day)"
                  @mouseleave="leave"
                  @blur="leave"
                  @click="emit('select', day.date)"
                />
              </template>
            </template>
          </div>
        </div>
      </div>
    </div>

    <UiTooltip :anchor="hoveredSquare" :delay="HOVER_DELAY">
      <template #content>
        <template v-if="hovered">
          {{ hoveredDate }}
          <span class="opacity-60">·</span>

          <!-- A day off has no fraction to report: nothing was asked for. -->
          <template v-if="hovered.rest && hovered.level < 5">
            {{ $t("habits.rest_day") }}
          </template>

          <template v-else>
            <span
              :class="
                hovered.over
                  ? 'text-warning'
                  : hovered.level === 5 && 'text-success-bright'
              "
            >
              {{ format(hovered.value) }}
            </span>
            <span class="opacity-60">
              / {{ dayGoal(hovered) }} {{ habit.unit }}
            </span>
            <!-- The bar has moved since. Saying which bar this day was measured
                 against is the only way the square makes sense. -->
            <span v-if="hoveredMoved" class="opacity-60">
              · {{ $t("habits.goal_then") }}
            </span>
            <span v-if="hovered.over" class="text-warning">
              · {{ $t("habits.over_limit") }}
            </span>
            <span v-if="hovered.rest" class="opacity-60">
              · {{ $t("habits.rest_day") }}
            </span>
          </template>
        </template>
      </template>
    </UiTooltip>
  </div>
</template>

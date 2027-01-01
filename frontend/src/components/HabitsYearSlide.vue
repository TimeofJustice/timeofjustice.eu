<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { formatNumber } from "@composables/habits";
import {
  countsGoals,
  loggedTotal,
  longestRun,
  monthStrength,
  rankedHabits,
  strongest,
  tileInk,
  weekdayStrength,
  yearTiles,
} from "@composables/habitsYearRecap";
import type { YearSlide } from "@composables/habitsYearRecap";
import HabitsCountUp from "@components/HabitsCountUp.vue";
import type { HabitYearRecap } from "@/types/Habit.ts";

/**
 * One page of the year's look back. Everything is sized in `em`: the page around
 * it sets one font size from its own width and height, so the whole of it scales
 * together from a small phone to a monitor.
 */
interface HabitsYearSlideProps {
  recap: HabitYearRecap;
  slide: YearSlide;
  /** Nothing moves, for whoever asked their system for that. */
  still?: boolean;
}

const { recap, slide, still = false } = defineProps<HabitsYearSlideProps>();

const i18n = useI18n();

const format = (value: number) => formatNumber(value, i18n.locale.value);

/** A year's worth of steps does not need its cents. */
const formatTotal = (value: number) =>
  format(value >= 1000 ? Math.round(value) : value);

const date = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00`).toLocaleDateString(i18n.locale.value, options);

const shortDate = (day: string) => date(day, { day: "numeric", month: "long" });

const rise = (step: number) =>
  still ? {} : { animationDelay: `${150 + step * 140}ms` };

const tiles = computed(() => yearTiles(recap));

/** The same days in one piece, as the wall behind the opening page. */
const wall = computed(() => tiles.value.flat());

const byGoals = computed(() => countsGoals(recap));
const months = computed(() => monthStrength(recap));
const weekdays = computed(() => weekdayStrength(recap));
const bestMonth = computed(() => strongest(months.value));
const bestWeekday = computed(() => strongest(weekdays.value));

const monthName = (month: number) =>
  new Date(recap.year, month, 1).toLocaleDateString(i18n.locale.value, {
    month: "long",
  });

// The first of January 2024 was a Monday.
const weekdayName = (weekday: number) =>
  new Date(2024, 0, 1 + weekday).toLocaleDateString(i18n.locale.value, {
    weekday: "long",
  });

const share = (value: number, of: number[]) =>
  `${Math.max(3, (value / Math.max(...of, 1e-9)) * 100)}%`;

/**
 * As big as a name can be written with its longest word still on one line. A
 * page is about twenty `em` wide inside, and a heavy letter two thirds of one.
 */
const fitSize = (text: string, largest: number) => {
  const longest = Math.max(...text.split(/\s+/).map((word) => word.length));

  return `${Math.max(1.6, Math.min(largest, 19 / (longest * 0.66))).toFixed(2)}em`;
};

/** The readings as a line across a box of a hundred by forty. */
const line = computed(() => {
  if (slide.kind !== "measure") return "";

  const points = Object.entries(slide.habit.values).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const values = points.map(([, value]) => value);
  const low = Math.min(...values);
  const spread = Math.max(...values) - low || 1;
  const first = Date.parse(points[0][0]);
  const length = Date.parse(points[points.length - 1][0]) - first || 1;

  return points
    .map(
      ([day, value]) =>
        `${(((Date.parse(day) - first) / length) * 100).toFixed(2)},${(38 - ((value - low) / spread) * 36).toFixed(2)}`,
    )
    .join(" ");
});

const comparison = computed(() => {
  const { totals, previous } = recap;

  if (!previous) return [];

  return [
    { key: "done", now: totals.done, then: previous.done },
    { key: "active", now: totals.activeDays, then: previous.activeDays },
    { key: "perfect", now: totals.perfectDays, then: previous.perfectDays },
  ].filter((row) => row.now > 0 || row.then > 0);
});

const characterName = computed(() =>
  i18n.t(`habits.year_recap.characters.${recap.character}.name`),
);

const CHARACTER_ICONS = {
  machine: "fa6-solid:gears",
  marathon: "fa6-solid:road",
  comeback: "fa6-solid:rotate-left",
  weekend: "fa6-solid:mug-hot",
  finisher: "fa6-solid:flag-checkered",
  explorer: "fa6-solid:compass",
  steady: "fa6-solid:heart-pulse",
};

/** The four numbers that stand for the year, here and on the shared picture. */
const figures = computed(() => {
  const { totals } = recap;

  const all = [
    { key: "active", value: totals.activeDays },
    { key: "done", value: totals.done },
    { key: "run", value: longestRun(recap)?.run?.days ?? 0 },
    { key: "perfect", value: totals.perfectDays },
    { key: "logged", value: loggedTotal(recap) },
  ];

  // Entries stand in where there were no goals to count.
  return all
    .filter(({ key, value }) => (key === "logged" ? !byGoals.value : value > 0))
    .slice(0, 4)
    .map(({ key, value }) => ({
      value: format(value),
      label: i18n.t(`habits.year_recap.summary_${key}`),
    }));
});

const podium = computed(() => rankedHabits(recap).slice(0, 3));

defineExpose({ figures, podium });
</script>

<template>
  <!-- The opening: the year itself, as the wall it was built into. -->
  <div v-if="slide.kind === 'intro'" class="flex h-full flex-col justify-end">
    <div
      class="absolute inset-0 grid grid-cols-15 content-start gap-[0.35em] mask-b-from-20% mask-b-to-85% p-[1.5em] pt-[5em]"
      aria-hidden="true"
    >
      <span
        v-for="(level, day) in wall"
        :key="day"
        class="aspect-square rounded-[0.2em] bg-white"
        :class="!still && 'animate-tile'"
        :style="{
          opacity: tileInk(level) * 0.8,
          animationDelay: `${day * 4}ms`,
        }"
      />
    </div>

    <div class="relative">
      <p
        class="m-0 text-[8em] leading-none font-black tracking-tighter tabular-nums"
        :class="!still && 'animate-rise'"
        :style="rise(3)"
      >
        {{ recap.year }}
      </p>
      <p
        class="m-0 mt-[0.4em] text-[1.6em] leading-tight font-bold"
        :class="!still && 'animate-rise'"
        :style="rise(5)"
      >
        {{ $t("habits.year_recap.intro") }}
      </p>
      <p
        class="m-0 mt-[0.5em] text-white/85"
        :class="!still && 'animate-rise'"
        :style="rise(6)"
      >
        {{ $t("habits.year_recap.intro_habits", recap.habits.length) }}
      </p>
    </div>
  </div>

  <div
    v-else
    class="flex h-full flex-col justify-center"
    :class="slide.kind === 'summary' && 'justify-start'"
  >
    <template v-if="slide.kind === 'active'">
      <p class="kicker">{{ $t("habits.year_recap.active_kicker") }}</p>
      <p class="m-0 flex flex-wrap items-baseline gap-x-[0.8em]">
        <HabitsCountUp
          class="text-[7em] leading-none font-black tracking-tighter tabular-nums"
          :value="recap.totals.activeDays"
          :format="format"
          :still="still"
        />
        <span class="text-[1.6em] font-bold">
          {{ $t("habits.year_recap.active_unit", recap.totals.activeDays) }}
        </span>
      </p>
      <p class="m-0 text-white/85">
        {{ $t("habits.year_recap.active_of", { count: format(recap.days) }) }}
      </p>

      <div
        class="mt-[2.2em] grid grid-cols-[2.2em_repeat(31,minmax(0,1fr))] items-center gap-[0.14em]"
        aria-hidden="true"
      >
        <template v-for="(days, month) in tiles" :key="month">
          <span class="text-[0.72em] leading-none text-white/85">
            {{ $t(`habits.months.${month}`) }}
          </span>
          <span
            v-for="(level, day) in days"
            :key="day"
            class="aspect-square rounded-[0.12em] bg-white"
            :class="!still && 'animate-tile'"
            :style="{
              opacity: tileInk(level),
              animationDelay: `${300 + month * 70 + day * 12}ms`,
            }"
          />
          <span
            v-if="days.length < 31"
            :style="{ gridColumn: `span ${31 - days.length}` }"
          />
        </template>
      </div>

      <p
        v-if="recap.totals.perfectDays > 0"
        class="m-0 mt-[1.6em] text-[1.15em] font-semibold"
        :class="!still && 'animate-rise'"
        :style="rise(9)"
      >
        {{ $t("habits.year_recap.active_perfect", recap.totals.perfectDays) }}
      </p>
    </template>

    <template v-else-if="slide.kind === 'top'">
      <p class="kicker">{{ $t("habits.year_recap.top_kicker") }}</p>
      <p
        class="m-0 leading-[1.05] font-black tracking-tight wrap-anywhere hyphens-auto"
        :class="!still && 'animate-rise'"
        :style="{ ...rise(1), fontSize: fitSize(slide.ranking[0].name, 3.6) }"
      >
        {{ slide.ranking[0].name }}
      </p>
      <p
        class="m-0 mt-[0.5em] text-[1.4em] font-semibold"
        :class="!still && 'animate-rise'"
        :style="rise(2)"
      >
        {{
          $t(
            "habits.year_recap.top_done",
            { count: format(slide.ranking[0].done ?? 0) },
            slide.ranking[0].done ?? 0,
          )
        }}
      </p>

      <ol
        v-if="slide.ranking.length > 1"
        class="m-0 mt-[2.4em] flex list-none flex-col gap-[1.1em] p-0"
      >
        <li
          v-for="(habit, place) in slide.ranking"
          :key="habit.id"
          :class="!still && 'animate-rise'"
          :style="rise(4 + place)"
        >
          <span class="flex items-baseline gap-[0.7em]">
            <span class="w-[1em] shrink-0 font-black text-white/85">{{
              place + 1
            }}</span>
            <span class="min-w-0 grow truncate font-semibold">{{
              habit.name
            }}</span>
            <span class="shrink-0 font-bold tabular-nums">{{
              format(habit.done ?? 0)
            }}</span>
          </span>
          <span
            class="mt-[0.35em] ml-[1.7em] block h-[0.35em] rounded-full bg-white/15"
          >
            <span
              class="block h-full rounded-full bg-white"
              :style="{
                width: share(habit.done ?? 0, [slide.ranking[0].done ?? 1]),
              }"
            />
          </span>
        </li>
      </ol>
    </template>

    <template v-else-if="slide.kind === 'totals'">
      <p class="kicker">{{ $t("habits.year_recap.totals_kicker") }}</p>

      <div class="mt-[0.8em] flex flex-col gap-[1.7em]">
        <div
          v-for="(habit, row) in slide.habits"
          :key="habit.id"
          :class="!still && 'animate-rise'"
          :style="rise(1 + row * 2)"
        >
          <p class="m-0 flex flex-wrap items-baseline gap-x-[0.5em]">
            <HabitsCountUp
              class="text-[2.9em] leading-none font-black tracking-tight tabular-nums"
              :value="habit.total ?? 0"
              :format="formatTotal"
              :still="still"
            />
            <span class="text-[1.2em] font-bold">{{
              habit.unit || habit.name
            }}</span>
          </p>
          <p class="m-0 mt-[0.35em] text-white/85">
            <template v-if="habit.unit">{{ habit.name }}</template>
            <template v-if="habit.unit && habit.best"> · </template>
            <template v-if="habit.best">{{
              $t("habits.year_recap.totals_best", {
                value: format(habit.best.value),
                date: date(habit.best.date, { day: "numeric", month: "short" }),
              })
            }}</template>
          </p>
        </div>
      </div>
    </template>

    <template v-else-if="slide.kind === 'run' && slide.habit.run">
      <p class="kicker">{{ $t("habits.year_recap.run_kicker") }}</p>
      <p class="m-0 flex flex-wrap items-baseline gap-x-[0.8em]">
        <HabitsCountUp
          class="text-[7em] leading-none font-black tracking-tighter tabular-nums"
          :value="slide.habit.run.days"
          :format="format"
          :still="still"
        />
        <span class="text-[1.6em] font-bold">
          {{ $t("habits.year_recap.run_unit", slide.habit.run.days) }}
        </span>
      </p>

      <p
        class="m-0 mt-[1em] text-[1.4em] leading-tight font-semibold wrap-anywhere"
        :class="!still && 'animate-rise'"
        :style="rise(2)"
      >
        {{ slide.habit.name }}
      </p>
      <p
        class="m-0 mt-[0.3em] text-white/85"
        :class="!still && 'animate-rise'"
        :style="rise(3)"
      >
        {{
          $t("habits.year_recap.run_span", {
            from: shortDate(slide.habit.run.start),
            to: shortDate(slide.habit.run.end),
          })
        }}
      </p>

      <!-- One for each day of it. The run, rather than a picture of it. -->
      <div
        class="mt-[2em] flex flex-wrap"
        :class="slide.habit.run.days > 90 ? 'gap-[0.2em]' : 'gap-[0.35em]'"
        aria-hidden="true"
      >
        <span
          v-for="day in slide.habit.run.days"
          :key="day"
          class="rounded-[0.2em] bg-white"
          :class="[
            slide.habit.run.days > 90 ? 'size-[0.75em]' : 'size-[1.3em]',
            !still && 'animate-tile',
          ]"
          :style="{
            animationDelay: `${500 + (day * 1400) / slide.habit.run.days}ms`,
          }"
        />
      </div>
    </template>

    <template v-else-if="slide.kind === 'month'">
      <p class="kicker">{{ $t("habits.year_recap.month_kicker") }}</p>
      <p
        class="m-0 leading-[1.05] font-black tracking-tight"
        :class="!still && 'animate-rise'"
        :style="{ ...rise(1), fontSize: fitSize(monthName(bestMonth), 3.6) }"
      >
        {{ monthName(bestMonth) }}
      </p>
      <p
        class="m-0 mt-[0.5em] text-[1.2em] font-semibold"
        :class="!still && 'animate-rise'"
        :style="rise(2)"
      >
        {{
          $t(
            byGoals
              ? "habits.year_recap.month_done"
              : "habits.year_recap.month_logged",
            { count: format(months[bestMonth]) },
            months[bestMonth],
          )
        }}
      </p>

      <div
        class="mt-[2em] grid h-[10em] grid-cols-12 items-end gap-[0.4em]"
        aria-hidden="true"
      >
        <div
          v-for="(value, month) in months"
          :key="month"
          class="flex h-full flex-col justify-end gap-[0.4em]"
        >
          <span
            class="block origin-bottom rounded-[0.25em]"
            :class="[
              month === bestMonth ? 'bg-white' : 'bg-white/35',
              !still && 'animate-rise',
            ]"
            :style="{ ...rise(2 + month * 0.4), height: share(value, months) }"
          />
          <span
            class="text-center text-[0.72em] leading-none"
            :class="month === bestMonth ? 'font-bold' : 'text-white/85'"
          >
            {{ monthName(month).slice(0, 1) }}
          </span>
        </div>
      </div>

      <p
        class="m-0 mt-[2.2em] text-[1.15em] font-semibold"
        :class="!still && 'animate-rise'"
        :style="rise(8)"
      >
        {{ $t("habits.year_recap.weekday", { day: weekdayName(bestWeekday) }) }}
      </p>
      <div
        class="mt-[0.9em] grid h-[3.6em] grid-cols-7 items-end gap-[0.4em]"
        aria-hidden="true"
      >
        <div
          v-for="(value, weekday) in weekdays"
          :key="weekday"
          class="flex h-full flex-col justify-end gap-[0.4em]"
        >
          <span
            class="block rounded-[0.25em]"
            :class="weekday === bestWeekday ? 'bg-white' : 'bg-white/35'"
            :style="{ height: share(value, weekdays) }"
          />
          <span
            class="text-center text-[0.72em] leading-none"
            :class="weekday === bestWeekday ? 'font-bold' : 'text-white/85'"
          >
            {{ $t(`habits.weekdays.${weekday}`) }}
          </span>
        </div>
      </div>
    </template>

    <template v-else-if="slide.kind === 'measure'">
      <p class="kicker">{{ slide.habit.name }}</p>
      <p
        class="m-0 text-[4.4em] leading-none font-black tracking-tighter tabular-nums"
        :class="!still && 'animate-rise'"
        :style="rise(1)"
      >
        {{ (slide.habit.delta ?? 0) > 0 ? "+" : ""
        }}{{ format(slide.habit.delta ?? 0) }}
        <span class="text-[0.4em] tracking-normal">{{ slide.habit.unit }}</span>
      </p>
      <p
        class="m-0 mt-[0.8em] text-[1.2em] font-semibold"
        :class="!still && 'animate-rise'"
        :style="rise(2)"
      >
        {{
          (slide.habit.closed ?? 0) > 0
            ? $t("habits.year_recap.measure_closer", {
                delta: format(slide.habit.closed ?? 0),
                goal: format(slide.habit.goal),
                unit: slide.habit.unit,
              })
            : $t("habits.year_recap.measure_moved", {
                count: format(slide.habit.logged),
              })
        }}
      </p>

      <svg
        class="mt-[2.4em] block w-full"
        viewBox="0 0 100 40"
        fill="none"
        stroke="white"
        stroke-linecap="round"
        stroke-linejoin="round"
        overflow="visible"
        aria-hidden="true"
      >
        <polyline
          :points="line"
          pathLength="1"
          stroke-width="1.1"
          :class="!still && 'draw'"
        />
      </svg>

      <div class="mt-[1em] flex justify-between">
        <p class="m-0">
          <span class="block text-white/85">{{
            $t("habits.year_recap.measure_from")
          }}</span>
          <span class="text-[1.3em] font-bold"
            >{{ format(slide.habit.first ?? 0) }} {{ slide.habit.unit }}</span
          >
        </p>
        <p class="m-0 text-right">
          <span class="block text-white/85">{{
            $t("habits.year_recap.measure_to")
          }}</span>
          <span class="text-[1.3em] font-bold"
            >{{ format(slide.habit.latest ?? 0) }} {{ slide.habit.unit }}</span
          >
        </p>
      </div>
    </template>

    <template v-else-if="slide.kind === 'compare'">
      <p class="kicker">
        {{ $t("habits.year_recap.compare_kicker") }}
      </p>

      <div class="mt-[1em] flex flex-col gap-[2.2em]">
        <div
          v-for="(row, index) in comparison"
          :key="row.key"
          :class="!still && 'animate-rise'"
          :style="rise(1 + index * 2)"
        >
          <p class="m-0 text-[1.2em] font-semibold">
            {{ $t(`habits.year_recap.compare_${row.key}`) }}
          </p>
          <div
            v-for="side in [
              { year: recap.year, value: row.now, now: true },
              { year: recap.year - 1, value: row.then, now: false },
            ]"
            :key="side.year"
            class="mt-[0.5em] grid grid-cols-[2.8em_1fr_3.4em] items-center gap-[0.6em] tabular-nums"
            :class="side.now ? 'font-bold' : 'text-white/85'"
          >
            <span>{{ side.year }}</span>
            <span class="h-[1.1em]">
              <span
                class="block h-full rounded-[0.25em]"
                :class="side.now ? 'bg-white' : 'bg-white/35'"
                :style="{ width: share(side.value, [row.now, row.then]) }"
              />
            </span>
            <span class="text-right">{{ format(side.value) }}</span>
          </div>
        </div>
      </div>
    </template>

    <template v-else-if="slide.kind === 'character'">
      <span
        class="mb-[0.5em] text-[4.5em] leading-none"
        :class="!still && 'animate-tile'"
        :style="rise(1)"
      >
        <iconify-icon :icon="CHARACTER_ICONS[recap.character]" />
      </span>
      <p class="kicker">{{ $t("habits.year_recap.character_kicker") }}</p>
      <p
        class="m-0 leading-[1.05] font-black tracking-tight hyphens-auto"
        :class="!still && 'animate-rise'"
        :style="{ ...rise(4), fontSize: fitSize(characterName, 3.1) }"
      >
        {{ characterName }}
      </p>
      <p
        class="m-0 mt-[0.8em] text-[1.3em] leading-snug"
        :class="!still && 'animate-rise'"
        :style="rise(7)"
      >
        {{ $t(`habits.year_recap.characters.${recap.character}.text`) }}
      </p>
    </template>

    <template v-else-if="slide.kind === 'summary'">
      <p class="m-0 text-[2.3em] leading-none font-black tracking-tight">
        {{ $t("habits.year_recap.summary", { year: recap.year }) }}
      </p>

      <div class="mt-[1.3em] grid grid-cols-31 gap-[0.16em]" aria-hidden="true">
        <template v-for="(days, month) in tiles" :key="month">
          <span
            v-for="(level, day) in days"
            :key="day"
            class="aspect-square rounded-[0.12em] bg-white"
            :style="{ opacity: tileInk(level) }"
          />
          <span
            v-if="days.length < 31"
            :style="{ gridColumn: `span ${31 - days.length}` }"
          />
        </template>
      </div>

      <div class="mt-[1.5em] grid grid-cols-2 gap-x-[1em] gap-y-[0.9em]">
        <p v-for="figure in figures" :key="figure.label" class="m-0">
          <span
            class="block text-[2.4em] leading-none font-black tracking-tight tabular-nums"
            >{{ figure.value }}</span
          >
          <span class="text-white/85">{{ figure.label }}</span>
        </p>
      </div>

      <div class="mt-[1.4em] flex flex-col gap-[0.45em]">
        <p
          v-for="habit in podium"
          :key="habit.id"
          class="m-0 flex items-center gap-[0.7em] font-semibold"
        >
          <span
            class="size-[0.85em] shrink-0 rounded-[0.2em] ring-1 ring-white/50"
            :style="{ backgroundColor: habit.color }"
          />
          <span class="min-w-0 grow truncate">{{ habit.name }}</span>
          <span class="tabular-nums">{{ format(habit.done ?? 0) }}</span>
        </p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.kicker {
  margin: 0 0 0.5em;
  font-size: 1.3em;
  font-weight: 600;
  line-height: 1.25;
  color: rgb(255 255 255 / 0.85);
}

/* `pathLength` makes the line one unit long, whatever shape it takes. */
.draw {
  stroke-dasharray: 1;
  animation: draw 1.6s 0.4s ease-out backwards;
}

@keyframes draw {
  from {
    stroke-dashoffset: 1;
    opacity: 0;
  }
  5% {
    opacity: 1;
  }
}
</style>

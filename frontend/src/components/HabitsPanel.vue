<script setup lang="ts">
import { computed, defineAsyncComponent, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  formatNumber,
  goalLabel,
  habitStats,
  LEVEL_MIX,
  measureStats,
  rangeDays,
  rangePeriod,
  RANGES,
  rangeSteps,
  inPeriod,
  roundValue,
  weeklyAverages,
  yearDays,
} from "@composables/habits";
import type { TrendRange } from "@composables/habits";
import { habitView, pickedRange, rememberRange } from "@composables/habitsView";
import { useMediaQuery } from "@composables/mediaQuery";
import HabitsSegments from "@components/HabitsSegments.vue";
import HabitsYearGrid from "@components/HabitsYearGrid.vue";
import type { Habit } from "@/types/Habit.ts";

// 50 kB gzipped, and only a `measure` habit needs it.
const HabitsTrendChart = defineAsyncComponent(
  () => import("@components/HabitsTrendChart.vue"),
);

interface HabitsPanelProps {
  habit: Habit;
  /** The year on screen, and the days logged in it for this habit. */
  year: number;
  values: Record<string, number>;
  today: string;
  /**
   * Readings from the months before this year, for a measurement. They give
   * the trend line a direction in a January that has barely started.
   */
  carried?: Record<string, number>;
  /** Dimmed while another year is on its way in. */
  loading?: boolean;
}

const {
  habit,
  year,
  values,
  today,
  carried = {},
  loading = false,
} = defineProps<HabitsPanelProps>();

const emit = defineEmits<{ edit: []; select: [date: string] }>();

const i18n = useI18n();

const format = (number: number) => formatNumber(number, i18n.locale.value);

/** A reading whose course is the point, rather than a goal met or missed. */
const isMeasure = computed(() => habit.kind === "measure");

const stats = computed(() => habitStats(habit, values));

/** One number, or the two ends of the zone. */
const goalText = computed(() => goalLabel(habit, i18n.locale.value));

/**
 * When the goal last moved, for habits whose bar has been raised or lowered.
 * Null for the great majority, which have only ever had the one.
 *
 * The header names the goal as it stands now, and the squares behind the change
 * were filled against a different one; this is what says so.
 */
const goalSince = computed(() => {
  const latest = habit.goals[habit.goals.length - 1];

  // A measurement may still hold the goals it had before it was one.
  return !isMeasure.value && habit.goals.length > 1
    ? (latest?.since ?? null)
    : null;
});

/** What is being aimed at, in words, under the name. */
const aim = computed(() =>
  i18n.t(isMeasure.value ? "habits.trend.target" : "habits.goal_label", {
    goal: goalText.value,
    value: format(habit.goal),
    unit: habit.unit,
  }),
);

const measures = computed(() => measureStats(values, habit.goal));

/**
 * The most recent week that was measured in, and the one measured before it.
 *
 * Not "this week" and "last week": in a year gone by there is no this week, and
 * a fortnight without a weigh-in would leave both empty. The last two weeks
 * that hold anything are what there is to compare.
 */
const weeks = computed(() => {
  const averages = weeklyAverages(values);

  return {
    latest: averages[averages.length - 1] ?? null,
    previous: averages[averages.length - 2] ?? null,
  };
});

/**
 * How the last measured week moved against the one before it. Null when there
 * is only one week to go on, which is a level, not a direction.
 */
const weekDelta = computed(() => {
  const { latest, previous } = weeks.value;

  return latest && previous
    ? roundValue(latest.average - previous.average)
    : null;
});

/** Whether that week closed on the target. The target says which way is forwards. */
const weekClass = computed(() => {
  const { latest, previous } = weeks.value;

  if (!latest || !previous) return "text-accent";

  const closed =
    Math.abs(previous.average - habit.goal) -
    Math.abs(latest.average - habit.goal);

  if (closed > 0) return "text-success-bright";
  if (closed < 0) return "text-danger-bright";

  return "text-accent";
});

/** The run going now is the best there has ever been. */
const atRecord = computed(
  () =>
    habit.streak.current > 0 && habit.streak.current === habit.streak.longest,
);

/** Four wordings, by kind and by whether the record is the run going now. */
const recordKey = computed(() => {
  const measure = isMeasure.value ? "_measure" : "";

  return atRecord.value
    ? `habits.stats.record${measure}`
    : `habits.stats.streak${measure}`;
});

const signed = (delta: number) => `${delta > 0 ? "+" : ""}${format(delta)}`;

/** Which way it went. Whether that is good is the colour's job. */
const trendIcon = (delta: number) => {
  if (delta > 0) return "fa6-solid:arrow-trend-up";
  if (delta < 0) return "fa6-solid:arrow-trend-down";

  return "fa6-solid:minus";
};

const longDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString(i18n.locale.value, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** What the year moved, and whether that counted as progress. */
const changeText = computed(() => {
  const { count, delta, closed } = measures.value;

  if (count === 0) return i18n.t("habits.stats.no_readings");

  const values = { delta: signed(delta), unit: habit.unit, year };

  if (closed === 0) return i18n.t("habits.stats.change", values);

  return i18n.t(
    closed > 0 ? "habits.stats.closer" : "habits.stats.further",
    values,
  );
});

const progressClass = computed(() => {
  const { closed } = measures.value;

  if (closed > 0) return "text-success-bright";
  if (closed < 0) return "text-danger-bright";

  return "text-accent";
});

/** The days off, spelled out: "Sa, So". */
const restDayNames = computed(() =>
  habit.restDays.map((day) => i18n.t(`habits.weekdays.${day}`)).join(", "),
);

interface PanelStat {
  label: string;
  tip: string;
  value: string;
  valueClass?: string;
  icon?: string;
  iconClass?: string;
  /** A second, quieter figure that qualifies the first. */
  note?: string;
  noteIcon?: string;
  noteClass?: string;
}

/** The run going now. Lit while it burns. */
const streakStat = computed<PanelStat>(() => {
  const burning = habit.streak.current > 0;

  return {
    label: i18n.t("habits.stats.label_streak"),
    tip: i18n.t(
      isMeasure.value ? "habits.stats.current_measure" : "habits.stats.current",
      { count: format(habit.streak.current) },
    ),
    value: format(habit.streak.current),
    icon: "fa6-solid:fire",
    iconClass: burning
      ? "text-warning animate-flame motion-reduce:animate-none"
      : "text-accent",
  };
});

/**
 * The figures in the header, each with its name under it. Icons alone left a
 * row of bare numbers that had to be hovered to be understood, which a phone
 * cannot do.
 *
 * A measurement has no days to count: what matters is where it stands, how far
 * it has moved, and how long it has been moving the right way. Its record rides
 * along with the streak, because a fifth column does not fit a phone.
 */
const figures = computed<PanelStat[]>(() => {
  const recordTip = i18n.t(recordKey.value, {
    count: format(habit.streak.longest),
  });
  const trophyClass = atRecord.value
    ? "text-warning animate-sparkle motion-reduce:animate-none"
    : "text-accent";

  if (!isMeasure.value) {
    return [
      streakStat.value,
      {
        label: i18n.t("habits.stats.label_record"),
        tip: recordTip,
        value: format(habit.streak.longest),
        icon: "fa6-solid:trophy",
        iconClass: trophyClass,
      },
      {
        label: i18n.t("habits.stats.label_done"),
        tip: i18n.t("habits.stats.done", {
          count: format(stats.value.done),
          year,
        }),
        value: format(stats.value.done),
        icon: "fa6-solid:check",
        iconClass: "text-accent",
      },
    ];
  }

  const { latest, latestDate, delta } = measures.value;
  const week = weeks.value.latest;

  return [
    {
      label: i18n.t("habits.stats.label_latest"),
      tip: latestDate
        ? i18n.t("habits.stats.latest", { date: longDate(latestDate) })
        : i18n.t("habits.stats.no_readings"),
      value: latest === null ? "—" : `${format(latest)} ${habit.unit}`,
    },
    // What the week averaged. A daily weigh-in swings with the salt in
    // yesterday's dinner; the week is what actually moved.
    {
      label: i18n.t("habits.trend.weekly"),
      tip: week
        ? i18n.t("habits.stats.week_average", {
            date: longDate(week.week),
            value: format(week.average),
            unit: habit.unit,
            count: week.count,
          })
        : i18n.t("habits.stats.no_readings"),
      value: week ? format(week.average) : "—",
      note: weekDelta.value === null ? undefined : signed(weekDelta.value),
      noteClass: weekClass.value,
    },
    // The arrow is the fact, the colour is the verdict.
    {
      label: String(year),
      tip: changeText.value,
      value: signed(delta),
      valueClass: progressClass.value,
      icon: trendIcon(delta),
      iconClass: progressClass.value,
    },
    {
      ...streakStat.value,
      tip: `${streakStat.value.tip} · ${recordTip}`,
      note: format(habit.streak.longest),
      noteIcon: "fa6-solid:trophy",
      noteClass: trophyClass,
    },
  ];
});

/**
 * How this habit is being looked at. Held outside the panel, which does not
 * survive being dropped into another row.
 */
const view = habitView(habit.id);

/**
 * How much of the year is on screen, and how far back from the latest day.
 *
 * A year of readings on a phone is a line three hundred points long in three
 * hundred points of width, which is a texture rather than a graph; a year of
 * squares there is four pixels a day. Narrowing the window is what makes the
 * last fortnight legible, and the arrows are how the rest of the year is still
 * reachable once it is. Both kinds of panel answer to the same control, so a
 * grid beside a chart narrows the same way.
 */
/**
 * Where a full-width panel drops under about five hundred points, which is
 * where a year of squares stops being readable. Only the default follows it:
 * such a panel opens on the month, because the year there can be had only as
 * stacked blocks, and the month is what is being lived in anyway.
 *
 * A breakpoint rather than the panel's own width, because above it the board
 * puts at most two panels in a row and half of its narrowest row is still
 * wider than this.
 */
const isNarrow = useMediaQuery("(max-width: 560px)");

// A choice already made outranks the default, in either direction.
const range = computed<TrendRange>(
  () => pickedRange(habit.id) ?? (isNarrow.value ? "month" : "year"),
);

const trendDays = computed(() => yearDays(year));

/** How many periods of the current size the year behind today still holds. */
const steps = computed(() => rangeSteps(year, today, range.value));

/** The month or the week on screen. Null for the year, which is all of it. */
const period = computed(() => rangePeriod(year, today, range.value, view.back));

/** The same stretch as two positions on the chart's axis. */
const window = computed(() => rangeDays(trendDays.value, period.value));

/**
 * Which month, or which week. The arrows step without saying where to, and a
 * calendar of bare numbers does not say it either.
 *
 * No year beside them: the page's own stepper names it. On its own it is what
 * keeps the line filled, so that the panel is as tall for a year as for a month.
 */
const periodLabel = computed(() => {
  if (!period.value) return String(year);

  const day = (date: string, options: Intl.DateTimeFormatOptions) =>
    new Date(`${date}T00:00:00`).toLocaleDateString(i18n.locale.value, options);

  if (range.value === "month") return day(period.value.from, { month: "long" });

  // Says a shared month once: "12.–18. Jan." rather than naming it twice.
  return new Intl.DateTimeFormat(i18n.locale.value, {
    day: "numeric",
    month: "short",
  }).formatRange(
    new Date(`${period.value.from}T00:00:00`),
    new Date(`${period.value.to}T00:00:00`),
  );
});

/**
 * What was logged in the stretch on screen. A year's total beside the word
 * "December" would be read as December's.
 */
const periodTotal = computed(() => {
  const shown = period.value;

  if (!shown) return stats.value.total;

  return roundValue(
    Object.entries(values).reduce(
      (sum, [date, value]) => (inPeriod(date, shown) ? sum + value : sum),
      0,
    ),
  );
});

/**
 * Past a thousand the decimals say nothing, and past a million the last digits
 * do not either. A phone has no room for them beside the legend.
 */
const totalText = computed(() => {
  const total = periodTotal.value;

  if (total >= 1_000_000) {
    return new Intl.NumberFormat(i18n.locale.value, {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(total);
  }

  return format(total >= 1000 ? Math.round(total) : total);
});

const pickRange = (option: TrendRange) => {
  rememberRange(habit.id, option);
  // The newest window of the new size, which is the one being lived in.
  view.back = 0;
};

// A year switched underneath brings a different number of windows with it, and
// the far end of the old one may not exist in the new.
// At once as well: a panel off the board misses the switch.
watch(
  [() => year, steps],
  () => {
    view.back = Math.min(view.back, steps.value);
  },
  { immediate: true },
);

/** Legend swatches, from "nothing" to "goal reached". */
const legendColors = computed(() =>
  LEVEL_MIX.map((mix) =>
    mix === 0
      ? null
      : `color-mix(in srgb, ${habit.color} ${mix}%, transparent)`,
  ),
);
</script>

<template>
  <UiCard
    no-body
    header-class="@container"
    :class="loading && 'busy opacity-65'"
  >
    <template #header>
      <!-- What the habit is, then how it is going. The figures take a row of
           their own on a narrow panel and sit beside the name on a wide one,
           by the panel's width alone, so that no two in a row differ. -->
      <!-- The card's own header is flatter than its body. The extra half makes
           the panel's edge the same width on all four sides. -->
      <div class="flex flex-wrap items-center gap-x-2 gap-y-3 py-2">
        <div class="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            class="h-9 w-1 shrink-0 rounded-full"
            :style="{ backgroundColor: habit.color }"
          />

          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h2 class="m-0 truncate text-h6">{{ habit.name }}</h2>

              <UiBadge v-if="habit.archived" variant="tertiary">
                {{ $t("habits.archived") }}
              </UiBadge>
            </div>

            <div class="flex items-center gap-1.5 text-xs text-accent">
              <span class="truncate" :title="aim">{{ aim }}</span>

              <UiTooltip
                v-if="goalSince"
                wrap
                :text="
                  $t('habits.stats.goal_since', { date: longDate(goalSince) })
                "
              >
                <iconify-icon icon="fa6-solid:arrow-up-right-dots" />
              </UiTooltip>

              <!-- Named rather than counted: "Sa, So" says what the
                   arrangement is, where "104" would only say how often it
                   came up. -->
              <UiTooltip
                v-if="!isMeasure && habit.restDays.length > 0"
                :text="$t('habits.stats.rest_days', { days: restDayNames })"
              >
                <span class="flex items-center gap-1 whitespace-nowrap">
                  <iconify-icon icon="fa6-solid:mug-hot" />
                  {{ restDayNames }}
                </span>
              </UiTooltip>
            </div>
          </div>
        </div>

        <!-- Pulled out by the space around the gear, so that the gear itself
             ends where everything below it does. -->
        <div
          class="-mr-2.5 flex shrink-0 items-center gap-1 @min-[600px]:order-last"
        >
          <!-- The board puts its drag grip here. -->
          <slot name="handle" />

          <UiButton
            variant="tertiary"
            square
            size="sm"
            :title="$t('habits.form.edit_title')"
            @click="emit('edit')"
          >
            <iconify-icon icon="fa6-solid:gear" />
          </UiButton>
        </div>

        <div
          class="grid w-full auto-cols-fr grid-flow-col gap-x-2 @min-[600px]:mr-3 @min-[600px]:w-auto @min-[600px]:auto-cols-auto @min-[600px]:gap-x-7"
        >
          <UiTooltip
            v-for="figure in figures"
            :key="figure.label"
            :text="figure.tip"
          >
            <span class="flex min-w-0 flex-col whitespace-nowrap">
              <span
                class="flex items-center gap-1 text-sm leading-5 font-semibold tabular-nums"
                :class="figure.valueClass ?? 'text-light'"
              >
                <iconify-icon
                  v-if="figure.icon"
                  :icon="figure.icon"
                  class="text-xs"
                  :class="figure.iconClass"
                />
                {{ figure.value }}

                <span
                  v-if="figure.note"
                  class="flex items-center gap-1 text-xs font-normal"
                  :class="figure.noteIcon ? 'text-accent' : figure.noteClass"
                >
                  <iconify-icon
                    v-if="figure.noteIcon"
                    :icon="figure.noteIcon"
                    :class="figure.noteClass"
                  />
                  {{ figure.note }}
                </span>
              </span>

              <span class="text-[0.6875rem] leading-4 text-accent">
                {{ figure.label }}
              </span>
            </span>
          </UiTooltip>
        </div>
      </div>
    </template>

    <UiCardBody class="@container flex flex-col gap-3">
      <!-- How much of the year is on screen, and a way along it. Above the days
           because it decides which days those are. Two rows or one by the width
           of the panel alone, never by what is in them: a longer label would
           otherwise wrap, and the panel would grow on the way from May to
           September. -->
      <div
        class="flex flex-col gap-x-3 gap-y-3 text-xs text-accent @min-[600px]:flex-row @min-[600px]:items-center @min-[600px]:justify-between"
      >
        <HabitsSegments
          :model-value="range"
          :options="RANGES"
          block
          class="@min-[600px]:w-64"
          @update:model-value="pickRange"
        >
          <template #default="{ option }">
            {{ $t(`habits.trend.range_${option}`) }}
          </template>
        </HabitsSegments>

        <!-- The arrows stand at the two ends of a fixed width, so neither moves
             from under the pointer as the month names change length. A year does
             not step: it keeps the line on a narrow panel, for the height, and
             gives it up where the picker stands on the same one. -->
        <div
          class="flex h-5 shrink-0 items-center justify-between @min-[600px]:w-52"
          :class="range === 'year' && '@min-[600px]:hidden'"
        >
          <button
            type="button"
            class="flex h-8 w-10 cursor-pointer items-center justify-start hover:text-light disabled:cursor-default disabled:opacity-25"
            :class="range === 'year' && 'invisible'"
            :disabled="view.back >= steps"
            :title="$t('habits.trend.earlier')"
            @click="view.back = Math.min(view.back + 1, steps)"
          >
            <iconify-icon icon="fa6-solid:chevron-left" />
          </button>

          <span class="truncate text-sm text-light">{{ periodLabel }}</span>

          <button
            type="button"
            class="flex h-8 w-10 cursor-pointer items-center justify-end hover:text-light disabled:cursor-default disabled:opacity-25"
            :class="range === 'year' && 'invisible'"
            :disabled="view.back <= 0"
            :title="$t('habits.trend.later')"
            @click="view.back = Math.max(view.back - 1, 0)"
          >
            <iconify-icon icon="fa6-solid:chevron-right" />
          </button>
        </div>
      </div>

      <HabitsTrendChart
        v-if="isMeasure"
        :habit="habit"
        :year="year"
        :values="values"
        :today="today"
        :show-readings="view.showReadings"
        :show-weeks="view.showWeeks"
        :carried="carried"
        :window="window"
        @select="emit('select', $event)"
      />

      <HabitsYearGrid
        v-else
        :habit="habit"
        :year="year"
        :values="values"
        :today="today"
        :range="range"
        :back="view.back"
        @select="emit('select', $event)"
      />

      <!-- Two lines, and a switch each. As tall as the grid's own
           legend, so both kinds of panel stand the same height. -->
      <div
        v-if="isMeasure"
        class="flex h-4 items-center gap-3 text-xs text-accent"
      >
        <button
          type="button"
          class="flex h-8 cursor-pointer items-center gap-1.5 transition-opacity duration-150"
          :class="!view.showReadings && 'opacity-40'"
          :aria-pressed="view.showReadings"
          @click="view.showReadings = !view.showReadings"
        >
          <span
            class="h-0.5 w-4 shrink-0 rounded-full"
            :style="{ backgroundColor: habit.color }"
          />
          {{ $t("habits.trend.readings") }}
        </button>

        <button
          type="button"
          class="flex h-8 cursor-pointer items-center gap-1.5 transition-opacity duration-150"
          :class="!view.showWeeks && 'opacity-40'"
          :aria-pressed="view.showWeeks"
          @click="view.showWeeks = !view.showWeeks"
        >
          <span class="h-0.5 w-4 shrink-0 rounded-full bg-light/65" />
          {{ $t("habits.trend.weekly") }}
        </button>
      </div>

      <!-- A line needs no legend; its axis says the same thing. -->
      <div
        v-if="!isMeasure"
        class="flex h-4 min-w-0 items-center justify-between gap-x-3 text-xs text-accent"
      >
        <span class="truncate">
          {{
            $t("habits.stats.total", {
              total: totalText,
              unit: habit.unit,
            })
          }}
        </span>

        <span class="flex shrink-0 items-center gap-1">
          {{ $t("habits.legend.less") }}
          <span
            v-for="(swatch, level) in legendColors"
            :key="level"
            class="size-2.5 rounded-xs"
            :class="!swatch && 'bg-dark-gray-500/40'"
            :style="{ backgroundColor: swatch ?? undefined }"
          />
          {{ $t("habits.legend.more") }}
        </span>
      </div>
    </UiCardBody>
  </UiCard>
</template>

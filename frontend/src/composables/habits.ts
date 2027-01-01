import axios from "axios";
import { toIsoDate } from "@composables/calendar";
import type {
  Habit,
  HabitDay,
  HabitEntries,
  HabitGoalPeriod,
  HabitStreak,
  HabitYearRecap,
} from "@/types/Habit.ts";

/**
 * The goal as it stood on one day.
 *
 * A habit whose goal has never been moved has no periods at all, and the one it
 * carries now is the one it has always had. Once it does move, each day is
 * measured against the goal that was set at the time: a bar raised today does
 * not unmake the days that cleared the old one. Mirrors `Habit.goal_on`.
 */
export const goalOn = (habit: Habit, date: string) => {
  let chosen: HabitGoalPeriod | null = null;

  for (const period of habit.goals) {
    if (period.since > date) break;

    chosen = period;
  }

  // Older than the first period on record, which is the earliest goal there is
  // any word of, so it answers for the days before it too.
  chosen ??= habit.goals[0] ?? null;

  return chosen
    ? { goal: chosen.goal, goalMax: chosen.goalMax }
    : { goal: habit.goal, goalMax: habit.goalMax };
};

/**
 * Whether a day's value counts as the goal reached.
 *
 * The one place the rule lives on this side, mirroring `Habit.met_by` on the
 * other, so a zone cannot mean one thing to a square and another to a streak.
 */
export const isMet = (value: number, goal: number, goalMax: number | null) =>
  value >= goal && (goalMax === null || value <= goalMax);

/** Past the top of the zone: full, but missed, and not by being short. */
export const isOver = (value: number, goalMax: number | null) =>
  goalMax !== null && value > goalMax;

/**
 * The ring a day over the top of the zone is drawn with. A fixed colour rather
 * than the habit's own: overshooting is the same news whatever is being
 * tracked, and it has to read differently from the ring a rest day gets.
 */
export const OVER_RING = "inset 0 0 0 1.5px var(--color-warning)";

/** How full a day's square is painted, 0 (nothing logged) to 5 (goal reached). */
export const levelOf = (value: number, goal: number) => {
  if (value <= 0) return 0;

  const ratio = goal > 0 ? value / goal : 1;

  if (ratio >= 1) return 5;
  if (ratio >= 0.75) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 0.25) return 2;

  return 1;
};

/** Opacity of each level, as a percentage of the habit's colour. */
export const LEVEL_MIX = [0, 22, 40, 58, 76, 100];

/** The habit's colour faded to the level. Null at 0, for the neutral square. */
export const levelColor = (color: string, level: number) => {
  if (level <= 0) return null;

  return `color-mix(in srgb, ${color} ${LEVEL_MIX[level]}%, transparent)`;
};

/** What the card behind a square is, once its own half-transparency is resolved. */
const CARD_RGB = [37, 37, 37];

/** Light text or dark, whichever the square it sits on can actually carry. */
const INK = { light: "rgb(255 255 255 / 0.8)", dark: "rgb(12 13 15)" };

/** Where a square stops being dark enough to read white text off. */
const INK_SPLIT = 0.56;

/**
 * The ink for a date written inside its square, in the calendar a phone
 * draws its month as.
 *
 * Worked out rather than picked by level, because the levels are not the same
 * brightness for every habit: amber at half strength is already brighter than
 * forest green at full. The square's colour is mixed down with transparency, so
 * what the eye gets is the habit's colour composited over the card, and that is
 * what decides.
 */
export const levelInk = (color: string, level: number) => {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());

  // Anything but a plain hex colour, which is all the picker offers. White over
  // a square of unknown brightness is the safer guess on a dark card.
  if (!hex) return INK.light;

  const mix = LEVEL_MIX[level] / 100;
  const channels = [0, 2, 4].map((at) => {
    const own = parseInt(hex[1].slice(at, at + 2), 16);

    return own * mix + CARD_RGB[at / 2] * (1 - mix);
  });

  // Rec. 601 luma. Close enough for a choice between two inks, and it does not
  // need the sRGB curve undone first.
  const luma =
    (0.299 * channels[0] + 0.587 * channels[1] + 0.114 * channels[2]) / 255;

  return luma > INK_SPLIT ? INK.dark : INK.light;
};

/** Two decimals, matching what the database stores. */
const PLACES = 100;

/** Takes a comma as readily as a point, since a German keyboard types one. */
export const parseDecimal = (input: string | number | null | undefined) => {
  if (typeof input === "number") return Number.isFinite(input) ? input : NaN;

  const normalised = String(input ?? "")
    .replace(",", ".")
    .trim();

  return normalised === "" ? NaN : Number(normalised);
};

/**
 * Pins a number to the stored precision. Without it, "+0.5" twice on a 0.1 step
 * leaves 0.30000000000000004 on the screen.
 */
export const roundValue = (value: number) =>
  Math.round(value * PLACES) / PLACES;

/** Thousands separators, and at most the two decimals that are stored. */
export const formatNumber = (value: number, locale: string) =>
  value.toLocaleString(locale, { maximumFractionDigits: 2 });

/** The goal as it reads on screen: one number, or the two ends of the zone. */
export const goalRange = (
  goal: number,
  goalMax: number | null,
  locale: string,
) =>
  goalMax === null
    ? formatNumber(goal, locale)
    : `${formatNumber(goal, locale)}–${formatNumber(goalMax, locale)}`;

/** The same, for the goal a habit carries now. */
export const goalLabel = (habit: Habit, locale: string) =>
  goalRange(habit.goal, habit.goalMax, locale);

/**
 * The year grid's geometry, in pixels. `HabitsYearGrid` builds itself from these
 * and `gridHeight()` computes from the same numbers, which is how a chart beside
 * a grid ends up exactly as tall. Hard-code one in a template and they drift.
 */
export const GRID = {
  /** Weeks in a year. 53 columns, since a year rarely starts on a Monday. */
  columns: 53,
  rows: 7,
  /** Between squares, and between the weekday rows that line up with them. */
  gap: 2,
  /** The month band above the squares. */
  header: 17,
  /** The weekday column, and its distance from the first square. */
  labelWidth: 18,
  labelGap: 4,
  /**
   * The smallest a square may get before the year is split across stacked
   * blocks instead. Roughly what the grid used to shrink to before it gave up
   * and scrolled sideways.
   */
  minSquare: 6,
  /** Between two stacked blocks, where the year does not fit in one. */
  blockGap: 10,
  /** Past this the year is better read by scrolling the page, not the grid. */
  maxBlocks: 4,
  /** Between the days of the calendar a phone draws its month as. */
  cellGap: 4,
};

/** The width the squares themselves have to share, at a given panel width. */
const squareSpan = (available: number) =>
  available - GRID.labelWidth - GRID.labelGap;

/** How wide one square comes out at, with the year cut into so many blocks. */
const squareSize = (available: number, blocks: number) => {
  const columns = Math.ceil(GRID.columns / blocks);

  return (squareSpan(available) - (columns - 1) * GRID.gap) / columns;
};

/**
 * How many stacked blocks the year is drawn in.
 *
 * One, nearly always. A phone is the exception: 53 columns across 300 points
 * leaves squares under four pixels wide, too small to read and far too small to
 * hit. Cutting the year in half and stacking the halves gets them back to a
 * usable size, and it keeps the whole year on the screen — which scrolling the
 * grid sideways, as it used to, never did.
 */
export const gridBlocks = (available: number) => {
  for (let blocks = 1; blocks < GRID.maxBlocks; blocks += 1) {
    if (squareSize(available, blocks) >= GRID.minSquare) return blocks;
  }

  return GRID.maxBlocks;
};

/** How tall a year of squares stands inside a panel of the given width. */
export const gridHeight = (available: number) => {
  const blocks = gridBlocks(available);
  const square = Math.max(squareSize(available, blocks), 1);
  const block = GRID.header + GRID.rows * square + (GRID.rows - 1) * GRID.gap;

  return blocks * block + (blocks - 1) * GRID.blockGap;
};

/** How much of a day's goal was reached, in percent, for a tile to fill to. */
export const fillOf = (day: HabitDay) => {
  if (day.value <= 0) return 0;
  if (day.goal <= 0) return 100;

  // A floor, or the first glass of eight would be a line nobody sees.
  return Math.min(100, Math.max(8, (day.value / day.goal) * 100));
};

/** The year's columns cut into the stacked blocks it is drawn in. */
export const splitWeeks = (weeks: HabitDay[][], blocks: number) => {
  if (blocks <= 1) return [weeks];

  const size = Math.ceil(weeks.length / blocks);

  return Array.from({ length: blocks }, (_, block) =>
    weeks.slice(block * size, (block + 1) * size),
  ).filter((block) => block.length > 0);
};

/** The weekday of an ISO date, Monday as 0. `getDay()` puts Sunday at 0. */
export const weekdayOf = (date: string) =>
  (new Date(`${date}T00:00:00`).getDay() + 6) % 7;

/** Whether a day falls on one of the weekdays the goal is not asked on. */
export const isRestDay = (date: string, restDays: number[]) =>
  restDays.includes(weekdayOf(date));

/**
 * The blank cells around the turn of the year. Frozen and shared: they hold
 * nothing that differs from one to the next.
 */
const PADDING_DAY: HabitDay = Object.freeze({
  date: null,
  value: 0,
  goal: 0,
  goalMax: null,
  level: 0,
  rest: false,
  over: false,
  future: false,
});

/** Every day of a year as "YYYY-MM-DD", so an axis can be time and not readings. */
export const yearDays = (year: number) => {
  const first = new Date(year, 0, 1);
  const count =
    (new Date(year + 1, 0, 1).getTime() - first.getTime()) / 86400000;

  return Array.from({ length: count }, (_, index) =>
    toIsoDate(new Date(year, 0, 1 + index)),
  );
};

/**
 * The last day of a year that can be pointed at: today, or the whole of it
 * where the year has already been lived through.
 */
export const lastLiveDay = (days: string[], today: string) => {
  const future = days.findIndex((day) => day > today);

  return future === -1 ? days.length - 1 : future - 1;
};

/** How much of a year is on screen at once. */
export const RANGES = ["year", "month", "week"] as const;

export type TrendRange = (typeof RANGES)[number];

/** The first and last day of the stretch on screen, both inclusive. */
export interface RangePeriod {
  from: string;
  to: string;
}

/**
 * The stretch of the year a panel shows, as real calendar periods.
 *
 * Counted back from the last day there is anything to see — today in the year
 * being lived, New Year's Eve in one gone by — so the newest window is always
 * the one being lived in and `back` walks away from it a month or a week at a
 * time.
 *
 * Calendar months and Monday-to-Sunday weeks, not rolling spans of thirty or
 * seven days: a view labelled "January" has to be January, and a grid square
 * has to sit under the weekday it fell on. Null for the year, which is the
 * whole thing and needs no window at all.
 */
export const rangePeriod = (
  year: number,
  today: string,
  range: TrendRange,
  back: number,
): RangePeriod | null => {
  if (range === "year") return null;

  const days = yearDays(year);
  const live = lastLiveDay(days, today);

  // A year that has not begun has no window on it.
  if (live < 0) return null;

  if (range === "month") {
    const month = Number(days[live].slice(5, 7)) - 1 - back;

    // Stepped back past January, which is off the start of the year.
    if (month < 0) return null;

    return {
      from: toIsoDate(new Date(year, month, 1)),
      // Day zero of the next month is the last day of this one.
      to: toIsoDate(new Date(year, month + 1, 0)),
    };
  }

  const monday = live - weekdayOf(days[live]) - back * 7;

  if (monday + 6 < 0) return null;

  // The turn of the year cuts the first and last week short. The year's own
  // grid has nothing to show of the other half of them either way.
  return {
    from: days[Math.max(0, monday)],
    to: days[Math.min(days.length - 1, monday + 6)],
  };
};

/** How many periods of this size the year behind the live day still holds. */
export const rangeSteps = (year: number, today: string, range: TrendRange) => {
  if (range === "year") return 0;

  const days = yearDays(year);
  const live = lastLiveDay(days, today);

  if (live < 0) return 0;

  return range === "month"
    ? Number(days[live].slice(5, 7)) - 1
    : Math.floor((weekdayOf(days[0]) + live) / 7);
};

/** Whether a day falls inside the period on screen. */
export const inPeriod = (date: string, period: RangePeriod) =>
  date >= period.from && date <= period.to;

/** The period as the first and last index of it, which is what an axis wants. */
export const rangeDays = (days: string[], period: RangePeriod | null) => {
  if (!period) return null;

  const min = days.indexOf(period.from);
  const max = days.indexOf(period.to);

  return min < 0 || max < 0 ? null : { min, max };
};

/**
 * The week columns a period is drawn across. A calendar month runs over four
 * to six of them, and the first and last carry a few days of the months either
 * side, which the grid draws faintly rather than leaving out — taking them out
 * would put the remaining days under the wrong weekday.
 */
export const rangeColumns = (
  weeks: HabitDay[][],
  period: RangePeriod | null,
) => {
  if (!period) return null;

  const columns = weeks.filter((week) =>
    week.some((day) => day.date && inPeriod(day.date, period)),
  );

  return columns.length > 0 ? columns : null;
};

/**
 * One column per week, Monday at the top. The first and last column are padded
 * with null days so every column holds seven cells.
 */
export const yearWeeks = (
  habit: Habit,
  year: number,
  values: Record<string, number>,
  today: string,
): HabitDay[][] => {
  const first = new Date(year, 0, 1);
  // Monday-based: getDay() puts Sunday at 0.
  const offset = (first.getDay() + 6) % 7;
  const dayCount = yearDays(year).length;

  const weeks: HabitDay[][] = [];
  let week: HabitDay[] = [];

  for (let cell = 0; cell < offset + dayCount; cell++) {
    const dayOfYear = cell - offset;

    if (dayOfYear < 0) {
      week.push(PADDING_DAY);
    } else {
      const date = toIsoDate(new Date(year, 0, 1 + dayOfYear));
      const value = values[date] ?? 0;
      // Not the habit's current goal: a day is painted against the goal it was
      // actually kept under, so raising the bar does not empty out the squares
      // behind it.
      const { goal, goalMax } = goalOn(habit, date);

      // ISO dates sort like strings.
      week.push({
        date,
        value,
        goal,
        goalMax,
        level: levelOf(value, goal),
        rest: isRestDay(date, habit.restDays),
        over: isOver(value, goalMax),
        future: date > today,
      });
    }

    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }

  // Trailing days of the final, incomplete week.
  while (week.length > 0 && week.length < 7) {
    week.push(PADDING_DAY);
  }

  if (week.length > 0) weeks.push(week);

  return weeks;
};

/**
 * How many columns at the end of a block carry no month label. A label is
 * wider than the squares under it and overhangs the ones that follow, which is
 * fine in the middle of a year and runs off the edge at the end of one.
 */
const LABEL_OVERHANG = 2;

/**
 * Which column each month's label goes above. A month starting late in a column
 * is skipped, or its label would sit on top of the previous one.
 */
export const monthColumns = (weeks: HabitDay[][]) => {
  const columns: { month: number; column: number }[] = [];

  weeks.forEach((week, column) => {
    const firstDay = week.find((day) => day.date !== null);

    if (!firstDay?.date) return;

    const date = new Date(`${firstDay.date}T00:00:00`);

    if (date.getDate() > 7) return;
    if (columns[columns.length - 1]?.month === date.getMonth()) return;
    // Nothing that would hang off the right-hand end of the block.
    if (column > weeks.length - 1 - LABEL_OVERHANG) return;

    columns.push({ month: date.getMonth(), column });
  });

  return columns;
};

/**
 * The ring a day off is drawn with: the habit's own colour, on whatever the
 * square already holds. A rest day is not an amount, so it cannot be a shade
 * of the same scale as the others without reading as one.
 */
export const restRing = (color: string) =>
  `inset 0 0 0 1.5px color-mix(in srgb, ${color} 65%, transparent)`;

/**
 * Days the goal was met, and the total, for the year on screen. Streaks are
 * absent on purpose: they run past New Year, so only the server can count them.
 */
export const habitStats = (habit: Habit, values: Record<string, number>) => {
  let done = 0;
  let total = 0;

  for (const [date, value] of Object.entries(values)) {
    total += value;

    const { goal, goalMax } = goalOn(habit, date);

    if (isMet(value, goal, goalMax)) done += 1;
  }

  // Summed as floats, so the total needs pinning back to two decimals.
  return { done, total: roundValue(total) };
};

/** What a measurement's year says. `toTarget` is signed, never judged. */
export const measureStats = (
  values: Record<string, number>,
  target: number,
) => {
  const dates = Object.keys(values).sort();

  if (dates.length === 0) {
    return {
      count: 0,
      latest: null,
      latestDate: null,
      delta: 0,
      toTarget: null,
      closed: 0,
      min: 0,
      max: 0,
    };
  }

  const readings = dates.map((date) => values[date]);
  const latestDate = dates[dates.length - 1];
  const latest = values[latestDate];

  return {
    count: dates.length,
    latest,
    latestDate,
    delta: roundValue(latest - readings[0]),
    toTarget: roundValue(latest - target),
    // How much of the gap to the target was closed; positive means nearer.
    // The target is what decides which way is forwards, so a falling weight
    // and a rising balance both read as progress without a special case.
    closed: roundValue(
      Math.abs(readings[0] - target) - Math.abs(latest - target),
    ),
    min: Math.min(...readings),
    max: Math.max(...readings),
  };
};

/** The Monday of a date's week, as "YYYY-MM-DD". */
export const mondayOf = (date: string) => {
  const day = new Date(`${date}T00:00:00`);

  day.setDate(day.getDate() - weekdayOf(date));

  return toIsoDate(day);
};

/**
 * The readings of each week, averaged, oldest week first.
 *
 * A week nothing was measured in is absent rather than zero: a fortnight
 * without a weigh-in is no news, and averaging it as nothing would draw a cliff
 * where there was only a holiday.
 *
 * Weighted by reading, not by day, which is the honest average of what was
 * actually measured. A week weighed on Monday and Friday is the mean of those
 * two, and it does not pretend to know about the days in between.
 */
export const weeklyAverages = (values: Record<string, number>) => {
  const weeks = new Map<string, { total: number; count: number }>();

  for (const [date, value] of Object.entries(values)) {
    const week = weeks.get(mondayOf(date)) ?? { total: 0, count: 0 };

    week.total += value;
    week.count += 1;

    weeks.set(mondayOf(date), week);
  }

  return [...weeks.entries()]
    .sort(([one], [other]) => one.localeCompare(other))
    .map(([week, { total, count }]) => ({
      week,
      count,
      average: roundValue(total / count),
    }));
};

/** One reading of a measurement, and the day it was taken. */
export interface HabitReading {
  date: string;
  value: number;
}

/**
 * The reading in force on a day: the last one at or before it, else the first
 * one after. Only *offered* by the day editor; nothing is stored in between.
 */
export const carriedReading = (
  values: Record<string, number>,
  date: string,
): HabitReading | null => {
  const dates = Object.keys(values).sort();
  const day = dates.filter((entry) => entry <= date).pop() ?? dates[0];

  return day === undefined ? null : { date: day, value: values[day] };
};

/**
 * Where a reading stands to the target, as a message and what goes in it. That
 * distance is what a measurement is kept for; a fraction of the target would
 * read as four-fifths of a goal rather than as five kilos to go.
 */
export const targetMessage = (habit: Habit, value: number, locale: string) => {
  const { unit } = habit;
  const target = formatNumber(habit.goal, locale);

  if (value <= 0) {
    return { key: "habits.trend.target", params: { value: target, unit } };
  }

  const goal = `${target} ${unit}`.trim();
  const distance = roundValue(value - habit.goal);

  if (distance === 0) {
    return { key: "habits.stats.at_target", params: { goal } };
  }

  return {
    key:
      distance > 0 ? "habits.stats.above_target" : "habits.stats.below_target",
    params: { delta: formatNumber(Math.abs(distance), locale), unit, goal },
  };
};

export const api = {
  year: (year: number) =>
    axios
      .get<{
        year: number;
        entries: HabitEntries;
        /** Readings from before that year, for the measurements' trend lines. */
        carried: HabitEntries;
      }>(`/momentum/api/year/${year}/`)
      .then((response) => response.data),

  /** A year looked back on. Null for one that is empty or not over. */
  yearRecap: (year: number) =>
    axios
      .get<{
        recap: HabitYearRecap | null;
      }>(`/momentum/api/year/${year}/recap/`)
      .then((response) => response.data.recap),

  /** Keeps a year's look back from opening by itself a second time. */
  yearRecapSeen: (year: number) =>
    axios.post(`/momentum/api/year/${year}/recap/seen/`),

  create: (habit: Partial<Habit>) =>
    axios
      .post<{ habit: Habit }>("/momentum/api/habit/", habit)
      .then((response) => response.data.habit),

  update: (id: number, habit: Partial<Habit>) =>
    axios
      .post<{ habit: Habit }>(`/momentum/api/habit/${id}/`, habit)
      .then((response) => response.data.habit),

  remove: (id: number) => axios.post(`/momentum/api/habit/${id}/delete/`),

  /** Saves the whole arrangement, not a move. See the view's docstring. */
  layout: (habits: { id: number; wide: boolean }[]) =>
    axios
      .post<{ habits: Habit[] }>("/momentum/api/layout/", { habits })
      .then((response) => response.data.habits),

  /**
   * Marks the weekly look back as seen, up to the week that just ended.
   *
   * Sent when the dialog opens, not when it is closed: a recap that is on the
   * screen has been seen, and a tab closed on it must not bring it back.
   */
  recapSeen: () => axios.post("/momentum/api/recap/seen/"),

  log: (id: number, date: string, value: number) =>
    axios
      .post<{
        habitId: number;
        date: string;
        value: number;
        streak: HabitStreak;
      }>(`/momentum/api/habit/${id}/log/`, { date, value })
      .then((response) => response.data),
};

import type {
  HabitYearBucket,
  HabitYearEntry,
  HabitYearRecap,
} from "@/types/Habit.ts";

/**
 * The pages of a year's look back. Which ones there are depends on the year: a
 * page with nothing to say is left out rather than shown with a zero on it.
 */
export type YearSlide = { color: string } & (
  | { kind: "intro" | "active" | "month" | "compare" | "character" | "summary" }
  | { kind: "top"; ranking: HabitYearEntry[] }
  | { kind: "totals"; habits: HabitYearEntry[] }
  | { kind: "run"; habit: HabitYearEntry }
  | { kind: "measure"; habit: HabitYearEntry }
);

/** For a year of one or two habits, which would otherwise be all one colour. */
const SPARE_COLORS = ["#6f42c1", "#0d6efd", "#198754", "#d63384", "#fd7e14"];

/** Below these a page would be making a fuss about very little. */
const RUN_WORTH_TELLING = 3;
const DAYS_FOR_A_PATTERN = 14;

/** How many rows fit, in the ranking and among the totals. */
const ROWS = { ranking: 5, totals: 4 };

/** The daily goals by how often they were met. Ties go by how often asked. */
export const rankedHabits = (recap: HabitYearRecap) =>
  recap.habits
    .filter((habit) => (habit.done ?? 0) > 0)
    .sort(
      (a, b) =>
        (b.done ?? 0) - (a.done ?? 0) ||
        (b.done ?? 0) / b.possible - (a.done ?? 0) / a.possible,
    );

/** The habit that holds the year's longest run. */
export const longestRun = (recap: HabitYearRecap) =>
  recap.habits.reduce<HabitYearEntry | null>(
    (best, habit) =>
      (habit.run?.days ?? 0) > (best?.run?.days ?? 0) ? habit : best,
    null,
  );

/**
 * Whether the year is counted in goals met. One of measurements alone has none,
 * and is counted in entries instead.
 */
export const countsGoals = (recap: HabitYearRecap) => recap.totals.done > 0;

export const loggedTotal = (recap: HabitYearRecap) =>
  recap.habits.reduce((sum, habit) => sum + habit.logged, 0);

/**
 * How strong each bucket was. Months by their number, which is what a year
 * feels like; weekdays by their share, because a habit that rests on Sundays
 * was never going to have a big one.
 */
export const monthStrength = (recap: HabitYearRecap) =>
  recap.months.map((month) => (countsGoals(recap) ? month.done : month.logged));

export const weekdayStrength = (recap: HabitYearRecap) =>
  recap.weekdays.map((day: HabitYearBucket) => {
    if (!countsGoals(recap)) return day.logged;

    return day.possible > 0 ? day.done / day.possible : 0;
  });

export const strongest = (values: number[]) =>
  values.indexOf(Math.max(...values));

export const yearSlides = (recap: HabitYearRecap): YearSlide[] => {
  const ranking = rankedHabits(recap);
  const runner = longestRun(recap);
  const pattern = recap.totals.activeDays >= DAYS_FOR_A_PATTERN;
  const slides: YearSlide[] = [];

  const colors = [
    ...new Set([
      ...(ranking.length > 0 ? ranking : recap.habits).map(
        (habit) => habit.color,
      ),
      ...SPARE_COLORS,
    ]),
  ];
  let turn = 0;

  // A page about a habit wears that habit's colour. The others take turns with
  // what is left, never the one that was just on the screen.
  const nextColor = (upcoming?: string) => {
    const last = slides[slides.length - 1]?.color;

    do turn += 1;
    while (
      colors[turn % colors.length] === last ||
      colors[turn % colors.length] === upcoming
    );

    return colors[turn % colors.length];
  };

  slides.push({ kind: "intro", color: colors[0] });
  slides.push({ kind: "active", color: nextColor(ranking[0]?.color) });

  if (ranking.length > 0) {
    slides.push({
      kind: "top",
      color: ranking[0].color,
      ranking: ranking.slice(0, ROWS.ranking),
    });
    slides.push({
      kind: "totals",
      color: nextColor(runner?.color),
      habits: ranking.slice(0, ROWS.totals),
    });
  }

  if (runner && (runner.run?.days ?? 0) >= RUN_WORTH_TELLING) {
    slides.push({ kind: "run", color: runner.color, habit: runner });
  }

  if (pattern) slides.push({ kind: "month", color: nextColor() });

  // The one that was measured most. A second would be the same page again.
  const measured = recap.habits
    .filter((habit) => habit.kind === "measure" && habit.logged > 1)
    .sort((a, b) => b.logged - a.logged)[0];

  if (measured) {
    slides.push({ kind: "measure", color: measured.color, habit: measured });
  }

  if (recap.previous) slides.push({ kind: "compare", color: nextColor() });
  if (pattern) slides.push({ kind: "character", color: nextColor() });

  slides.push({ kind: "summary", color: nextColor() });

  return slides;
};

/** The year's days as twelve rows of up to thirty-one. */
export const yearTiles = (recap: HabitYearRecap) => {
  let at = 0;

  return Array.from({ length: 12 }, (_, month) =>
    Array.from(
      { length: new Date(recap.year, month + 1, 0).getDate() },
      () => recap.levels[at++],
    ),
  );
};

/** White over the page's colour, by level. The first is a day left empty. */
const TILE_INK = [0.12, 0.3, 0.45, 0.62, 0.8, 1];

export const tileInk = (level: number) => TILE_INK[level];

/** The ground everything stands on. `--color-space-blue`, for the canvas. */
export const SLIDE_GROUND = "#071c39";

/** How light a colour may be and still carry white text, small print included. */
const LIGHTEST = 0.15;

/** How far round the colour wheel the second blob is from the first. */
const COMPANION = 38;

/** From orange to lime the next colour along is olive, so these turn back. */
const WARM = { from: 10, to: 100 };

const channel = (
  hue: number,
  saturation: number,
  light: number,
  at: number,
) => {
  const k = (at + hue / 30) % 12;

  return (
    light -
    saturation *
      Math.min(light, 1 - light) *
      Math.max(-1, Math.min(k - 3, 9 - k, 1))
  );
};

/** Relative luminance, as WCAG works contrast out from it. */
const luminance = (rgb: number[]) => {
  const [red, green, blue] = rgb.map((value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/** The brightest version of a hue that white can still be read on. */
const glow = (hue: number, saturation: number) => {
  let rgb = [0, 0, 0];

  for (let light = 0.6; light > 0.1; light -= 0.01) {
    rgb = [0, 8, 4].map((at) => channel(hue, saturation, light, at));

    if (luminance(rgb) <= LIGHTEST) break;
  }

  return `rgb(${rgb.map((value) => Math.round(value * 255)).join(", ")})`;
};

/**
 * The two colours a page glows in: the habit's own, and one a little further
 * round the wheel.
 *
 * Worked out as plain numbers rather than left to CSS, because the shared
 * picture is painted from them too, and a canvas understands less.
 */
export const slideColors = (color: string) => {
  const [red, green, blue] = [1, 3, 5].map(
    (at) => parseInt(color.slice(at, at + 2), 16) / 255,
  );
  const most = Math.max(red, green, blue);
  const spread = most - Math.min(red, green, blue);

  let hue = 0;

  if (spread > 0) {
    if (most === red) hue = ((green - blue) / spread + 6) % 6;
    else if (most === green) hue = (blue - red) / spread + 2;
    else hue = (red - green) / spread + 4;
  }

  hue *= 60;

  // A grey stays one. Anything else may be as bright as it likes.
  const saturation = spread === 0 ? 0 : 0.82;

  const step = hue >= WARM.from && hue <= WARM.to ? -COMPANION : COMPANION;

  return {
    near: glow(hue, saturation),
    far: glow((hue + step + 360) % 360, saturation),
  };
};

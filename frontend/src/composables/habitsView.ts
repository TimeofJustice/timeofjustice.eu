import { reactive } from "vue";
import { RANGES } from "@composables/habits";
import type { TrendRange } from "@composables/habits";

/**
 * How each habit's panel is being looked at, kept outside the panel itself.
 *
 * A panel dropped into another row is torn down and built again, and anything
 * it held would go with it: the drop would throw the month being looked at back
 * to the year, for every panel the move shifted along.
 */
interface HabitView {
  /** Periods stepped back from the newest. */
  back: number;
  /** Which of the chart's two lines are drawn. */
  showReadings: boolean;
  showWeeks: boolean;
}

const STORAGE_KEY = "momentum-ranges";

const isRange = (value: unknown): value is TrendRange =>
  RANGES.includes(value as TrendRange);

// Storage can be switched off or hold anything at all. Neither is worth more
// than falling back to the default range.
const stored = (): Record<string, TrendRange> => {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "{}",
    );

    return Object.fromEntries(
      Object.entries(saved ?? {}).filter(([, range]) => isRange(range)),
    );
  } catch {
    return {};
  }
};

/** The ranges picked by hand, by habit. These outlive a reload. */
const ranges = reactive<Record<string, TrendRange>>(stored());

const views = reactive<Record<string, HabitView>>({});

/** The range picked for a habit, or undefined while it follows the default. */
export const pickedRange = (id: number): TrendRange | undefined => ranges[id];

export const rememberRange = (id: number, range: TrendRange) => {
  ranges[id] = range;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ranges));
  } catch {
    // Still remembered for as long as the page is open.
  }
};

export const habitView = (id: number): HabitView => {
  views[id] ??= { back: 0, showReadings: true, showWeeks: true };

  return views[id];
};

/**
 * Back to the newest period everywhere, for when the board is left. Coming back
 * to it a while later should show now, not wherever the arrows last stood.
 */
export const resetViews = () => {
  for (const view of Object.values(views)) view.back = 0;
};

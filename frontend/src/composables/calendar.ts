/**
 * Days as "YYYY-MM-DD". Text that sorts like a date, compares like one, and has
 * no time of day in it for a timezone to push over midnight.
 */
export const toIsoDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** The local midnight a day starts on. */
export const fromIsoDate = (day: string) => new Date(`${day}T00:00:00`);

/** A day some days on. By the calendar, so a clock change cannot lose an hour. */
export const shiftDay = (day: string, days: number) => {
  const date = fromIsoDate(day);

  date.setDate(date.getDate() + days);

  return toIsoDate(date);
};

/** The same day some months on, or the last one of a month that is too short. */
export const shiftMonth = (day: string, months: number) => {
  const date = fromIsoDate(day);
  const wanted = date.getDate();

  date.setDate(1);
  date.setMonth(date.getMonth() + months);

  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();

  date.setDate(Math.min(wanted, last));

  return toIsoDate(date);
};

/** Weeks a month is drawn with: as many as the longest of them can touch. */
const WEEKS = 6;

/**
 * The days a month is drawn with, Monday first. Always six weeks, filled up from
 * the months around it, so that paging through a year never changes the height.
 */
export const monthGrid = (year: number, month: number) => {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;

  return Array.from({ length: WEEKS * 7 }, (_, index) =>
    toIsoDate(new Date(year, month, 1 - lead + index)),
  );
};

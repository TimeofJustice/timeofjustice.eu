import type { Habit } from "@/types/Habit.ts";

/**
 * How the Momentum board is laid out, and what dragging a panel around it
 * means. Pure functions, kept out of the component: a drop has to say exactly
 * what it will do before it happens, and that promise is worth being able to
 * read in one place.
 *
 * The board is stored as a running order plus a `wide` flag each. Those two
 * only *imply* who shares a row, which is the trap: working a drop out on the
 * running order made a seam promise one neighbour and hand over another, since
 * whether two panels pair up depends on how many panels came before them. So
 * everything here is said in rows, and the running order is worked back out at
 * the end by `flattenRows`.
 */

/** How many panels a row holds where two of them fit. */
const PAIR = 2;

/**
 * The board cut into rows. A `wide` habit takes one to itself, the rest pair up.
 *
 * `paired` is false below the breakpoint where two panels fit a row; there each
 * panel owns its row whatever its flag says.
 */
export const packRows = (habits: Habit[], paired: boolean): Habit[][] => {
  if (!paired) return habits.map((habit) => [habit]);

  const laid: Habit[][] = [];
  let row: Habit[] = [];

  for (const habit of habits) {
    if (habit.wide) {
      if (row.length > 0) laid.push(row);

      laid.push([habit]);
      row = [];
      continue;
    }

    row.push(habit);

    if (row.length === PAIR) {
      laid.push(row);
      row = [];
    }
  }

  if (row.length > 0) laid.push(row);

  return laid;
};

export interface LiftedBoard {
  /** The rows with the dragged panel taken out, empty rows dropped. */
  open: Habit[][];
  /** For each row on screen, where a new row in front of it lands in `open`. */
  slot: number[];
}

/**
 * The rows with one panel lifted out of wherever it sits.
 *
 * The panel stays on screen while it is being dragged, faded, so the board
 * being aimed at and the board a drop lands on are not the same one. This is
 * the second, and `slot` is what ties a row on screen back to it.
 */
export const liftPanel = (
  rows: Habit[][],
  movingId: number | null,
): LiftedBoard => {
  const open: Habit[][] = [];
  const slot: number[] = [];

  for (const row of rows) {
    const kept =
      movingId === null ? row : row.filter((habit) => habit.id !== movingId);

    slot.push(open.length);

    if (kept.length > 0) open.push(kept);
  }

  return { open, slot };
};

/** What dropping on a zone would do. */
export interface BoardLanding {
  /** Where a row of its own would go. Null when the panel joins a row instead. */
  own: number | null;
  /** The row it joins, and the gap in it the panel is dropped into. */
  join: { row: number; at: number } | null;
  /** Which half of the row the panel would take. Null for a row of its own. */
  side: "left" | "right" | null;
  /** The panel it would come to rest beside. Outlined, to show the pairing. */
  partner: number | null;
  /**
   * The panel pushed out into a row of its own to make space, when the row being
   * joined is already full. It keeps the side of the row it was already on.
   */
  bumped: number | null;
}

/**
 * What a gap between the panels of a row resolves to: who the dropped panel
 * would pair with, which half of the row it takes, and who has to make way.
 *
 * A seam is a caret, the way it is in a line of text: it marks the place the
 * panel is inserted, not a panel to attach itself to. That is what lets a row
 * of two be joined from either end *and* from the middle — dropping into the
 * gap after Water means sharing with Water, and the gap before it means
 * sharing on Water's other side, where before there was no way to say the one
 * without the other.
 *
 * `panels` is the row as it stands without the panel being dragged, so `at`
 * runs from 0 to its length.
 */
const resolveCaret = (panels: Habit[], at: number) => {
  // With the panel in it the row would hold three, and a row holds two. The one
  // at the far end from the caret makes way: it is the one the drop was aimed
  // furthest from. The caret's own end wins that, which keeps the pair that
  // reads first together when the caret is in the middle.
  const bumped =
    panels.length < PAIR
      ? null
      : panels[at === panels.length ? 0 : panels.length - 1];
  const partner = at === panels.length ? panels[panels.length - 1] : panels[0];

  return {
    partner,
    bumped,
    side: at === 0 ? ("left" as const) : ("right" as const),
  };
};

/**
 * Every zone on the board and what dropping on it would mean, under the keys
 * the template names them by.
 *
 * A key that is missing is a zone that is not offered: a row holding nothing
 * but the panel being dragged has no seam to join, because there would be
 * nobody left in it to sit beside.
 */
export const boardLandings = (
  rows: Habit[][],
  lifted: LiftedBoard,
  movingId: number | null,
  paired: boolean,
) => {
  const map = new Map<string, BoardLanding>();
  const { open, slot } = lifted;

  /** Dropping into the gap at `at` of the row that now sits at `row`. */
  const join = (row: number, at: number): BoardLanding => {
    const { partner, bumped, side } = resolveCaret(open[row], at);

    return {
      own: null,
      join: { row, at },
      side,
      partner: partner.id,
      bumped: bumped?.id ?? null,
    };
  };

  const ownRow = (at: number): BoardLanding => ({
    own: at,
    join: null,
    side: null,
    partner: null,
    bumped: null,
  });

  rows.forEach((row, index) => {
    map.set(`row-${index}`, ownRow(slot[index]));

    // The dragged panel is not something to come to rest beside: it is the
    // thing being moved, and it is not in `open` to be paired with.
    const kept =
      movingId === null ? row : row.filter((habit) => habit.id !== movingId);

    // Below the breakpoint a row holds one panel and nobody shares it, so
    // there is no seam to offer and no pairing to promise. The bands above and
    // below each row are the whole of the board's arranging there.
    if (!paired) return;

    // A row holding nothing but the panel being dragged has no seam at all:
    // there would be nobody left in it to sit beside. Its band still stands,
    // which is how the panel gets put back.
    if (kept.length === 0) return;

    // The gap down each panel's left-hand edge, and one more down the right
    // edge of the row. Together they are every place in it a panel can go.
    kept.forEach((habit, at) =>
      map.set(`share-${habit.id}`, join(slot[index], at)),
    );

    map.set(`end-${index}`, join(slot[index], kept.length));
  });

  map.set("row-last", ownRow(open.length));

  return map;
};

/**
 * The running order and the `wide` flags that make `packRows` rebuild exactly
 * these rows.
 *
 * A row of one has to carry the flag, or the next panel would be packed in
 * beside it and the two rows would merge into one. The last row is the
 * exception: a lone panel there is where the next new habit goes, so it keeps
 * whatever flag it had.
 */
export const flattenRows = (target: Habit[][], paired: boolean): Habit[] => {
  // Below the breakpoint a row holds one panel whatever the flags say. A phone
  // rearranges the board; it does not re-lay it, so the flags are left alone.
  if (!paired) return target.flat();

  return target.flatMap((row, index) => {
    if (row.length > 1) return row.map((habit) => ({ ...habit, wide: false }));

    const alone = index < target.length - 1;

    return [alone ? { ...row[0], wide: true } : row[0]];
  });
};

/** The board as it would stand if the drag ended on this landing. */
export const applyLanding = (
  lifted: LiftedBoard,
  landing: BoardLanding,
  moving: Habit,
  paired: boolean,
): Habit[] => {
  const target = lifted.open.map((row) => [...row]);

  if (landing.own !== null) {
    // Below the breakpoint the flag decides nothing, so it is left as it was:
    // the same drag on a phone is a reordering and nothing more.
    target.splice(landing.own, 0, [
      { ...moving, wide: paired ? true : moving.wide },
    ]);

    return flattenRows(target, paired);
  }

  const { row, at } = landing.join!;
  const panels = target[row];
  const { partner, bumped, side } = resolveCaret(panels, at);
  const joined = { ...moving, wide: false };

  target.splice(
    row,
    1,
    side === "left" ? [joined, partner] : [partner, joined],
  );

  if (bumped) {
    // Above or below, whichever side of the caret it was already on, so the
    // panel that makes way does not also jump across the board.
    target.splice(panels.indexOf(bumped) < at ? row : row + 1, 0, [bumped]);
  }

  return flattenRows(target, paired);
};

/** Whether an arrangement is the one already on screen. */
export const sameArrangement = (arranged: Habit[], habits: Habit[]) =>
  arranged.length === habits.length &&
  arranged.every(
    (habit, index) =>
      habit.id === habits[index].id && habit.wide === habits[index].wide,
  );

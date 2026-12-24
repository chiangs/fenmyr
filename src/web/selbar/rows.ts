// How the selection bar's sets divide into rows, and what tucks into ··· when even the most rows don't fit. Plain
// arithmetic on widths, so tests/barRows.ts runs it in Node; the page measures and applies it (fit.ts).

/** The most rows a bar may take, off a phone, where it stays one. The only place a number of rows is written: a bar
 *  with more controls takes more of them, and this is the limit so that a narrow board can't stack them over itself. */
export const MAX_ROWS = 3;

/** How wide a row may be before another is started, when the room is wider: the wider row of the fullest bar in
 *  tests/support/barSelections.ts broken into two, rounded up to the next 10 px, in the default look. It is a fixed
 *  number, not worked out from the bars, so a bar with more controls takes another row and its rows stay this wide.
 *  tests/barManyRows.ts measures it. */
export const MOST = 830;

/** A control on the bar that grows without the bar being drawn again (a size dropdown's trigger says the card's new size,
 *  with the dropdown open) leaves this much of the room free, so its row doesn't run past it. One tucked into ··· doesn't
 *  need it. The widths stay as they are, so what fits MOST doesn't depend on it. */
export const SLACK = 12;
const GROWS: ReadonlySet<string> = new Set(['size', 'textSize']);

/** The name's key. It has no rank, and hides when nothing is left to tuck and the bar still doesn't fit. */
const NAME = 'name';

// a row's height in px, as web/style.css draws it: a panel of its own, 6 px above and below its controls, each --sb-h tall, and
// 6 px between one row and the next
const ROW_H = 50;
const ROW_GAP = 6;

/** The height of a bar of this many rows. */
export const barHeight = (rows: number) => rows * ROW_H + (rows - 1) * ROW_GAP;

/** One group on the bar: what it is called in order.ts, when it tucks (the highest rank first, null never), and how
 *  wide it is with its controls, the gaps between them included. A group showing nothing is left out. */
export type Part = { key: string; rank: number | null; width: number };

type Input = {
  /** The sets in the order the bar shows them, each with its groups. A set with no group is allowed. */
  sets: readonly (readonly Part[])[];
  /** The gap between controls, and between rows. */
  gap: number;
  /** A row's padding, left and right together: each row is a panel of its own. */
  padding: number;
  /** How wide ··· is, which takes room once anything tucks into it. */
  more: number;
  /** How wide the bar may be: the board's free room on its row. */
  room: number;
  /** The most rows allowed: 1 on a phone, MAX_ROWS elsewhere. */
  maxRows: number;
  /** The fewest rows the bar takes, though fewer would fit: the rows its room was read for, which hangs on the height
   *  it stands at. 1 when left out, and never more than the most allowed or the sets there are to put in rows. */
  least?: number;
};

export type Rows = {
  /** Each row as the indexes of the sets in it. A row is a run of whole sets, and together they are every set. */
  rows: number[][];
  /** The keys of the groups that tuck into ···, in the order they went there. */
  tucked: string[];
  /** The name has no room. */
  hideName: boolean;
};

type State = { tucked: readonly string[]; hideName: boolean };

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// The widest row of the best way to break the sets into this many rows, and where each row but the first starts (as
// indexes into the widths). The best has the narrowest widest row, and on a tie the earliest breaks.
function best(widths: number[], rows: number, gap: number, padding: number, tail: number) {
  const n = widths.length;
  const rowOf = (from: number, to: number) => padding + sum(widths.slice(from, to)) + gap * (to - from - 1);
  const found: { starts: number[]; widest: number } = { starts: [], widest: Number.POSITIVE_INFINITY };
  const walk = (from: number, left: number, starts: number[], widest: number) => {
    if (left === 1) {
      const w = Math.max(widest, rowOf(from, n) + tail);
      if (w < found.widest) Object.assign(found, { starts, widest: w });
      return;
    }
    for (let to = from + 1; to <= n - (left - 1); to++)
      walk(to, left - 1, [...starts, to], Math.max(widest, rowOf(from, to)));
  };
  walk(0, rows, [], 0);
  return found;
}

function arrange(input: Input, state: State) {
  const { sets, gap, padding, more, maxRows } = input;
  const gone = (p: Part) => state.tucked.includes(p.key) || (state.hideName && p.key === NAME);
  const shown = sets.map(s => s.filter(p => !gone(p)));
  const room = input.room - (shown.some(s => s.some(p => GROWS.has(p.key))) ? SLACK : 0);
  const live = shown.flatMap((s, i) => (s.length ? [i] : []));
  const widths = live.map(i => {
    const set = shown[i] ?? [];
    return sum(set.map(p => p.width)) + gap * (set.length - 1);
  });
  // ··· is in the last set of the last row
  const tail = state.tucked.length ? gap + more : 0;
  const apart = (starts: number[]) => {
    const edges = [0, ...starts.map(s => live[s] ?? 0), sets.length];
    return edges.slice(0, -1).map((from, j) => Array.from({ length: (edges[j + 1] ?? 0) - from }, (_, k) => from + k));
  };
  const most = Math.max(1, Math.min(maxRows, live.length));
  const limit = Math.min(MOST, room);
  for (let rows = Math.min(Math.max(1, input.least ?? 1), most); rows <= most; rows++) {
    const b = best(widths, rows, gap, padding, tail);
    if (b.widest <= limit) return { fits: true, rows: apart(b.starts) };
  }
  const b = best(widths, most, gap, padding, tail);
  return { fits: b.widest <= room, rows: apart(b.starts) };
}

/** Divides the sets into the fewest rows whose widest fits the room or the most-width, whichever is less, from the least
 *  rows asked for up to the most rows allowed. Where even the most rows don't fit the room, groups tuck into ··· by
 *  rank, the highest first and the leftmost first among equals, starting again from the fewest rows after each, and the
 *  name hides when nothing is left to tuck. Then each that went, the last first, comes back if the bar still fits. */
export function rowsFor(input: Input): Rows {
  let state: State = { tucked: [], hideName: false };
  let now = arrange(input, state);
  if (!now.fits) {
    const order = input.sets
      .flatMap((set, at) => set.map((p, i) => ({ ...p, at: at * 1000 + i })))
      .filter(p => p.rank !== null)
      .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0) || a.at - b.at);
    for (const p of order) {
      if (now.fits) break;
      state = { tucked: [...state.tucked, p.key], hideName: false };
      now = arrange(input, state);
    }
    if (!now.fits && input.sets.some(set => set.some(p => p.key === NAME))) {
      state = { tucked: state.tucked, hideName: true };
      now = arrange(input, state);
    }
    for (const key of [...state.tucked].reverse()) {
      const trial = { tucked: state.tucked.filter(k => k !== key), hideName: state.hideName };
      const again = arrange(input, trial);
      if (!again.fits) continue;
      state = trial;
      now = again;
    }
  }
  return { rows: now.rows, tucked: [...state.tucked], hideName: state.hideName };
}

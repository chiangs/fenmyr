/** The wires with each card's outgoing wires (same `a`) in the order of where their other cards sit: top to bottom, then
 *  left to right. Cards whose tops are within 20 px of the row's first are one row, ordered left to right. Sources keep
 *  the order they first appear in, and wires whose far card has no place keep their own order, after the placed ones. */
export function inBranchOrder<W extends { a: string; b: string }>(
  wires: readonly W[],
  placeOf: (id: string) => { x: number; y: number } | undefined,
): W[] {
  const bySource = new Map<string, W[]>();
  for (const w of wires) {
    const group = bySource.get(w.a);
    if (group) group.push(w);
    else bySource.set(w.a, [w]);
  }
  return [...bySource.values()].flatMap(group => inRows(group, placeOf));
}

// a card's tops are rarely exactly level, so a row is what sits within this of its first card's top
const ROW = 20;

function inRows<W extends { b: string }>(group: W[], placeOf: (id: string) => { x: number; y: number } | undefined) {
  const placed: { w: W; x: number; y: number }[] = [],
    unplaced: W[] = [];
  for (const w of group) {
    const at = placeOf(w.b);
    if (at) placed.push({ w, x: at.x, y: at.y });
    else unplaced.push(w);
  }
  placed.sort((p, q) => p.y - q.y);
  const rows: (typeof placed)[] = [];
  for (const p of placed) {
    const row = rows.at(-1);
    if (row?.[0] && p.y - row[0].y <= ROW) row.push(p);
    else rows.push([p]);
  }
  return [...rows.flatMap(row => row.sort((p, q) => p.x - q.x)).map(p => p.w), ...unplaced];
}

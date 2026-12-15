// Every list on a board whose order means something carries order keys (orderKeys.ts), so two computers' changes to one
// list can be merged item by item: the board's cards, back to front; Unsorted; the cards inside a collection; a kanban's
// columns; and a checklist's items. A kanban column and a checklist item also get an id, since a merge has to know which
// one is which and today each is only its place.
//
// The arrays stay the order the app reads, so nothing that moves things changes. Each save brings the keys in step with
// them: an item that didn't move keeps its key, and one that moved, came in or has none gets a new one. An older build
// that moves things leaves its keys behind, and the next save here mends them, since the array is the order here.

import { mintId } from './mintId.ts';
import type { Card, CardOf } from './model.ts';
import { rekey } from './orderKeys.ts';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function inStep(items: { ord?: string }[]) {
  const keys = rekey(items.map(i => i.ord));
  items.forEach((item, i) => {
    const key = keys[i];
    if (key !== undefined && item.ord !== key) item.ord = key;
  });
}

// keys by id, for the ids in their order now
function keysOf(ids: readonly string[], had: Record<string, string> | undefined): Record<string, string> {
  const keys = rekey(ids.map(id => had?.[id]));
  return Object.fromEntries(ids.map((id, i) => [id, keys[i] ?? '']));
}

// ids for the columns, beside their names: one already there is kept unless an earlier column has it
function columnIds(names: readonly string[], had: readonly unknown[] | undefined): string[] {
  const seen = new Set<string>();
  return names.map((_, i) => {
    const id = had?.[i];
    const fresh = typeof id === 'string' && id && !seen.has(id) ? id : mintId();
    seen.add(fresh);
    return fresh;
  });
}

function collection(c: CardOf<'collection'>) {
  if (c.kids.length || c.kidOrd) {
    const kidOrd = keysOf(c.kids, c.kidOrd);
    if (!same(kidOrd, c.kidOrd)) c.kidOrd = kidOrd;
  }
  if (!c.colNames) return;
  const colIds = columnIds(c.colNames, c.colIds);
  if (!same(colIds, c.colIds)) c.colIds = colIds;
  const colOrd = keysOf(colIds, c.colOrd);
  if (!same(colOrd, c.colOrd)) c.colOrd = colOrd;
}

function checklist(c: CardOf<'checklist'>) {
  if (!c.items?.length) return;
  const seen = new Set<string>();
  for (const item of c.items) {
    if (!item.id || seen.has(item.id)) item.id = mintId();
    seen.add(item.id);
  }
  inStep(c.items);
}

/** Brings every ordered list on `board` in step with its keys, on the board itself, so the keys stay the same from one
 *  save to the next. */
export function keepOrder(board: { cards?: Card[]; tray?: Card[] }) {
  for (const list of [board.cards, board.tray]) {
    if (!list) continue;
    inStep(list);
    for (const c of list) {
      if (c.type === 'collection') collection(c);
      if (c.type === 'checklist') checklist(c);
    }
  }
}

// A board as facts, one per field, so two versions can be compared and combined field by field (#518). Each card, wire,
// checklist item, kanban column and card inside a collection is an item named by id, with a fact that it is there and
// one for each of its fields; the board's own fields are facts too. A field holding an object (a doc, a pinned end) is
// one fact, compared whole. Lists come back in the order of their keys (orderKeys.ts), ties by id, so nothing goes by
// position. A field this build doesn't know is a fact like any other, so it survives.
import { same } from './changes.ts';
import { isRecord } from './model.ts';
import { isKey } from './orderKeys.ts';

type Board = Record<string, unknown>;
/** Where a fact sits: ['board', key], ['card' | 'wire', id, key?], or inside a card,
 *  ['item' | 'column' | 'kid', card, id, key?]. A path that ends at an id says the item is there. */
export type Path = readonly string[];
export type Facts = Map<string, unknown>;
export type Edit = { path: Path; was: unknown; now: unknown };

// a path as one string, for a Map key: its parts joined by a character no id or field name holds
const SEP = '\u001f';
export const keyOf = (path: Path) => path.join(SEP);
export const pathOf = (key: string): Path => key.split(SEP);

// A card on the board and one in Unsorted are both cards, the second with `@in` set to 'tray', so moving one between
// the two is a change to one field and never a card dropped here and added there; wires likewise.
const LISTS = new Map([
  ['cards', { kind: 'card', in: 'board' }],
  ['tray', { kind: 'card', in: 'tray' }],
  ['wires', { kind: 'wire', in: 'board' }],
  ['trayWires', { kind: 'wire', in: 'tray' }],
]);
const IN = '@in';
// a collection's members and columns, and a checklist's items, are items of their own rather than fields
const NESTED = new Set(['items', 'kids', 'kidOrd', 'colOf', 'colNames', 'colLimit', 'colIds', 'colOrd']);
const THERE = true;

/** The item a path belongs to: the path up to its id, or the board field itself. */
export const unitOf = (path: Path): Path =>
  path[0] === 'board' ? path : path.slice(0, path[0] === 'item' || path[0] === 'column' || path[0] === 'kid' ? 3 : 2);
/** The card an item inside a card sits in. */
export const cardOf = (path: Path): string | null =>
  path[0] === 'item' || path[0] === 'column' || path[0] === 'kid' ? (path[1] ?? null) : null;

function putItem(facts: Facts, at: Path, item: Record<string, unknown>, skip: ReadonlySet<string>) {
  facts.set(keyOf(at), THERE);
  for (const [k, v] of Object.entries(item)) if (!skip.has(k) && v !== undefined) facts.set(keyOf([...at, k]), v);
}

const NO_SKIP = new Set<string>();
const ID = new Set(['id']);

function putCard(facts: Facts, card: Record<string, unknown>) {
  const id = String(card.id);
  putItem(facts, ['card', id], card, NESTED);
  // which of the nested lists the card has, so they come back as they were
  for (const k of NESTED) if (k in card) facts.set(keyOf(['card', id, k]), Array.isArray(card[k]) ? [] : {});
  if (Array.isArray(card.items))
    card.items.forEach((it, i) => {
      if (isRecord(it)) putItem(facts, ['item', id, typeof it.id === 'string' ? it.id : `#${i}`], it, ID);
    });
  const names = Array.isArray(card.colNames) ? card.colNames : [],
    ids = Array.isArray(card.colIds) ? card.colIds : [],
    limits = Array.isArray(card.colLimit) ? card.colLimit : [],
    colOrd = isRecord(card.colOrd) ? card.colOrd : {};
  const colId = (i: number) => (typeof ids[i] === 'string' ? ids[i] : `#${i}`);
  names.forEach((name, i) => {
    putItem(facts, ['column', id, colId(i)], { name, limit: limits[i], ord: colOrd[colId(i)] }, NO_SKIP);
  });
  if (Array.isArray(card.kids)) {
    const kidOrd = isRecord(card.kidOrd) ? card.kidOrd : {},
      colOf = isRecord(card.colOf) ? card.colOf : {};
    for (const kid of card.kids) {
      const k = String(kid),
        col = colOf[k];
      putItem(
        facts,
        ['kid', id, k],
        { ord: kidOrd[k], col: typeof col === 'number' ? colId(col) : undefined },
        NO_SKIP,
      );
    }
  }
}

/** The facts of a board. */
export function factsOf(board: Board): Facts {
  const facts: Facts = new Map();
  for (const [k, v] of Object.entries(board)) {
    if (v === undefined) continue;
    const list = LISTS.get(k);
    if (!list || !Array.isArray(v)) {
      facts.set(keyOf(['board', k]), v);
      continue;
    }
    facts.set(keyOf(['board', k]), []);
    for (const x of v) {
      if (!isRecord(x) || typeof x.id !== 'string') continue;
      if (list.kind === 'card') putCard(facts, x);
      else putItem(facts, ['wire', x.id], x, NO_SKIP);
      if (list.in === 'tray') facts.set(keyOf([list.kind, x.id, IN]), 'tray');
    }
  }
  return facts;
}

type Fields = Record<string, unknown>;
type Items = Map<string, Fields>;
// The facts sorted once into the board's fields, each list's items, and each card's items, members and columns.
function grouped(facts: Facts) {
  const board = new Map<string, unknown>(),
    lists = new Map<string, Items>(),
    inside = new Map<string, Items>();
  const item = (into: Map<string, Items>, head: string, id: string) => {
    const items = into.get(head) ?? new Map<string, Fields>();
    if (!into.has(head)) into.set(head, items);
    const fields = items.get(id) ?? {};
    if (!items.has(id)) items.set(id, fields);
    return fields;
  };
  for (const [key, v] of facts) {
    const [at = '', a = '', b, c] = pathOf(key);
    if (at === 'board') board.set(a, v);
    else if (at === 'item' || at === 'column' || at === 'kid') {
      const fields = item(inside, `${at} ${a}`, b ?? '');
      if (c !== undefined) fields[c] = v;
    } else {
      const fields = item(lists, at, a);
      if (b !== undefined) fields[b] = v;
    }
  }
  const of = (into: Map<string, Items>, head: string): [string, Fields][] => [...(into.get(head) ?? [])];
  return {
    board,
    list: (name: string) => of(lists, name),
    inside: (kind: string, card: string) => of(inside, `${kind} ${card}`),
  };
}

// in the order of their keys, ties by id, when every one has a key; otherwise as they came
function ordered(entries: [string, Fields][], field: string): [string, Fields][] {
  if (!entries.every(([, x]) => isKey(x[field]))) return entries;
  return [...entries].sort(([ia, a], [ib, b]) => {
    const ka = String(a[field]),
      kb = String(b[field]);
    return ka < kb ? -1 : ka > kb ? 1 : ia < ib ? -1 : ia > ib ? 1 : 0;
  });
}

const minted = (id: string) => !id.startsWith('#');
const keyed = (entries: [string, Fields][]) =>
  Object.fromEntries(entries.flatMap(([id, x]) => (x.ord === undefined ? [] : [[id, x.ord]])));

function cardFrom(g: ReturnType<typeof grouped>, id: string, fields: Fields) {
  const card: Fields = {};
  for (const [k, v] of Object.entries(fields)) if (!NESTED.has(k) && k !== IN) card[k] = v;
  if ('items' in fields)
    card.items = ordered(g.inside('item', id), 'ord').map(([itemId, it]) =>
      minted(itemId) ? { id: itemId, ...it } : it,
    );
  const cols = ordered(g.inside('column', id), 'ord'),
    kids = ordered(g.inside('kid', id), 'ord'),
    colIndex = new Map(cols.map(([c], i) => [c, i]));
  if ('colNames' in fields) card.colNames = cols.map(([, c]) => c.name);
  if ('colIds' in fields) card.colIds = cols.map(([c]) => c).filter(minted);
  if ('colOrd' in fields) card.colOrd = keyed(cols);
  if ('colLimit' in fields) {
    const limits = cols.map(([, c]) => (typeof c.limit === 'number' ? c.limit : undefined));
    while (limits.length && limits[limits.length - 1] === undefined) limits.pop();
    card.colLimit = limits.map(l => l ?? 0);
  }
  if ('kids' in fields) card.kids = kids.map(([k]) => k);
  if ('kidOrd' in fields) card.kidOrd = keyed(kids);
  if ('colOf' in fields)
    card.colOf = Object.fromEntries(
      kids.flatMap(([k, x]) => {
        const at = typeof x.col === 'string' ? colIndex.get(x.col) : undefined;
        return at === undefined ? [] : [[k, at]];
      }),
    );
  return card;
}

/** The board the facts describe. */
export function boardOf(facts: Facts): Board {
  const g = grouped(facts),
    board: Board = {};
  for (const [k, v] of g.board) {
    const list = LISTS.get(k);
    if (!list || !Array.isArray(v)) {
      board[k] = v;
      continue;
    }
    const here = g.list(list.kind).filter(([, f]) => (f[IN] ?? 'board') === list.in);
    board[k] =
      list.kind === 'card'
        ? ordered(here, 'ord').map(([id, f]) => cardFrom(g, id, f))
        : here.map(([, f]) => Object.fromEntries(Object.entries(f).filter(([key]) => key !== IN)));
  }
  // a card or wire moved into a list the board didn't have yet
  for (const [k, list] of LISTS)
    if (!(k in board) && g.list(list.kind).some(([, f]) => (f[IN] ?? 'board') === list.in))
      board[k] = g.list(list.kind).flatMap(([id, f]) => {
        if ((f[IN] ?? 'board') !== list.in) return [];
        return [
          list.kind === 'card' ? cardFrom(g, id, f) : Object.fromEntries(Object.entries(f).filter(([x]) => x !== IN)),
        ];
      });
  return board;
}

/** What changed from one version's facts to another's, one path at a time. */
export function editsBetween(was: Facts, now: Facts): Edit[] {
  const out: Edit[] = [];
  for (const [key, v] of now) if (!same(v, was.get(key))) out.push({ path: pathOf(key), was: was.get(key), now: v });
  for (const [key, v] of was) if (!now.has(key)) out.push({ path: pathOf(key), was: v, now: undefined });
  return out;
}

/** Whether a path says an item is there, rather than naming one of its fields. */
export const isItem = (path: Path) => path[0] !== 'board' && path.length === unitOf(path).length;

/** The facts with the edits made: a value set, or a fact taken away. The facts need not be the ones the edits were made
 *  from, as when an older undo step takes another computer's edits: an item taken away goes with all its fields and
 *  insides, and a field of an item that isn't there is left out, so no item is left half there. */
export function applyEdits(facts: Facts, edits: readonly Edit[]): Facts {
  const out: Facts = new Map(facts),
    gone = new Set<string>();
  for (const e of edits)
    if (isItem(e.path)) {
      if (e.now === undefined) gone.add(keyOf(e.path));
      else out.set(keyOf(e.path), e.now);
    }
  const inGone = (path: Path) => gone.has(keyOf(unitOf(path))) || gone.has(keyOf(['card', cardOf(path) ?? '']));
  if (gone.size) for (const key of [...out.keys()]) if (inGone(pathOf(key))) out.delete(key);
  const there = (path: Path) => {
    if (path[0] === 'board') return true;
    const card = cardOf(path);
    return out.has(keyOf(unitOf(path))) && (card === null || out.has(keyOf(['card', card])));
  };
  for (const e of edits) {
    if (isItem(e.path)) continue;
    if (e.now === undefined) out.delete(keyOf(e.path));
    else if (there(e.path)) out.set(keyOf(e.path), e.now);
  }
  return out;
}

// the cards and wires the edits touch, by id, and the board's own fields they set
function touched(edits: readonly Edit[]) {
  const cards = new Set<string>(),
    wires = new Set<string>(),
    fields = new Set<string>();
  for (const { path } of edits) {
    const [at = '', id = ''] = path;
    if (at === 'board') fields.add(id);
    else if (at === 'wire') wires.add(id);
    else cards.add(cardOf(path) ?? id);
  }
  return { cards, wires, fields };
}

const idIn = (ids: ReadonlySet<string>) => (x: unknown) => isRecord(x) && typeof x.id === 'string' && ids.has(x.id);
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const idOf = (x: unknown) => (isRecord(x) ? String(x.id) : '');

/** The board with the edits made, as boardOf(applyEdits(factsOf(board), edits)) gives it, but rebuilding only the cards
 *  and wires the edits touch: every other one is the same object, so it is quick on a big board. */
export function editBoard(board: Board, edits: readonly Edit[]): Board {
  if (!edits.length) return board;
  const { cards, wires, fields } = touched(edits),
    part: Board = {};
  for (const [k, list] of LISTS)
    if (k in board) part[k] = listOf(board[k]).filter(idIn(list.kind === 'card' ? cards : wires));
  for (const k of fields) if (!LISTS.has(k) && k in board) part[k] = board[k];
  const done = boardOf(applyEdits(factsOf(part), edits)),
    out: Board = { ...board };
  for (const k of fields)
    if (!LISTS.has(k)) {
      if (k in done) out[k] = done[k];
      else delete out[k];
    }
  for (const [k, list] of LISTS) {
    if (!(k in board) && !(k in done)) continue;
    if (fields.has(k) && !(k in done)) {
      delete out[k];
      continue;
    }
    // each touched one where it was, or gone; then the ones that came in
    const ids = list.kind === 'card' ? cards : wires,
      was = listOf(board[k]),
      fresh = new Map(listOf(done[k]).map(x => [idOf(x), x])),
      inPlace = was.flatMap(x => (!idIn(ids)(x) ? [x] : fresh.has(idOf(x)) ? [fresh.get(idOf(x))] : [])),
      all = [...inPlace, ...[...fresh.values()].filter(x => !was.some(y => idOf(y) === idOf(x)))];
    out[k] = list.kind === 'card' && all.every(x => isRecord(x) && isKey(x.ord)) ? all.sort(byKey) : all;
  }
  return out;
}

// by order key, ties by id, as boardOf orders them
const byKey = (a: unknown, b: unknown) => {
  const [ka, kb, ia, ib] = [isRecord(a) ? String(a.ord) : '', isRecord(b) ? String(b.ord) : '', idOf(a), idOf(b)];
  return ka < kb ? -1 : ka > kb ? 1 : ia < ib ? -1 : ia > ib ? 1 : 0;
};

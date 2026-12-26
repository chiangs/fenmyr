import type { Flow } from './flow.ts';

// What differs between two versions of a flow. Parts are matched by id, whatever place they sit in, and a part that is in
// both is compared key by key, deeply, so `fields` lists the keys whose values differ (`cards` too). An added or a removed
// part has no `fields`, and a flow's own keys (its name, its currency, its target, its actual and its volume) are one
// change with `part: 'flow'`, whose `fields` name the keys. Which place a part holds in its list is not compared: it does
// not say what a person changed, though the first step and the order of the moves from one step do decide what a case does.

type PartName = Exclude<keyof Flow, 'v' | 'name' | 'currency' | 'target' | 'actual' | 'volume' | 'office' | 'arriving'>;

export type Change =
  | { part: PartName; id: string; kind: 'added' | 'removed' | 'changed'; fields: string[] }
  | { part: 'flow'; id: ''; kind: 'changed'; fields: string[] };

type Item = { id: string; [key: string]: unknown };
type Keyed = { [key: string]: unknown };

// in the order the flow lists them, which is the order the changes come in
const PARTS: PartName[] = [
  'orgs',
  'people',
  'fields',
  'steps',
  'moves',
  'ends',
  'reminders',
  'messages',
  'rules',
  'cases',
];

const isKeyed = (x: unknown): x is Keyed => typeof x === 'object' && x !== null && !Array.isArray(x);

export function same(x: unknown, y: unknown): boolean {
  if (x === y) return true;
  if (Array.isArray(x)) return Array.isArray(y) && x.length === y.length && x.every((v, i) => same(v, y[i]));
  if (isKeyed(x) && isKeyed(y)) return keys(x, y).every(k => same(x[k], y[k]));
  return false;
}

// the keys of the newer one, then any only the older had
const keys = (old: Keyed, now: Keyed): string[] => [...new Set([...Object.keys(now), ...Object.keys(old)])];
const differing = (old: Keyed, now: Keyed): string[] => keys(old, now).filter(k => !same(old[k], now[k]));

const ownKeys = (f: Flow): Keyed => Object.fromEntries(Object.entries(f).filter(([k]) => !PARTS.some(p => p === k)));

function inPart(part: PartName, old: Item[], now: Item[]): Change[] {
  const had = new Map(old.map(x => [x.id, x]));
  const has = new Set(now.map(x => x.id));
  // A removed part comes after the one before it in the old list that is still there, or first when none is.
  const gone = new Map<string | undefined, Item[]>();
  let before: string | undefined;
  for (const x of old) {
    if (has.has(x.id)) before = x.id;
    else gone.set(before, [...(gone.get(before) ?? []), x]);
  }
  const removed = (after: string | undefined): Change[] =>
    (gone.get(after) ?? []).map(x => ({ part, id: x.id, kind: 'removed', fields: [] }));
  return [
    ...removed(undefined),
    ...now.flatMap((x): Change[] => {
      const was = had.get(x.id);
      const fields = was === undefined ? [] : differing(was, x);
      const own: Change[] =
        was === undefined
          ? [{ part, id: x.id, kind: 'added', fields }]
          : fields.length > 0
            ? [{ part, id: x.id, kind: 'changed', fields }]
            : [];
      return [...own, ...removed(x.id)];
    }),
  ];
}

export function diffFlows(a: Flow, b: Flow): Change[] {
  const own = differing(ownKeys(a), ownKeys(b));
  return [
    ...(own.length > 0 ? [{ part: 'flow', id: '', kind: 'changed', fields: own } satisfies Change] : []),
    ...PARTS.flatMap(part => inPart(part, a[part], b[part])),
  ];
}

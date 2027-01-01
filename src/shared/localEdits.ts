import { z } from 'zod/mini';
import { hasPart, mainKeyOf } from './cardTypes.ts';
import { withoutThoughts } from './localRewrite.ts';
import { isRecord } from './model.ts';
import type { MyraReply } from './myraReply.ts';
import type { Box } from './sketches.ts';

// What a local model may answer a question about the board with. It is a part of Myra's reply (myraReply.ts), field for
// field, so what applies hers applies this. Small models break JSON and make up ids, so unlike hers an answer is checked
// whole before any of it is used.

/** A note's colours, by name. `tests/localEdits.ts` holds them to the app's own. */
export const COLOURS = ['white', 'pink', 'butter', 'mint', 'lilac', 'sky', 'peach'] as const;
const place = { x: z.optional(z.number()), y: z.optional(z.number()) };
const collection = z.object({ name: z.string(), ...place });
const added = z.object({
  title: z.optional(z.string()),
  body: z.optional(z.string()),
  ...place,
  color: z.optional(z.enum(COLOURS)),
  in: z.optional(z.string()),
});
const edited = z.object({
  id: z.string(),
  title: z.optional(z.string()),
  body: z.optional(z.string()),
  text: z.optional(z.string()),
  name: z.optional(z.string()),
  in: z.optional(z.nullable(z.string())),
});
const moved = z.object({ id: z.string(), x: z.number(), y: z.number() });

/** `cannot` stands in place of any change: `needs-claude` for what a local model can't do, `unclear` for what it can't read. */
export const localReply = z.object({
  cannot: z.optional(z.enum(['needs-claude', 'unclear'])),
  collections: z.optional(z.array(collection)),
  add: z.optional(z.array(added)),
  edit: z.optional(z.array(edited)),
  move: z.optional(z.array(moved)),
  remove: z.optional(z.array(z.string())),
});
type Changes = Omit<z.infer<typeof localReply>, 'cannot'>;

/** The same as a JSON schema, for a server that holds a model's answer to one. It holds the shape and not the sense. */
export const LOCAL_SCHEMA = z.toJSONSchema(localReply);

const MAX_OPERATIONS = 40;
/** Myra asks before she removes more cards than this. */
const REMOVED_UNASKED = 3;
const FAR = 4_000;

type Failure = 'cut' | 'not-json' | 'empty' | 'mostly-invalid' | 'cannot-and-changes';
type Checked =
  /** skipped: the changes left out. asks: the cards it would remove, which are not in `reply`, when they are too many to
   *  remove unasked. */
  | { kind: 'ok'; reply: MyraReply; skipped: number; asks?: string[] }
  | { kind: 'cannot'; why: 'needs-claude' | 'unclear' }
  | { kind: 'failed'; why: Failure };

export function readAnswer(raw: string): Record<string, unknown> | undefined {
  const s = withoutThoughts(raw),
    from = s.indexOf('{');
  // a list of answers is not one
  if (s.slice(0, from).trimEnd().endsWith('[')) return undefined;
  try {
    const json: unknown = JSON.parse(s.slice(from, s.lastIndexOf('}') + 1));
    return isRecord(json) ? json : undefined;
  } catch {
    return undefined;
  }
}

const listed = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** A card as the model was shown it: a snapshot's card is one. `cut`: it saw only the start of the card's words. */
export type SeenCard = {
  id: string;
  type: string;
  name?: string | undefined;
  kids?: readonly string[] | undefined;
  cut?: boolean | undefined;
};
type SeenBoard = { cards: readonly SeenCard[]; box: Box };
type EditKey = Exclude<keyof z.infer<typeof edited>, 'id'>;

const key = (name: string) => name.trim().toLowerCase();
const isGroup = (c: SeenCard | undefined) => c?.type === 'collection';
const isPart = (key: string): key is EditKey => key !== 'id' && Object.hasOwn(edited.shape, key);

// Which parts of an edit the board would act on (`edit()` in src/web/myra/plan.ts), so one that changes nothing is not
// counted as done. Words cut short are never written back, since that would delete the rest of them.
const CAN: Record<Exclude<EditKey, 'in'>, (c: SeenCard) => boolean> = {
  title: c => hasPart(c.type, 'title') && c.type !== 'vaultNote',
  name: c => hasPart(c.type, 'name'),
  body: c => (c.type === 'note' || c.type === 'doc') && !c.cut,
  text: c => mainKeyOf(c.type) === 'text' && !c.cut,
};

// An entry with only the fields that are what they should be, so an odd colour costs the colour and not the note.
function tidied(entry: unknown, shape: Readonly<Record<string, z.ZodMiniType>>): unknown {
  if (!isRecord(entry)) return entry;
  return Object.fromEntries(
    Object.entries(entry).filter(([key, value]) => {
      const field = Object.hasOwn(shape, key) ? shape[key] : undefined;
      return field && z.safeParse(field, value).success;
    }),
  );
}

type Placed = { x?: number | undefined; y?: number | undefined };
const within = (n: number, from: number, size: number) => Math.min(Math.max(n, from - FAR), from + size + FAR);
// a board with no cards has no box to be near, so there the app finds the place
function near<T extends Placed>(o: T, box: Box): T {
  if (![box.x, box.y, box.w, box.h].every(Number.isFinite)) return { ...o, x: undefined, y: undefined };
  return {
    ...o,
    ...(o.x === undefined ? {} : { x: within(o.x, box.x, box.w) }),
    ...(o.y === undefined ? {} : { y: within(o.y, box.y, box.h) }),
  };
}

/** Reads a local model's answer against the board as the model was shown it. `box`: the space its cards take. `cut`: the
 *  answer stopped at its cap, and then none of it is used. A change that makes no sense, or that would change nothing, is
 *  left out and counted, and when most are such the whole answer failed. */
export function checkEdits(raw: string, board: SeenBoard, cut: boolean): Checked {
  if (cut) return { kind: 'failed', why: 'cut' };
  const json = readAnswer(raw);
  if (!json) return { kind: 'failed', why: 'not-json' };
  const { cards, box } = board,
    byId = new Map(cards.map(c => [c.id, c])),
    groups = cards.filter(isGroup),
    reply: Required<Changes> = { collections: [], add: [], edit: [], move: [], remove: [] };
  let given = 0,
    invalid = 0,
    over = 0;
  // each entry on its own, so an odd one costs only itself; what `keep` gives nothing for makes no sense on this board
  const take = <T>(list: unknown, keep: (entry: unknown) => T | undefined): T[] =>
    listed(list).flatMap(entry => {
      given++;
      const kept = keep(entry);
      if (kept === undefined) invalid++;
      else if (given - invalid > MAX_OPERATIONS) over++;
      else return [kept];
      return [];
    });
  const parsed = <T>(schema: z.ZodMiniType<T> & { shape: Readonly<Record<string, z.ZodMiniType>> }, entry: unknown) =>
    z.safeParse(schema, tidied(entry, schema.shape)).data;

  reply.collections = take(json.collections, entry => {
    const o = parsed(collection, entry);
    return o?.name.trim() ? near(o, box) : undefined;
  });
  // the groups an entry can name, as the board finds them: by id, then a new one by its name, then one on the board by the
  // name it has or is given here
  const named = (o: unknown) => (isRecord(o) && typeof o.name === 'string' ? key(o.name) : ''),
    byName = new Map<string, string>([
      ...groups.map((g): [string, string] => [key(g.name ?? ''), g.id]),
      ...listed(json.edit).flatMap((o): [string, string][] =>
        isRecord(o) && typeof o.id === 'string' && isGroup(byId.get(o.id)) ? [[named(o), o.id]] : [],
      ),
      ...reply.collections.map((g): [string, string] => [key(g.name), g.name]),
    ]);
  const groupOf = (to: string) => (isGroup(byId.get(to)) ? to : key(to) ? byName.get(key(to)) : undefined);
  reply.add = take(json.add, entry => {
    const o = parsed(added, entry);
    if (!o?.title?.trim() && !o?.body?.trim()) return undefined;
    const { in: to, ...rest } = near(o, box);
    const group = to === undefined ? undefined : groupOf(to);
    return group === undefined ? rest : { ...rest, in: group };
  });
  reply.edit = take(json.edit, entry => {
    const o = parsed(edited, entry),
      c = o && byId.get(o.id);
    if (!o || !c) return undefined;
    const parts = Object.keys(o).filter(isPart),
      // a model that fills in every field sends the ones it leaves alone as "", which must not empty the card
      meant = parts.filter(key => o[key] !== '' || parts.length === 1),
      from = groups.find(g => g.kids?.includes(c.id))?.id ?? null,
      to = o.in == null ? null : groupOf(o.in),
      // a group in a group in itself would never settle, so a group goes in none
      does = meant.filter(key => (key === 'in' ? !isGroup(c) && to !== undefined && to !== from : CAN[key](c)));
    return does.length
      ? { id: o.id, ...Object.fromEntries(does.map(key => [key, key === 'in' ? to : o[key]])) }
      : undefined;
  });
  const gone = new Set<string>();
  reply.remove = take(json.remove, id => {
    if (typeof id !== 'string' || !byId.has(id) || gone.has(id)) return undefined;
    gone.add(id);
    return id;
  });
  // a group lays out its own cards, so one in a group goes nowhere by itself, unless it leaves or the group goes
  const removed = new Set(reply.remove.length > REMOVED_UNASKED ? [] : reply.remove),
    held = new Set(groups.flatMap(g => (removed.has(g.id) ? [] : (g.kids ?? []))));
  for (const o of reply.edit) if (o.in === null) held.delete(o.id);
  for (const o of reply.edit) if (typeof o.in === 'string') held.add(o.id);
  reply.move = take(json.move, entry => {
    const o = parsed(moved, entry);
    return o && byId.has(o.id) && !held.has(o.id) ? near(o, box) : undefined;
  });

  const cannot = z.safeParse(localReply.shape.cannot, json.cannot).data;
  if (cannot) return given ? { kind: 'failed', why: 'cannot-and-changes' } : { kind: 'cannot', why: cannot };
  if (!given) return { kind: 'failed', why: 'empty' };
  if (invalid * 2 > given) return { kind: 'failed', why: 'mostly-invalid' };
  const asks = reply.remove.length > REMOVED_UNASKED ? reply.remove.splice(0) : undefined,
    used = Object.fromEntries(Object.entries(reply).filter(([, list]) => list.length));
  return { kind: 'ok', reply: used, skipped: invalid + over, ...(asks ? { asks } : {}) };
}

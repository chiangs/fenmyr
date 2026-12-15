// The merge (#518): two computers' versions of a board, and the version both last had, combined field by field from
// what each side changed (boardEdits.ts). A change on one side is taken. Two different changes to one field, or an item
// dropped on one side and changed on the other, is a clash: the board keeps this computer's side, and the clash carries
// the edits that would make it the other computer's, for the person to choose. Pure, so Node tests it, and it is the only
// merge: whatever carries boards between computers uses it.

import type { ProjectFile } from './boardCopy.ts';
import { boardCopy } from './boardCopy.ts';
import {
  applyEdits,
  boardOf,
  cardOf,
  type Edit,
  editsBetween,
  type Facts,
  factsOf,
  keyOf,
  type Path,
  pathOf,
  unitOf,
} from './boardEdits.ts';
import { same } from './changes.ts';

type Board = Record<string, unknown>;
export type Clash = {
  // field: both changed it; droppedThere: the other computer took away an item this one changed; droppedHere: the
  // reverse; unrelated: the board is on both with no version in common; removedThere: the other computer has no copy now
  kind: 'field' | 'droppedThere' | 'droppedHere' | 'unrelated' | 'removedThere';
  at: Path;
  // what makes it the other computer's version; nothing for removedThere, which the library decides
  take: Edit[];
};
type Merged = { board: Board | null; taken: Edit[]; clashes: Clash[] };

const hasItem = (path: Path) => path[0] !== 'board' && path.length === unitOf(path).length;

/** Combines the three sides' facts. `full` is this computer's whole board, which `ours` is the shared part of: what is
 *  taken is made to it, so what the copies leave out (this computer's part, a vault note's words) stays. */
function mergeFacts(base: Facts, ours: Facts, theirs: Facts, full: Facts = ours) {
  const taken: Edit[] = [],
    clashes: Clash[] = [];
  // Only what differs somewhere matters: a fact the same on every side, as nearly all are, is left as it is. A fact only
  // this computer's whole board has (this computer's part, what a copy leaves out) goes with its card if the card goes.
  const differs = new Set<string>();
  for (const [k, v] of ours) if (!same(v, base.get(k)) || !same(v, theirs.get(k))) differs.add(k);
  for (const side of [base, theirs, full]) for (const k of side.keys()) if (!ours.has(k)) differs.add(k);
  // those facts by the item they belong to; a card's items, columns and members, and the wires on it, also count as the
  // card's when it is dropped
  const units = new Map<string, Set<string>>(),
    inCard = new Map<string, Set<string>>();
  for (const key of differs) {
    const path = pathOf(key),
      unit = keyOf(unitOf(path));
    units.set(unit, (units.get(unit) ?? new Set()).add(key));
    const card = cardOf(path);
    if (card !== null) inCard.set(card, (inCard.get(card) ?? new Set()).add(key));
  }
  for (const [unit, keys] of units) {
    const p = pathOf(unit);
    if (p[0] !== 'wire') continue;
    for (const facts of [base, ours, theirs])
      for (const end of ['a', 'b']) {
        const card = facts.get(keyOf([...p, end]));
        if (typeof card === 'string') inCard.set(card, new Set([...(inCard.get(card) ?? []), ...keys]));
      }
  }
  const changed = (side: Facts, keys: Iterable<string>) => [...keys].some(k => !same(side.get(k), base.get(k)));
  const settled = new Set<string>();
  const edits = (from: Facts, to: Facts, keys: Iterable<string>): Edit[] =>
    [...keys].flatMap(k =>
      same(from.get(k), to.get(k)) ? [] : [{ path: pathOf(k), was: from.get(k), now: to.get(k) }],
    );

  // Items first, the board's cards and wires before what sits inside a card, so a card's fate decides its insides.
  const order = [...units.keys()].sort((a, b) => depth(a) - depth(b));
  for (const unit of order) {
    const path = pathOf(unit);
    if (!hasItem(path) || settled.has(unit)) continue;
    const inside = path[0] === 'card' ? (inCard.get(path[1] ?? '') ?? new Set<string>()) : new Set<string>();
    const keys = new Set([...(units.get(unit) ?? []), ...inside]),
      [b, o, t] = [base.has(unit), ours.has(unit), theirs.has(unit)];
    const settle = () => {
      for (const k of keys) settled.add(keyOf(unitOf(pathOf(k))));
    };
    if (b && o && !t) {
      if (changed(ours, keys)) clashes.push({ kind: 'droppedThere', at: path, take: edits(full, theirs, keys) });
      else taken.push(...edits(full, theirs, keys));
      settle();
    } else if (b && !o && t) {
      if (changed(theirs, keys)) clashes.push({ kind: 'droppedHere', at: path, take: edits(full, theirs, keys) });
      settle();
    } else if (!b && !o && t) {
      taken.push(...edits(full, theirs, units.get(unit) ?? []));
      settled.add(unit);
    } else if (b && !o && !t) settle();
  }

  // then field by field, for whatever is on both sides
  for (const [unit, keys] of units) {
    if (settled.has(unit)) continue;
    for (const k of keys) {
      const [b, o, t] = [base.get(k), ours.get(k), theirs.get(k)];
      if (same(t, b) || same(o, t)) continue;
      if (same(o, b)) taken.push({ path: pathOf(k), was: full.get(k), now: t });
      else clashes.push({ kind: 'field', at: pathOf(k), take: [{ path: pathOf(k), was: o, now: t }] });
    }
  }
  const merged = applyEdits(full, taken);
  const loose = looseEnds(merged, ours, theirs);
  return {
    facts: applyEdits(merged, loose.edits),
    taken: [...taken, ...loose.edits],
    clashes: [...clashes, ...loose.clashes],
  };
}

const depth = (unit: string) => {
  const p = pathOf(unit);
  return p[0] === 'board' ? 9 : p.length;
};

// After a merge: a wire whose card is gone goes, a member whose card is gone leaves its collection, and a frame that is
// gone is forgotten. A card moved into one collection here and another there stays where this computer put it, and that
// is a clash.
function looseEnds(facts: Facts, ours: Facts, theirs: Facts): { edits: Edit[]; clashes: Clash[] } {
  const cards = new Set<string>(),
    byUnit = new Map<string, Path[]>(),
    out: Edit[] = [],
    clashes: Clash[] = [];
  for (const key of facts.keys()) {
    const p = pathOf(key),
      unit = keyOf(unitOf(p));
    if (p[0] === 'card' && p.length === 2) cards.add(p[1] ?? '');
    if (p[0] === 'wire' || p[0] === 'kid') byUnit.set(unit, [...(byUnit.get(unit) ?? []), p]);
  }
  const factsUnder = (from: Facts, unit: Path): Edit[] =>
    (byUnit.get(keyOf(unit)) ?? []).map(p => ({ path: p, was: from.get(keyOf(p)), now: undefined }));
  const memberOf = new Map<string, string[]>();
  for (const [unit, paths] of byUnit) {
    const p = pathOf(unit);
    if (p[0] === 'wire') {
      const ends = paths.filter(x => x[2] === 'a' || x[2] === 'b').map(x => facts.get(keyOf(x)));
      if (ends.some(end => !cards.has(String(end)))) out.push(...factsUnder(facts, p));
    } else {
      const [coll = '', card = ''] = p.slice(1);
      if (!cards.has(card) || !cards.has(coll)) out.push(...factsUnder(facts, p));
      else memberOf.set(card, [...(memberOf.get(card) ?? []), coll]);
    }
  }
  for (const [key, v] of facts) {
    const p = pathOf(key);
    if (p[0] === 'card' && p[2] === 'onFrame' && !cards.has(String(v))) out.push({ path: p, was: v, now: undefined });
  }
  for (const [card, colls] of memberOf) {
    if (colls.length < 2) continue;
    const mine = colls.filter(c => ours.has(keyOf(['kid', c, card]))),
      other = colls.filter(c => !mine.includes(c));
    for (const coll of other) out.push(...factsUnder(facts, ['kid', coll, card]));
    const take = [
      ...mine.flatMap(c => factsUnder(facts, ['kid', c, card])),
      ...other.flatMap(c =>
        factsUnder(facts, ['kid', c, card]).map(e => ({
          ...e,
          was: undefined,
          now: theirs.get(keyOf(e.path)) ?? e.was,
        })),
      ),
    ];
    clashes.push({ kind: 'field', at: ['card', card, 'in'], take });
  }
  return { edits: out, clashes };
}

const copyFacts = (b: Board | null) => (b ? factsOf(boardCopy(b)) : new Map<string, unknown>());

/** Merges a board: `base` and `theirs` as the repo holds them, `ours` as this computer has it. A side that is null has no
 *  board: never had it, or took it away. */
export function mergeBoards(base: Board | null, ours: Board | null, theirs: Board | null): Merged {
  const none: Merged = { board: ours, taken: [], clashes: [] };
  if (!theirs) return ours && base ? { ...none, clashes: [{ kind: 'removedThere', at: [], take: [] }] } : none;
  const [b, o, t] = [copyFacts(base), copyFacts(ours), copyFacts(theirs)];
  if (!ours) {
    if (!base)
      return {
        board: boardOf(t),
        taken: [...t].map(([k, v]) => ({ path: pathOf(k), was: undefined, now: v })),
        clashes: [],
      };
    // taken away here: the other computer's changes since are offered back
    const since = [...t.keys()].filter(k => !same(t.get(k), b.get(k)));
    return since.length
      ? { board: null, taken: [], clashes: [{ kind: 'droppedHere', at: [], take: editsBetween(new Map(), t) }] }
      : { board: null, taken: [], clashes: [] };
  }
  const full = factsOf(ours);
  if (!base) {
    return editsBetween(o, t).length
      ? { ...none, clashes: [{ kind: 'unrelated', at: [], take: toTheirs(full, o, t) }] }
      : none;
  }
  const m = mergeFacts(b, o, t, full);
  return { board: boardOf(m.facts), taken: m.taken, clashes: m.clashes };
}

// What makes this computer's whole board the other computer's, leaving this computer's own part, and what the copy left
// out of a card that is still there, as they are.
const toTheirs = (full: Facts, ours: Facts, theirs: Facts) =>
  editsBetween(full, theirs).filter(e => {
    const unit = unitOf(e.path);
    return ours.has(keyOf(e.path)) || theirs.has(keyOf(e.path)) || (unit[0] !== 'board' && !theirs.has(keyOf(unit)));
  });

// one value of three: whichever side changed it, and this computer's when both did
function pick<T>(base: T, ours: T, theirs: T): { value: T; clash: boolean } {
  if (same(theirs, base) || same(ours, theirs)) return { value: ours, clash: false };
  if (same(ours, base)) return { value: theirs, clash: false };
  return { value: ours, clash: true };
}

// A list of ids in a folder, three ways: what either side took out goes, what either added comes in after the item it
// follows there, and when both moved things this computer's order stands.
function mergeList(base: readonly string[], ours: readonly string[], theirs: readonly string[]): string[] {
  if (same(ours, base)) return [...theirs];
  if (same(theirs, base)) return [...ours];
  const out = ours.filter(id => theirs.includes(id) || !base.includes(id));
  theirs.forEach((id, i) => {
    if (out.includes(id) || base.includes(id)) return;
    const after = theirs.slice(0, i).findLast(x => out.includes(x));
    out.splice(after === undefined ? 0 : out.indexOf(after) + 1, 0, id);
  });
  return out;
}

const byId = (folders: readonly Record<string, unknown>[]) => new Map(folders.map(f => [String(f.id), f]));

/** Merges two computers' project files. A folder's fields merge as a card's do, and where both changed one this
 *  computer's stands, named in `clashes` by folder id; a board that left on either side is in `gone`. */
export function mergeProject(base: ProjectFile | null, ours: ProjectFile, theirs: ProjectFile) {
  const was = base ?? { v: 1, folders: [], order: {}, gone: {} },
    [b, o, t] = [byId(was.folders), byId(ours.folders), byId(theirs.folders)],
    clashes: string[] = [],
    folders: Record<string, unknown>[] = [];
  for (const id of new Set([...o.keys(), ...t.keys()])) {
    const [fb, fo, ft] = [b.get(id), o.get(id), t.get(id)];
    if (!fo || !ft) {
      // gone on one side: it stays gone unless the other side changed it since
      const kept = fo ?? ft;
      if (kept && (!fb || !same(kept, fb))) folders.push(kept);
      continue;
    }
    const f: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(fo), ...Object.keys(ft)])) {
      const { value, clash } = pick(fb?.[key], fo[key], ft[key]);
      if (clash) clashes.push(id);
      if (value !== undefined) f[key] = value;
    }
    folders.push(f);
  }
  const order: Record<string, string[]> = {};
  for (const id of new Set([...Object.keys(ours.order), ...Object.keys(theirs.order)])) {
    const list = mergeList(was.order[id] ?? [], ours.order[id] ?? [], theirs.order[id] ?? []);
    if (list.length) order[id] = list;
  }
  const gone = { ...ours.gone };
  for (const [id, why] of Object.entries(theirs.gone)) if (was.gone[id] !== why) gone[id] = why;
  return { file: { v: 1 as const, folders, order, gone }, clashes: [...new Set(clashes)] };
}

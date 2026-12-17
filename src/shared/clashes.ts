// The clashes a board keeps from reading in another computer's version (#518): where both computers changed the same
// thing, this computer's stands and the other's waits here until the person looks. They are this computer's own, kept on
// the board but never in its copy in the repo (thisComputer.ts), and a build that doesn't know them keeps them as they are.

import type { Edit } from './boardEdits.ts';
import type { Clash } from './boardMerge.ts';

/** A clash as a board keeps it: what it is, where, the edits that would make it the other computer's, and when that
 *  version came in (the time of its commit). */
export type KeptClash = Clash & { when: number };

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const KINDS = ['field', 'droppedThere', 'droppedHere', 'unrelated', 'removedThere'] as const;
const kindOf = (x: unknown) => KINDS.find(k => k === x);
const isPath = (x: unknown): x is string[] => Array.isArray(x) && x.every(p => typeof p === 'string');
const readEdit = (x: unknown): Edit[] =>
  isRecord(x) && isPath(x.path) ? [{ path: x.path, was: x.was, now: x.now }] : [];

/** The clashes in a board as read from disk, or undefined when it keeps none. */
export function readClashes(x: unknown): KeptClash[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const out = x.filter(isRecord).flatMap(c => {
    const kind = kindOf(c.kind);
    if (!kind || !isPath(c.at)) return [];
    const take = Array.isArray(c.take) ? c.take.flatMap(readEdit) : [];
    return [{ kind, at: c.at, take, when: typeof c.when === 'number' ? c.when : 0 }];
  });
  return out.length ? out : undefined;
}

const key = (c: Clash) => JSON.stringify([c.kind === 'removedThere', c.at]);

/** The clashes a board keeps after a read: the new ones, and the old ones of places the new ones don't name. */
export function keepClashes(
  kept: readonly KeptClash[] | undefined,
  fresh: readonly Clash[],
  when: number,
): KeptClash[] {
  const now = new Map((kept ?? []).map(c => [key(c), c]));
  for (const c of fresh) now.set(key(c), { ...c, when });
  return [...now.values()];
}

/** The clashes a board keeps with `more` added where it keeps none for that place yet; each keeps its own time. */
export function withClashes(kept: readonly KeptClash[] | undefined, more: readonly KeptClash[]): KeptClash[] {
  const now = new Map((kept ?? []).map(c => [key(c), c]));
  for (const c of more) if (!now.has(key(c))) now.set(key(c), c);
  return [...now.values()];
}

/** Whether a board keeps a clash for each place `some` names. */
export const keepsAll = (kept: readonly KeptClash[] | undefined, some: readonly KeptClash[]) => {
  const have = new Set((kept ?? []).map(key));
  return some.every(c => have.has(key(c)));
};

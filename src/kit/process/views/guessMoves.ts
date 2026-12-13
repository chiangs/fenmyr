import type { Assumption } from '../engine/assumptions.ts';
import type { Tryable } from '../engine/guesses.ts';
import type { Over } from '../engine/overRuns.ts';
import { type Queue, queueOf, sameQueue } from './headQueue.ts';
import type { Done } from './simDone.ts';

// What a guess does to the result: the runs of the flow with it lower and with it higher, on the same luck as the runs of the
// flow as it is, set against those. A guess could change the result when either way moves the queue the headline is about, or
// the typical time (what half are done within, for the end the tab shows first) by more than a fifth. They are put in order of
// how far they move it: one that moves the queue first, then by how much the typical time moves. Pure.

/** How much the typical time has to move, as a share of what it was, for a guess to matter. */
export const MATTERS = 0.2;

/** What is looked at in the runs of one flow: the queue the headline is about and the typical time, in hours. */
export type Look = { queue: Queue; typical?: number };

/** The typical time of the cases that reach `end`, or of every case that finished when it is none. Not of another end when
 *  that is not among those reached, which the flow tried may not reach. */
const typicalAt = (over: Over, end: string | null): number | undefined =>
  (end === null ? over.finished : over.ends.find(e => e.end === end)?.times)?.typical?.middle;

export const lookOf = ({ flow, over }: Done, end: string | null): Look => {
  const typical = typicalAt(over, end);
  return { queue: queueOf(flow, over), ...(typical === undefined ? {} : { typical }) };
};

export type Dir = 'lower' | 'higher';

/** One way a guess was tried, what it was set to, what the runs showed, whether the queue the headline is about moved and how
 *  much the typical time moved as a share of what it was (0 when either is not known). */
export type Tried = { dir: Dir; value: number; look: Look; queueMoved: boolean; shift: number };

export type Effect = { key: string; guess: Assumption; tried: Tried[]; matters: boolean };

/** The guesses of a flow as they were tried, in the order of how far they move the result. `end` is the end the typical time
 *  is for, and `base` is what the flow as it is gave on the same runs. */
export type Guessed = { end: string | null; base: Look; effects: Effect[] };

/** What a way of trying a guess did, against `base`. */
export function triedOf(dir: Dir, value: number, look: Look, base: Look): Tried {
  const shift = base.typical && look.typical !== undefined ? (look.typical - base.typical) / base.typical : 0;
  return { dir, value, look, queueMoved: !sameQueue(base.queue, look.queue), shift };
}

const matters = (t: Tried): boolean => t.queueMoved || Math.abs(t.shift) > MATTERS;

// the way that moves the result most: a queue that moved comes before any move of the time
const further = (a: Tried, b: Tried): number =>
  Number(b.queueMoved) - Number(a.queueMoved) || Math.abs(b.shift) - Math.abs(a.shift);

/** The way of trying `effect` that moves the result most, none when it was not tried. */
export const mostMoved = (effect: Effect): Tried | undefined => effect.tried.toSorted(further)[0];

/** What was tried of a guess, `looks` being what the runs of each way showed. */
export function effectOf(t: Tryable, base: Look, looks: Partial<Record<Dir, Look>>): Effect {
  const tried = (['lower', 'higher'] as const).flatMap(dir => {
    const side = t[dir];
    const look = looks[dir];
    return side && look ? [triedOf(dir, side.value, look, base)] : [];
  });
  return { key: t.key, guess: t.guess, tried, matters: tried.some(matters) };
}

/** The effects in the order of how far each moves the result, those not tried last, and each group in the order the guesses
 *  were in. */
export function ranked(effects: readonly Effect[]): Effect[] {
  const at = new Map(effects.map((e, i) => [e, i]));
  return effects.toSorted((a, b) => {
    const [x, y] = [mostMoved(a), mostMoved(b)];
    if (x && y) return further(x, y) || (at.get(a) ?? 0) - (at.get(b) ?? 0);
    return Number(x === undefined) - Number(y === undefined) || (at.get(a) ?? 0) - (at.get(b) ?? 0);
  });
}

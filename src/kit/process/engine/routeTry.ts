import type { Flow, Move } from './flow.ts';
import { percent } from './numberWords.ts';
import { reaches } from './reach.ts';
import { sharesAt } from './shares.ts';
import { sameChoice, withShares } from './shareTry.ts';
import { byTry } from './volume.ts';
import { stepName, targetName } from './words.ts';

// The `route` try (tries.ts): some of the cases that take one way out of a step go another way instead, straight to a later
// step or to an end, with a choice of their own ("Low risk"). They are taken out of the cases that took the old choice and no
// others, so every other case does what it did: the new choice sits right after the old one in the step's order, which is the
// order a simulation draws a case's choice by (madeCases.ts), so it takes the end of the old choice's part of the draw and
// the old choice keeps the rest. A step with one way on and no choice gets a choice for that way, named after where it
// goes, and the flow's own cases are given it, so they go the way they went. They keep every choice they had, so Cases and
// Time show no difference until a case picks the new way, which only a simulation's made cases do. A try is a proposal, so
// the numbers it sets read as the person's own (`source: 'control'`, no cards). Pure, and never changes the flow it is given.

export type RouteTry = { kind: 'route'; step: string; choice?: string; to: string; words: string; of: number };

const round = (v: number): number => Math.round(v * 1e6) / 1e6;
const isTarget = (flow: Flow, id: string): boolean =>
  flow.steps.some(s => s.id === id) || flow.ends.some(e => e.id === id);
const named = (flow: Flow, ids: string[]): string => ids.map(id => targetName(flow, id)).join(' and ');

type Opening = { taken: Move[]; share: number };

/** The moves a route out of `choice` (or out of the one way on, with none) takes cases from, and how often they are taken,
 *  or why it can't start there or go to `to`. */
function opening(flow: Flow, step: string, choice: string | undefined, to: string): Opening | string {
  if (!flow.steps.some(s => s.id === step)) return `names no step ${step}`;
  if (!isTarget(flow, to)) return `names no step or end ${to}`;
  const ways = flow.moves.filter(m => m.from === step);
  const taken = choice === undefined ? ways : ways.filter(m => m.choice === choice);
  const name = stepName(flow, step);
  let share = 1;
  if (choice !== undefined) {
    share = sharesAt(flow, step).find(s => s.choice === choice)?.share ?? -1;
    if (share < 0) return `has no choice “${choice}” at ${name}`;
    if (share === 0) return `is taken by no case, so there is none to send another way`;
  } else if (ways.length === 0) return `has no way on from ${name}`;
  else if (ways.length > 1 || ways[0]?.choice !== undefined)
    return `has more than one way on from ${name}: say which choice it is`;
  else if (ways[0]?.if !== undefined) return 'decides where the case goes next';
  const goes = taken.flatMap(m => m.to);
  if (goes.includes(to)) return `already goes to ${targetName(flow, to)}`;
  if (flow.steps.some(s => s.id === to) && (to === step || !reaches(flow, step, to) || reaches(flow, to, step)))
    return `does not come after ${name}`;
  return snag(flow, step, to, goes) ?? { taken, share };
}

// What a case that takes the new way no longer does: the steps the old way leads to and on, but not the target or what it leads
// to, as a case there does them whatever it chose
function skippedBy(flow: Flow, goes: string[], to: string): Set<string> {
  const out = new Set<string>();
  for (const s of flow.steps) {
    if (s.id === to || reaches(flow, to, s.id)) continue;
    if (goes.includes(s.id) || goes.some(g => reaches(flow, g, s.id))) out.add(s.id);
  }
  return out;
}

// A step that holds for others (`join`) starts once nothing else can reach it, so a case never gets stuck at one, but a case that
// goes past such a step while another branch still leads to it does the step all the same, whatever the route says: refused with
// why. A join the target leads to is reached by the case anyway, and one that is the target is where the case goes.
function snag(flow: Flow, step: string, to: string, goes: string[]): string | undefined {
  const skipped = skippedBy(flow, goes, to);
  for (const join of flow.steps.filter(s => s.join && skipped.has(s.id))) {
    const still = flow.moves.find(m => m.to.includes(join.id) && !skipped.has(m.from) && m.from !== step);
    if (still) return `would go past ${join.name}, which ${stepName(flow, still.from)} still leads to`;
  }
  return undefined;
}

/** Whether a route from the step, out of the choice (or the one way on, with none), can go to `to`. */
export const canRoute = (flow: Flow, step: string, choice: string | undefined, to: string): boolean =>
  typeof opening(flow, step, choice, to) !== 'string';

const slug = (words: string): string =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The flow in which `of` of the cases that take the old way go to the target as the choice `words`, or why it can't be done. */
export function routeFlow(flow: Flow, t: RouteTry): Flow | string {
  const open = opening(flow, t.step, t.choice, t.to);
  if (typeof open === 'string') return open;
  const words = t.words.trim();
  if (words === '') return 'needs words of its own, such as “Low risk”';
  if (!Number.isFinite(t.of) || t.of <= 0 || t.of > 1) return 'needs a share above 0% and up to 100%';
  const { taken, share } = open;
  const [first] = taken;
  const was =
    t.choice ??
    named(
      flow,
      taken.flatMap(m => m.to),
    );
  if (
    first === undefined ||
    flow.moves.some(m => m.from === t.step && m.choice !== undefined && sameChoice(m.choice, words)) ||
    sameChoice(was, words)
  )
    return `already has a choice “${words}”`;
  const going = round(share * t.of);
  let id = `${t.step}-${slug(words) || 'route'}`;
  for (let n = 2; flow.moves.some(m => m.id === id); n++) id = `${t.step}-${slug(words) || 'route'}-${n}`;
  const route: Move = {
    id,
    from: t.step,
    to: [t.to],
    choice: words,
    label: `${words}, ${percent(going)}`,
    share: { of: going, ...byTry() },
    cards: [],
  };
  const moves = flow.moves.flatMap(m =>
    m === first ? [t.choice === undefined ? { ...m, choice: was } : m, route] : [m],
  );
  if (t.choice !== undefined)
    return withShares({ ...flow, moves }, t.step, new Map([[t.choice, round(share - going)]]));
  // the way on needs a choice now, and a case that has none there would stop, so the flow's own cases make it
  const cases = flow.cases.map(k =>
    k.choices[t.step] === undefined ? { ...k, choices: { ...k.choices, [t.step]: [was] } } : k,
  );
  return { ...flow, moves, cases };
}

/** The moves the route takes cases from, as the flow has them: where the try's cards are. */
export const routeTaken = (flow: Flow, t: RouteTry): Move[] => {
  const open = opening(flow, t.step, t.choice, t.to);
  return typeof open === 'string' ? [] : open.taken;
};

const FRACTIONS: [number, string][] = [
  [1, 'All'],
  [0.5, 'Half'],
  [1 / 3, 'A third'],
  [2 / 3, 'Two thirds'],
  [0.25, 'A quarter'],
  [0.75, 'Three quarters'],
  [0.2, 'A fifth'],
  [0.1, 'A tenth'],
];
/** A share as a part of the whole where a person would say it so ("a third"), and as a percentage where not. */
const fractionWords = (of: number): string => FRACTIONS.find(([n]) => Math.abs(n - of) < 1e-6)?.[1] ?? percent(of);

/** The try in words, and where the cases went before: "Half of the ideas that take “Pass on” at Assess the pilot go straight to
 *  Pilot approved, as “Low risk”", "Went on to Review its security". */
export function routeText(t: RouteTry, flow: Flow): { what: string; was: string } {
  const many = flow.volume?.many ?? 'cases';
  const step = stepName(flow, t.step);
  const via = t.choice === undefined ? `go on from ${step}` : `take “${t.choice}” at ${step}`;
  const what = `${fractionWords(t.of)} of the ${many} that ${via} go straight to ${targetName(flow, t.to)}, as “${t.words.trim()}”`;
  const goes = flow.moves
    .filter(m => m.from === t.step && (t.choice === undefined || m.choice === t.choice))
    .flatMap(m => m.to);
  return { what, was: goes.length === 0 ? '' : `Went on to ${named(flow, [...new Set(goes)])}` };
}

/** The choice `words` at the step of the flow `after` goes to the target, and is made as often as the try's flow `want` has
 *  it, which the cards can say to the penny. `ids` are the step and anything that stands in for it, `to` the same for the
 *  target. */
export function routeMade(t: RouteTry, want: Flow, after: Flow, ids: string[], to: string[]): boolean {
  const wanted = sharesAt(want, t.step).find(s => sameChoice(s.choice, t.words))?.share;
  return ids.some(id => {
    const got = sharesAt(after, id).find(s => sameChoice(s.choice, t.words))?.share;
    const goes = after.moves.some(
      m => m.from === id && m.choice !== undefined && sameChoice(m.choice, t.words) && m.to.some(x => to.includes(x)),
    );
    return goes && got !== undefined && wanted !== undefined && Math.abs(got - wanted) <= 0.006;
  });
}

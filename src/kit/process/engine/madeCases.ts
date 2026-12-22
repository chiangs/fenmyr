import { arrivalClock, arrivals, weekRates } from './arrivals.ts';
import { clockOf, workingIn } from './clock.ts';
import type { Case, Field, Flow, Hours, Mix, Value, Volume } from './flow.ts';
import { draw, draws, type Luck } from './luck.ts';
import { reaches } from './reach.ts';
import { MAX_VISITS } from './run.ts';
import { type ChoiceShare, sharesAt } from './shares.ts';
import type { StepTime } from './simulate.ts';
import { visited } from './timeRange.ts';
import { type Left, withWork } from './work.ts';

// The cases a run of a simulation is made of, from the flow's `volume`, its fields' `mix` and its choices' shares (flow.ts
// says what each is). Every case is a plain Case that runCase takes as it is, and every number about it is drawn from luck.ts
// by the run, the case and what is drawn, so the same run is always the same cases, and changing one number moves only the
// draws that use it. Pure.

/** A case to run, the hour it starts and, for one made from luck, whose luck it has, which each visit's time is drawn by.
 *  `going` marks one already in progress when the run begins, which the figures leave out, and `from` the step it begins
 *  at, when that is not the first. */
export type Made = { at: Hours; kase: Case; luck?: Luck; going?: true; from?: string; left?: Left };

/** Where a case in progress may be as a run begins: in the line in front of a step's person (`line`), or in the step with
 *  part of its time gone (`in`), and how many hours the cases of a run spent there, which is how likely it is to be there. */
export type Place = { step: string; where: 'line' | 'in'; weight: number };

/** The places on the main path `main` of `flow`, from where the time of a run's cases went step by step (simulate.ts). */
export function placesFrom(flow: Flow, steps: readonly StepTime[], main: ReadonlySet<string>): Place[] {
  return flow.steps.flatMap((st): Place[] => {
    if (!main.has(st.id)) return [];
    const rows = steps.filter(t => t.step === st.id);
    const line = rows.reduce((sum, t) => sum + t.line, 0);
    const inStep = rows.reduce((sum, t) => sum + t.work + t.paused + t.rest + t.untold, 0);
    return [
      ...(line > 0 ? [{ step: st.id, where: 'line' as const, weight: line }] : []),
      ...(inStep > 0 ? [{ step: st.id, where: 'in' as const, weight: inStep }] : []),
    ];
  });
}

// the place luck `u` picks, each as likely as its share of the weights
function placeAt(places: readonly Place[], u: number): Place | undefined {
  const total = places.reduce((sum, p) => sum + p.weight, 0);
  let upTo = 0;
  for (const p of places) {
    upTo += p.weight / total;
    if (u < upTo) return p;
  }
  return places.at(-1);
}

// case in progress number i, at a place drawn for it: one in a step has what is left of that visit's time as its own time
// there, from none of it to all of it, and one in a line begins it as it reaches it
function goingCase(flow: Flow, kase: Case, luck: Luck, places: readonly Place[]): Made {
  const made: Made = { at: 0, kase, luck, going: true };
  const place = places.length > 0 ? placeAt(places, draw(luck.run, luck.n, 'place')) : undefined;
  const step = place && flow.steps.find(s => s.id === place.step);
  if (!place || !step) return made;
  if (place.where === 'in') {
    const whole = visited(withWork(flow, step), kase, 1, luck);
    const share = draw(luck.run, luck.n, 'left');
    const takes = tick(whole.takes * share);
    // a step's work is done first, so the working hours gone by in it are of its work until that is done
    const hours = Math.max(whole.work ?? 0, workingIn(clockOf(flow, step.by), whole.takes));
    const work = whole.work === undefined ? undefined : Math.max(0, tick(whole.work - (1 - share) * hours));
    return { ...made, from: step.id, left: { step: step.id, takes, work } };
  }
  return { ...made, from: step.id };
}

type Pick = { step: string; shares: ChoiceShare[]; visits: number; free: boolean };

const choiceOf = (p: Pick, luck: number): string | undefined => {
  let upTo = 0;
  for (const s of p.shares) {
    upTo += s.share;
    if (luck < upTo) return s.choice;
  }
  // what the shares leave goes to the way on that needs no choice, and with none to the last choice that is made at all
  return p.free ? undefined : (p.shares.findLast(s => s.share > 0) ?? p.shares[0])?.choice;
};

// A choice field or a yes or no draws among its values in the order of its options (true then false), money to the penny
// and a number whole when both ends are, and to the penny when not.
function drawValue(field: Field, mix: Mix, luck: number): Value | undefined {
  if ('shares' in mix) {
    const { shares } = mix;
    const values = (field.type === 'yesno' ? ['true', 'false'] : field.options).filter(v => shares[v] !== undefined);
    let upTo = 0;
    let got = values.findLast(v => (shares[v] ?? 0) > 0);
    for (const v of values) {
      upTo += shares[v] ?? 0;
      if (luck < upTo) {
        got = v;
        break;
      }
    }
    return field.type === 'yesno' ? got === 'true' : got;
  }
  const { from, to } = mix;
  if (field.type === 'number' && Number.isInteger(from) && Number.isInteger(to))
    return from + Math.floor(luck * (to - from + 1));
  const least = Math.ceil(from * 100 - 1e-9);
  const most = Math.max(least, Math.floor(to * 100 + 1e-9));
  return (least + Math.floor(luck * (most - least + 1))) / 100;
}

const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// case n of a run; one already in progress has a number below 0, so its draws are its own and those of the rest stay
function caseOf(flow: Flow, volume: Volume, picks: Pick[], run: number, n: number): Case {
  const example = flow.cases[Math.floor(draw(run, n, 'example') * flow.cases.length)];
  const values: Record<string, Value> = { ...example?.values };
  for (const f of flow.fields) {
    const v = f.mix && drawValue(f, f.mix, draw(run, n, `field:${f.id}`));
    if (v !== undefined) values[f.id] = v;
  }
  const choices: Record<string, string[]> = {};
  for (const p of picks) {
    // a visit that makes no choice is written '', as the case editor writes it, and a step none of whose visits do is left out
    const luck = draws(run, n, `choice:${p.step}:`);
    const made = Array.from({ length: p.visits }, (_, i) => choiceOf(p, luck(String(i + 1))));
    if (made.some(c => c !== undefined)) choices[p.step] = made.map(c => c ?? '');
  }
  const [id, name] =
    n > 0 ? [`made-${n}`, `${capital(volume.one)} ${n}`] : [`going-${-n}`, `${capital(volume.one)} in progress ${-n}`];
  return { id, name, values, choices, takes: {}, cards: [] };
}

/** The cases of run number `run` of `flow`, each with the hour it starts, in the order they start; none when the flow has no
 *  volume. Those its volume says are already in progress come first, all at hour 0, each at one of `places` drawn for it
 *  (those in a step before those in a line, so a person busy with one has it as the run begins), or at the first step when
 *  there are none, so that the flow's own choices and limits carry each from there to where it waits. The rest come in as
 *  arrivals.ts says, a varying number each week, and are numbered in the order they come. A field with a mix draws its
 *  value, and the others take those of one of the flow's own cases, picked for the case. Each step with choices draws one
 *  for every visit, from the shares sharesAt says: 50 visits for a step that can come round to itself, since the last
 *  choice is used again for any visit after, and one for any other. */
export function madeCases(flow: Flow, run: number, places: readonly Place[] = []): Made[] {
  const volume = flow.volume;
  if (volume === undefined) return [];
  const picks = flow.steps.flatMap((s): Pick[] => {
    const shares = sharesAt(flow, s.id);
    const free = flow.moves.some(m => m.from === s.id && m.choice === undefined);
    return shares.length === 0
      ? []
      : [{ step: s.id, shares, visits: reaches(flow, s.id, s.id) ? MAX_VISITS : 1, free }];
  });
  const going = Array.from({ length: volume.inProgress?.count ?? 0 }, (_, i) =>
    goingCase(flow, caseOf(flow, volume, picks, run, -(i + 1)), { run, n: -(i + 1) }, places),
  );
  going.sort((a, b) => Number(b.left !== undefined) - Number(a.left !== undefined));
  return [
    ...going,
    ...arrivals(weekRates(volume), run, arrivalClock(flow)).map((at, i) => ({
      at,
      kase: caseOf(flow, volume, picks, run, i + 1),
      luck: { run, n: i + 1 },
    })),
  ];
}

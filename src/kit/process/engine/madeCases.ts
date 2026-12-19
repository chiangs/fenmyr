import { arrivals, weekRates } from './arrivals.ts';
import type { Case, Field, Flow, Hours, Mix, Value, Volume } from './flow.ts';
import { draw, draws, type Luck } from './luck.ts';
import { reaches } from './reach.ts';
import { MAX_VISITS } from './run.ts';
import { type ChoiceShare, sharesAt } from './shares.ts';

// The cases a run of a simulation is made of, from the flow's `volume`, its fields' `mix` and its choices' shares (flow.ts
// says what each is). Every case is a plain Case that runCase takes as it is, and every number about it is drawn from luck.ts
// by the run, the case and what is drawn, so the same run is always the same cases, and changing one number moves only the
// draws that use it. Pure.

/** A case to run, the hour it starts and, for one made from luck, whose luck it has, which each visit's time is drawn by.
 *  `going` marks one already in progress when the run begins, which the figures leave out. */
export type Made = { at: Hours; kase: Case; luck?: Luck; going?: true };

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
 *  volume. Those its volume says are already in progress come first, all at the first step at hour 0, so that the flow's own
 *  choices and limits carry each from its start to where it waits. The rest come in as arrivals.ts says, a varying number
 *  each week, and are numbered in the order they come. A field
 *  with a mix draws its value, and the others take those of one of the flow's own cases, picked for the case. Each step with
 *  choices draws one for every visit, from the shares sharesAt says: 50 visits for a step that can come round to itself,
 *  since the last choice is used again for any visit after, and one for any other. */
export function madeCases(flow: Flow, run: number): Made[] {
  const volume = flow.volume;
  if (volume === undefined) return [];
  const picks = flow.steps.flatMap((s): Pick[] => {
    const shares = sharesAt(flow, s.id);
    const free = flow.moves.some(m => m.from === s.id && m.choice === undefined);
    return shares.length === 0
      ? []
      : [{ step: s.id, shares, visits: reaches(flow, s.id, s.id) ? MAX_VISITS : 1, free }];
  });
  const going = Array.from(
    { length: volume.inProgress?.count ?? 0 },
    (_, i): Made => ({
      at: 0,
      kase: caseOf(flow, volume, picks, run, -(i + 1)),
      luck: { run, n: -(i + 1) },
      going: true,
    }),
  );
  return [
    ...going,
    ...arrivals(weekRates(volume), run).map((at, i) => ({
      at,
      kase: caseOf(flow, volume, picks, run, i + 1),
      luck: { run, n: i + 1 },
    })),
  ];
}

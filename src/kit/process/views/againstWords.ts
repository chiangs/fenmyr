import type { Flow, Hours } from '../engine/flow.ts';
import { actualText } from '../engine/howLong.ts';
import type { Outcome } from '../engine/run.ts';
import { standing, standingPhrase, targetLabel, timeText } from './targetWords.ts';

// What the chart of every case against the target says, as numbers and strings so Node can read it: the cases longest first,
// what people say it takes, and the axis they are drawn on.

type CaseBar = {
  id: string;
  name: string;
  // 0 for a case that reaches no end, which has no bar
  hours: Hours;
  // the number at the end of the bar, or that the case stops short of an end
  text: string;
  words: string;
  chosen: boolean;
};

export type Against = {
  bars: CaseBar[];
  // cases there is no room for, which Cases lists
  more: number;
  actual?: { from: Hours; to: Hours; text: string; words: string };
  target?: { hours: Hours; label: string };
  // the hours the axis runs to: the longest of the bars, the target and what people say
  total: Hours;
};

const MOST = 6;

/** The cases of `flow` against its target and what people say it takes, nothing when it has neither. `chosen` is the case the
 *  Time view shows, which is always in the chart, in the place its length gives it. At most six cases, the ones that reach an
 *  end longest first, then the ones that don't. */
export function againstOf(flow: Flow, runs: Outcome[], chosen: string): Against | undefined {
  const { target, actual } = flow;
  if (!target && !actual) return undefined;
  const all = flow.cases.flatMap((k, i) => {
    const run = runs[i];
    return run ? [{ k, run }] : [];
  });
  const order = all.toSorted(
    (a, b) => Number(a.run.end === undefined) - Number(b.run.end === undefined) || b.run.hours - a.run.hours,
  );
  const pick = order.find(x => x.k.id === chosen);
  const shown = order.slice(0, MOST);
  if (pick && !shown.includes(pick)) shown.splice(MOST - 1, 1, pick);
  const bars = shown.map(({ k, run }): CaseBar => {
    const ended = run.end !== undefined;
    const text = ended ? timeText(run.hours) : 'Stops short of an end';
    const said = ended
      ? [text, ...(target ? [standingPhrase(standing(target.hours, run))] : [])]
      : [text.toLowerCase()];
    return {
      id: k.id,
      name: k.name,
      hours: ended ? run.hours : 0,
      text,
      words: [k.name, ...said].join(', '),
      chosen: k.id === chosen,
    };
  });
  const says = actual && actualText(actual);
  return {
    bars,
    more: all.length - bars.length,
    ...(actual && says
      ? { actual: { from: actual.from, to: actual.to, text: says, words: `What people say it takes, ${says}` } }
      : {}),
    ...(target ? { target: { hours: target.hours, label: targetLabel(target) } } : {}),
    total: Math.max(1, target?.hours ?? 0, actual?.to ?? 0, ...bars.map(b => b.hours)),
  };
}

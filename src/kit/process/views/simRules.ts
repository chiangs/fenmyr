import { show } from '../engine/cond.ts';
import type { Flow, Hours } from '../engine/flow.ts';
import { madeFor, simulateCases } from '../engine/simulate.ts';
import { endName, overCap, personName, stepName } from '../engine/words.ts';
import type { Done } from './simDone.ts';
import { namesOf } from './simDone.ts';
import { timeText } from './simTime.ts';

// The rules a made case broke and the cases that never reach an end, said plainly under the charts, in the middle run, each
// with one such case to open: what it was, where it went and when, and where a rule broke. Pure, so Node can read it.

const WEEK: Hours = 168;
const NONE = 'no-end';
// a rule's words without the full stop it ends with, so a line can go on after it
const plain = (text: string): string => text.replace(/\.$/, '');

/** A line under the charts: what it says, and the place among the cases made for the middle run of the first case it says it
 *  of, counting those the figures leave out, as shownCase counts them. */
export type RuleRow = { id: string; words: string; first: number };

/** The run that stands for the rest: the one whose typical time is in the middle. */
export const middleOf = ({ over }: Done): number => over.middleRun ?? 0;

/** Each rule broken in some case of the middle run, then the cases that reach no end, with how many of the cases made. Nothing
 *  for a rule nobody broke. */
export function ruleRows(done: Done): RuleRow[] {
  const { flow, results } = done;
  const run = results[middleOf(done)];
  const cases = run?.cases ?? [];
  const before = run?.leftOut?.length ?? 0;
  const { many } = namesOf(flow);
  const of = (n: number) => `${n} of ${cases.length} ${many}`;
  const row = (id: string, say: (of: string) => string, found: number[]): RuleRow[] =>
    found[0] === undefined ? [] : [{ id, words: say(of(found.length)), first: found[0] }];
  const where = (test: (c: { broke: string[]; end?: string }) => boolean) =>
    cases.flatMap((c, i) => (test(c) ? [before + i] : []));
  return [
    ...flow.rules.flatMap(rule =>
      row(
        rule.id,
        n => `${plain(rule.text)}: broken in ${n}`,
        where(c => c.broke.includes(rule.id)),
      ),
    ),
    ...row(
      NONE,
      n => `Never reach an end: ${n}`,
      where(c => c.end === undefined),
    ),
  ];
}

export type Shown = { title: string; facts: string; steps: { when: string; text: string; broke: boolean }[] };

const into = (h: Hours): string => (h <= 0 ? 'at the start' : `after ${timeText(h)}`);

/** The made case at place `index` of run `run`: its name and the week it started, the values it had, and what it did, step by
 *  step with the time since it started, with a line where a rule broke. Run again with the case's events kept, since a run's
 *  result does not carry them. */
export function shownCase(flow: Flow, run: number, index: number): Shown {
  const made = madeFor(flow, run);
  const own = made[index];
  const result = simulateCases(flow, made, undefined, index);
  const start = own?.at ?? 0;
  const steps: Shown['steps'] = [];
  const say = (when: string, text: string, broke = false) => steps.push({ when, text, broke });
  let stopped = false;
  for (const e of result.events ?? []) {
    const when = into(e.at - start);
    if (e.kind === 'start')
      say(when, `${stepName(flow, e.step)}, ${personName(flow, flow.steps.find(s => s.id === e.step)?.by ?? '')}`);
    else if (e.kind === 'broke')
      say(when, `Broke the rule: ${plain(flow.rules.find(r => r.id === e.rule)?.text ?? e.rule)}`, true);
    else if (e.kind === 'end') say(when, `Reached ${endName(flow, e.end)}`);
    else if (e.kind === 'stopped') {
      stopped = true;
      say(when, `Nothing leads on from ${stepName(flow, e.step)}`);
    } else if (e.kind === 'loop') {
      stopped = true;
      say(when, `${overCap(flow, e.step)}, so it was cut off`);
    }
  }
  // the run's own cases leave out those in progress, which are among the made ones this index counts
  const mine = [...(result.leftOut ?? []), ...result.cases][index];
  if (mine?.end === undefined && !stopped) say('', 'Was still open when the simulation stopped');
  const facts = flow.fields.flatMap(f => {
    const v = own?.kase.values[f.id];
    return v === undefined ? [] : [`${f.label} ${show(v, f.type === 'money', flow.currency)}`];
  });
  return {
    title: `${own?.kase.name ?? 'Case'}, started in week ${Math.floor(start / WEEK) + 1}`,
    facts: facts.join(', '),
    steps,
  };
}

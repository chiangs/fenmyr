import { DAYS, type Day, type Hours } from '../engine/flow.ts';
import { endName, personName, stepName } from '../engine/words.ts';
import { hasWork, workIn } from '../engine/work.ts';
import { type Done, namesOf } from './simDone.ts';
import { timeText } from './simTime.ts';

// Where a case's time goes in Simulate, step by step: what each step adds to a case that reaches the end the figures are for,
// on average over every such case of every run, split into its work, the time of a step that doesn't say how much of it is
// work, the nights and weekends that work and such a step pause over, the wait in line for its person, the hours before their
// day begins, which more people wouldn't shorten, and the rest of its time, which keeps nobody busy. Of the hours before their
// day begins, those past their next working hour are the wait for the day the step may start, said as such. Only for a flow that
// says something of work (engine/work.ts), so a flow that says nothing reads as it did. Pure, so Node can read it.

/** One step: what each part adds on average, whether its work is a guess, and the parts in words. */
export type SplitRow = {
  step: string;
  name: string;
  who: string;
  work: Hours;
  paused: Hours;
  line: Hours;
  day: Hours;
  until: Hours;
  rest: Hours;
  untold: Hours;
  guess: boolean;
  parts: string;
};
/** The rows in the flow's order of steps, the longest row's hours for a common scale, and the heading and the line under it. */
export type Split = { title: string; line: string; rows: SplitRow[]; most: Hours };

const withArticle = (word: string): string => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;
// under three minutes, which a row leaves out as no time at all
const NONE = 0.05;
const some = (h: Hours): Hours => (h > NONE ? h : 0);
/** Every part of a row's hours added, which its bar is drawn to. */
export const totalOf = (r: Pick<SplitRow, 'work' | 'paused' | 'line' | 'day' | 'rest' | 'untold'>): Hours =>
  r.work + r.paused + r.line + r.day + r.rest + r.untold;

const DAY_NAMES: Record<Day, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

// the days a step may start, in the week's order: "Monday", "Monday or Thursday", "Monday, Wednesday or Friday"
function daysText(days: readonly Day[]): string {
  const names = DAYS.filter(d => days.includes(d)).map(d => DAY_NAMES[d]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names.join('');
}

// every part on the clock's days, the work too, so the parts a row says add up to the hours its bar is drawn to; `until` is part
// of the day's, so the day to begin says the rest of it
function partsOf(r: Omit<SplitRow, 'parts'>, days: readonly Day[]): string {
  const begins = some(r.day - r.until);
  const parts = [
    r.work > 0 ? `${timeText(r.work)} of work${r.guess ? ', a guess' : ''}` : '',
    r.untold > 0 ? `${timeText(r.untold)}, work not said` : '',
    r.paused > 0 ? `paused ${timeText(r.paused)} outside ${r.who}’s hours` : '',
    r.line > 0 ? `${timeText(r.line)} waiting for ${r.who}` : '',
    begins > 0 ? `${timeText(begins)} for ${r.who}’s day to begin` : '',
    r.until > 0 ? `${timeText(r.until)} until ${daysText(days)}` : '',
    r.rest > 0 ? `${timeText(r.rest)} waiting, nobody busy` : '',
  ].filter(p => p !== '');
  return parts.join(', ');
}

/** The split for the cases that reach `end`, or every case that finished when it is none; none when the flow says nothing of
 *  work or no such case finished. */
export function splitOf(done: Done, end: string | null): Split | undefined {
  const { flow, results } = done;
  if (!hasWork(flow)) return undefined;
  const of = (e: string) => end === null || e === end;
  let cases = 0;
  const sums = new Map<
    string,
    { work: Hours; paused: Hours; line: Hours; day: Hours; until: Hours; rest: Hours; untold: Hours }
  >();
  for (const r of results) {
    for (const c of r.cases) if (c.end !== undefined && c.hours !== undefined && !c.cut && of(c.end)) cases++;
    for (const t of r.steps ?? []) {
      if (!of(t.end)) continue;
      const s = sums.get(t.step) ?? { work: 0, paused: 0, line: 0, day: 0, until: 0, rest: 0, untold: 0 };
      sums.set(t.step, {
        work: s.work + t.work,
        paused: s.paused + t.paused,
        line: s.line + t.line - t.closed,
        day: s.day + t.closed,
        until: s.until + t.until,
        rest: s.rest + t.rest,
        untold: s.untold + t.untold,
      });
    }
  }
  if (cases === 0) return undefined;
  const rows = flow.steps.flatMap((step): SplitRow[] => {
    const s = sums.get(step.id);
    if (!s) return [];
    const row = {
      step: step.id,
      name: stepName(flow, step.id),
      who: personName(flow, step.by),
      work: some(s.work / cases),
      paused: some(s.paused / cases),
      line: some(s.line / cases),
      day: some(s.day / cases),
      until: some(s.until / cases),
      rest: some(s.rest / cases),
      untold: some(s.untold / cases),
      guess: workIn(flow, step, step.takes)?.guess ?? false,
    };
    return totalOf(row) > 0 ? [{ ...row, parts: partsOf(row, step.days) }] : [];
  });
  const { one, many } = namesOf(flow);
  const which = end === null ? `that reaches an end` : `that ends at ${endName(flow, end)}`;
  return {
    title: `Where ${withArticle(one)}’s time goes`,
    line: `What each step adds to ${withArticle(one)} ${which}, on average over all such ${many} of every run.`,
    rows,
    most: Math.max(0, ...rows.map(totalOf)),
  };
}

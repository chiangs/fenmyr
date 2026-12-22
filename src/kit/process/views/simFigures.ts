import type { Over, Spread } from '../engine/overRuns.ts';
import { endName } from '../engine/words.ts';
import { hasWork, workIn } from '../engine/work.ts';
import { mostSentBack } from './simBack.ts';
import { type Done, madeOf, namesOf } from './simDone.ts';
import { type Dots, dotsOf } from './simDots.ts';
import { actualSaid, type Said } from './simSaid.ts';
import { percentRange, percentText, rangeText, timeText, type Unit, unitFor } from './simTime.ts';

// The figures at the top of Simulate: which end of the process they are for, and the cards (half are done within, the
// slowest tenth take over, meet the target, how much of a typical case's time someone is working on it in a flow that says
// something of work, and what sends cases back most), each the range 8 in 10 runs fall in first, so no
// one figure is read as the answer, and the middle run's under it. Pure, so Node can read them.

type Times = Over['finished'];

/** An end the cases reach in some run, with how many reach it in the middle run. */
export type EndOption = { id: string; name: string; count: number };

/** The ends cases reach, in the flow's order. */
export const endOptions = ({ flow, over }: Done): EndOption[] =>
  over.ends.flatMap(e =>
    e.times.count.high > 0 ? [{ id: e.end, name: endName(flow, e.end), count: e.times.count.middle }] : [],
  );

/** The end the figures are for until the person picks another: the one with the longest typical time among those at least a
 *  tenth of the cases that finished reach, so a quick way out doesn't hide the long one. None, meaning every case, when no case
 *  finished. */
export function defaultEnd({ over }: Done): string | null {
  const total = over.finished.count.middle;
  let best: { id: string; typical: number } | undefined;
  for (const e of over.ends) {
    const typical = e.times.typical?.middle;
    if (typical === undefined || e.times.count.middle * 10 < total) continue;
    if (best === undefined || typical > best.typical) best = { id: e.end, typical };
  }
  return best?.id ?? null;
}

/** The times of the cases that reach `end`, or of every case that finished when it is none. */
export const timesFor = ({ over }: Done, end: string | null): Times =>
  (end === null ? undefined : over.ends.find(e => e.end === end)?.times) ?? over.finished;

/** What a card says: its label, the range 8 in 10 runs fall in, a line under it (which is the one place a figure over the
 *  target says so in words) and the middle run's figure, none when the range is that one figure. `red` is a middle figure over
 *  the target. The typical time also has the runs one by one, as a strip of dots over the middle run's figure, and what people
 *  say a case usually takes (`said`), when the flow has it and the figures are for its default end. */
export type Card = {
  id: 'typical' | 'slow' | 'target' | 'working' | 'back';
  label: string;
  range: string;
  note: string;
  red: boolean;
  middle: string;
  dots?: Dots;
  said?: Said;
};
export type Figures = { unit: Unit; cards: Card[] };

/** The middle run's figure, as the line under the range says it; nothing when the range is that figure alone. */
export const middleOf = (range: string, middle: string): string =>
  range === middle ? '' : `${middle} in the middle run`;

/** The cards for the cases that reach `end` (every case when none), the time in one unit, the one the middle figure reads best
 *  in. None when no case reaches an end in any run, which leaves no time to give. */
export function figuresOf(done: Done, end: string | null): Figures | undefined {
  const { flow, results } = done;
  const times = timesFor(done, end);
  const { typical, slowTenth, within } = times;
  if (!typical || !slowTenth) return undefined;
  const unit = unitFor(typical.middle);
  const target = flow.target?.hours;
  const aim = target === undefined ? '' : timeText(target);
  const late = target !== undefined && typical.middle > target;
  const time = (id: 'typical' | 'slow', label: string, t: Spread, note: string, red: boolean): Card => {
    const range = rangeText(t.low, t.high, unit);
    return { id, label, range, note, red, middle: middleOf(range, timeText(t.middle, unit)) };
  };
  const dots = dotsOf(times, unit, done.over.runs);
  // what people say a case takes is of the process as a whole, so it stands beside the end the figures are for until the
  // person picks another
  const said = end === defaultEnd(done) ? actualSaid(flow, typical) : undefined;
  const cards: Card[] = [
    {
      ...time(
        'typical',
        'Half are done within',
        typical,
        target === undefined ? '' : `${late ? 'Over' : 'Within'} the target of ${aim}`,
        late,
      ),
      ...(dots ? { dots } : {}),
      ...(said ? { said } : {}),
    },
    time('slow', 'The slowest tenth take over', slowTenth, '', false),
  ];
  if (target !== undefined && within) {
    const few = within.middle < 0.5;
    const range = percentRange(within.low, within.high);
    cards.push({
      id: 'target',
      label: 'Meet the target',
      range,
      note: few ? `Fewer than half meet the target of ${aim}` : `Target of ${aim}`,
      red: few,
      middle: middleOf(range, percentText(within.middle)),
    });
  }
  const working = workingCard(done, end);
  if (working) cards.push(working);
  const back = mostSentBack(flow, results);
  const made = madeOf(done).of;
  const { one, many } = namesOf(flow);
  if (back) {
    const { low, middle, high } = back.cases;
    const range = low === high ? `${low} ${low === 1 ? one : many}` : `${low} to ${high} ${many}`;
    cards.push({
      id: 'back',
      label: `Sent back by “${back.choice}”`,
      range,
      note: `Of ${made}, at least once`,
      red: false,
      middle: middleOf(range, `${middle} ${middle === 1 ? one : many}`),
    });
  }
  return { unit, cards };
}

/** How much of a typical case's time someone is working on it, the case in the middle by that share: in a flow that says
 *  something of work (engine/work.ts), with whether steps the cases go through don't say how much is work, which then counts as
 *  waiting, and whether some of the work is a guess. */
function workingCard(done: Done, end: string | null): Card | undefined {
  const { flow, results } = done;
  const share = timesFor(done, end).working;
  if (!share || !hasWork(flow)) return undefined;
  const steps = results.flatMap(r => (r.steps ?? []).filter(t => end === null || t.end === end));
  const untold = steps.some(t => t.untold > 0);
  const guess = steps.some(t => {
    const step = flow.steps.find(x => x.id === t.step);
    return t.work > 0 && step !== undefined && workIn(flow, step, step.takes)?.guess === true;
  });
  const range = percentRange(share.low, share.high);
  const counted = untold ? 'of its time, counting only the steps that say how much is work.' : 'of its time.';
  return {
    id: 'working',
    label: 'Someone is working on it for',
    range,
    note: guess ? `${counted} Some of that work is a guess.` : counted,
    red: false,
    middle: middleOf(range, percentText(share.middle)),
  };
}

/** The line that says which cases the figures are for: "90 of 156 ideas end at Pilot approved", or "130 of 156 ideas reach an
 *  end" for every case that does. */
export function reachLine(done: Done, end: string | null): string {
  const { flow } = done;
  const { many } = namesOf(flow);
  const made = madeOf(done).of;
  const n = timesFor(done, end).count.middle;
  return `${n} of ${made} ${many} ${end === null ? 'reach an end' : `end at ${endName(flow, end)}`}`;
}

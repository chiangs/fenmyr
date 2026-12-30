import { hoursText } from '../engine/cond.ts';
import { clockAt } from '../engine/entry.ts';
import type { Flow, Hours } from '../engine/flow.ts';
import type { Span } from '../engine/time.ts';
import { stepName } from '../engine/words.ts';
import { covered, hasWork, type Work, withWork, workIn, workSpans } from '../engine/work.ts';
import { andList } from './roleWords.ts';
import { percentText } from './simTime.ts';

// What the Time view says of work and waiting in one case: how each visit's time splits, and how much of the case's time
// someone is working on it. A step's own work is done in its person's working hours, so a visit can pause outside them
// (engine/clock.ts). A flow that says nothing of work (engine/work.ts) has none of it, so its view reads as it did. Pure, so
// Node can read it.

/** The work of one visit to a step in a case run alone, which takes from its start to its end; none when the step doesn't say.
 *  `takes` is the case's own time for the step, which sets the hours of a step of a role with people that says no work. */
export function spanWork(flow: Flow, s: Span, takes?: Hours): Work | undefined {
  const step = flow.steps.find(x => x.id === s.step);
  return step && workIn(flow, withWork(flow, step, takes), s.end - s.start);
}

/** When the work of one visit is done, as pieces from an hour to a later one, and the hours before the last piece ends that
 *  are no work: the time it is paused outside its person's working hours. */
export function spanPieces(flow: Flow, s: Span, takes?: Hours): { pieces: [Hours, Hours][]; paused: Hours } {
  const step = flow.steps.find(x => x.id === s.step);
  const work = step && spanWork(flow, s, takes);
  const pieces = step ? workSpans(clockAt(flow, step, s.visit), s.start, work) : [];
  const last = pieces.at(-1)?.[1] ?? s.start;
  return { pieces, paused: Math.max(0, Math.round((last - s.start - (work?.hours ?? 0)) * 1e6) / 1e6) };
}

const guessed = (w: Work): string => (w.guess ? ', a guess' : '');

/** How a visit's time splits, said after how long it takes: "1 h of work, then 3 h waiting", "8 h of work, paused 16 h
 *  outside working hours", "all of it work, a guess", "all of it waiting", and nothing for a step that doesn't say or takes
 *  no time. `paused` is the time the work stops outside its person's hours. The work is on the clock with the pause and the
 *  waiting, so the parts add up to how long the visit takes. */
export function splitWords(work: Work | undefined, took: Hours, paused = 0): string {
  if (!work || took <= 0) return '';
  if (work.hours >= took) return `all of it work${guessed(work)}`;
  if (work.hours <= 0) return `all of it waiting${guessed(work)}`;
  const rest = took - work.hours - paused;
  return [
    `${hoursText(work.hours)} of work${guessed(work)}`,
    ...(paused > 0 ? [`paused ${hoursText(paused)} outside working hours`] : []),
    ...(rest > 1e-6 ? [`then ${hoursText(rest)} waiting`] : []),
  ].join(', ');
}

/** The work of a visit as a cell of the table: "1 h", "All, a guess", "None", and "Not said" for a step that doesn't say. Its
 *  hours are on the clock, as in `splitWords`, so the cell reads beside the step's time in the same days. */
export function workCell(work: Work | undefined, took: Hours): string {
  if (!work) return 'Not said';
  const amount = work.hours <= 0 ? 'None' : work.hours >= took ? 'All' : hoursText(work.hours);
  return `${amount}${guessed(work)}`;
}

/** How much of a case's `hours` someone is working on it, from its visits (`spans`): "Someone is working on it for 20% of its
 *  time, 13 h in all.", with whether some of that is a guess and which steps that take time don't say how much is work, so
 *  count as waiting. None when the flow says nothing of work, or the case takes no time. `own` is the case's own time for each
 *  step it gives one. The hours are a sum over people whose working days differ, so they are told as hours, never days. */
export function workingLine(
  flow: Flow,
  spans: readonly Span[],
  hours: Hours,
  own: Readonly<Record<string, Hours>> = {},
): string | undefined {
  if (!hasWork(flow) || hours <= 0) return undefined;
  const works = spans.map(s => ({ s, work: spanWork(flow, s, own[s.step]) }));
  const worked = covered(works.flatMap(({ s }) => spanPieces(flow, s, own[s.step]).pieces));
  const guess = works.some(({ work }) => work?.guess && work.hours > 0);
  const untold = [
    ...new Set(works.flatMap(({ s, work }) => (work === undefined && s.end > s.start ? [stepName(flow, s.step)] : []))),
  ];
  const inAll = hoursText(worked, Number.POSITIVE_INFINITY);
  return [
    `Someone is working on it for ${percentText(worked / hours)} of its time, ${inAll} in all.`,
    ...(guess ? ['Some of that work is a guess.'] : []),
    ...(untold.length === 0
      ? []
      : [
          untold.length === 1
            ? `${andList(untold)} doesn’t say how much of it is work, so it counts as waiting.`
            : `${andList(untold)} don’t say how much of them is work, so they count as waiting.`,
        ]),
  ].join(' ');
}

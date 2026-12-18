import { hoursText } from '../engine/cond.ts';
import type { Flow, Hours } from '../engine/flow.ts';
import type { Span } from '../engine/time.ts';
import { stepName } from '../engine/words.ts';
import { covered, hasWork, type Work, workIn } from '../engine/work.ts';
import { andList } from './roleWords.ts';
import { percentText } from './simTime.ts';

// What the Time view says of work and waiting in one case: how each visit's time splits, and how much of the case's time
// someone is working on it. A flow that says nothing of work (engine/work.ts) has none of it, so its view reads as it did.
// Pure, so Node can read it.

/** The work of one visit to a step in a case run alone, which takes from its start to its end; none when the step doesn't say. */
export function spanWork(flow: Flow, s: Span): Work | undefined {
  const step = flow.steps.find(x => x.id === s.step);
  return step && workIn(flow, step, s.end - s.start);
}

const guessed = (w: Work): string => (w.guess ? ', a guess' : '');

/** How a visit's time splits, said after how long it takes: "1 h of work, then 3 h waiting", "all of it work, a guess", "all
 *  of it waiting", and nothing for a step that doesn't say or takes no time. */
export function splitWords(work: Work | undefined, took: Hours): string {
  if (!work || took <= 0) return '';
  if (work.hours >= took) return `all of it work${guessed(work)}`;
  if (work.hours <= 0) return `all of it waiting${guessed(work)}`;
  return `${hoursText(work.hours)} of work${guessed(work)}, then ${hoursText(took - work.hours)} waiting`;
}

/** The work of a visit as a cell of the table: "1 h", "All, a guess", "None", and "Not said" for a step that doesn't say. */
export function workCell(work: Work | undefined, took: Hours): string {
  if (!work) return 'Not said';
  const amount = work.hours <= 0 ? 'None' : work.hours >= took ? 'All' : hoursText(work.hours);
  return `${amount}${guessed(work)}`;
}

/** How much of a case's `hours` someone is working on it, from its visits (`spans`): "Someone is working on it for 20% of its
 *  time, 13 h in all.", with whether some of that is a guess and which steps that take time don't say how much is work, so
 *  count as waiting. None when the flow says nothing of work, or the case takes no time. */
export function workingLine(flow: Flow, spans: readonly Span[], hours: Hours): string | undefined {
  if (!hasWork(flow) || hours <= 0) return undefined;
  const works = spans.map(s => ({ s, work: spanWork(flow, s) }));
  const worked = covered(
    works.flatMap(({ s, work }) => (work && work.hours > 0 ? [[s.start, s.start + work.hours]] : [])),
  );
  const guess = works.some(({ work }) => work?.guess && work.hours > 0);
  const untold = [
    ...new Set(works.flatMap(({ s, work }) => (work === undefined && s.end > s.start ? [stepName(flow, s.step)] : []))),
  ];
  return [
    `Someone is working on it for ${percentText(worked / hours)} of its time, ${hoursText(worked)} in all.`,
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

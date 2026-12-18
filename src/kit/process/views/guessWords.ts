import type { Assumption } from '../engine/assumptions.ts';
import type { Flow } from '../engine/flow.ts';
import { busyWeeks, peopleText, percent } from '../engine/numberWords.ts';
import { rangeAt, sigmaFor } from '../engine/timeRange.ts';
import { personName, stepName } from '../engine/words.ts';
import { type Effect, type Guessed, type Look, mostMoved, type Tried } from './guessMoves.ts';
import type { Queue } from './headQueue.ts';
import { namesOf } from './simDone.ts';
import { spanText, timeText } from './simTime.ts';

// What trying the guesses of a flow says, in words: the mark on one that could change the result, the line beside the headline
// that names the one that moves it most and what it does ("If Assess the pilot led to Decline 7.5% of the time and not 15%,
// ideas would pile up in front of Legal."), and the same for each guess in the list. The words are the flow's own for a case, a
// step, a choice and a person, and the numbers are the ones tried. Pure, so Node can read them.

/** The mark on a guess, in the row of the panel and in the list, when either way of trying it could change the result. */
export const MARK = 'Could change the result';

// `at`: what it is tried at, as a line that has said what it is of already says it
type Said = { lead: string; now: string; was: string; at: string };

// a guess, said as a part of "If ... and not ...": what it is of, what it is tried at and what it was
function saying(flow: Flow, a: Assumption, value: number): Said | undefined {
  switch (a.kind) {
    case 'volume': {
      const now = `${value} a week`;
      return { lead: `${namesOf(flow).many} came in`, now, was: String(a.value.perWeek), at: now };
    }
    case 'busy': {
      const now = `${value} a week`;
      return {
        lead: `${namesOf(flow).many} came in during ${busyWeeks(a.value)}`,
        now,
        was: String(a.value.perWeek),
        at: now,
      };
    }
    case 'takes': {
      const now = timeText(value);
      return { lead: `“${stepName(flow, a.id)}” took`, now, was: timeText(a.value), at: now };
    }
    case 'spread': {
      // tried at `value`, the slowest of 8 in 10 visits over the quickest, around the step's time
      const { from, to } = rangeAt(flow.steps.find(s => s.id === a.id)?.takes ?? 0, sigmaFor(value));
      const now = spanText(from, to);
      return { lead: `“${stepName(flow, a.id)}” took`, now, was: spanText(a.value.from, a.value.to), at: now };
    }
    case 'work': {
      const now = timeText(value);
      const who = personName(flow, flow.steps.find(s => s.id === a.id)?.by ?? '');
      return {
        lead: `“${stepName(flow, a.id)}” kept ${who} busy for`,
        now,
        was: timeText(a.value),
        at: `${now} of work`,
      };
    }
    case 'choice':
      return {
        lead: `“${stepName(flow, a.id)}” led to “${a.choice}”`,
        now: `${percent(value)} of the time`,
        was: percent(a.value),
        at: percent(value),
      };
    case 'handles': {
      const now = `${value} a ${a.value.per}`;
      return { lead: `${personName(flow, a.id)} handled`, now, was: String(a.value.cases), at: now };
    }
    case 'meets': {
      const now = `up to ${value} at a meeting`;
      return { lead: `${personName(flow, a.id)} took`, now, was: String(a.value.upTo), at: now };
    }
    case 'people': {
      const now = peopleText(value);
      return { lead: `${personName(flow, a.id)} had`, now, was: String(a.value.count), at: now };
    }
    case 'nolimit': {
      const now = `${value} a week`;
      return { lead: `${personName(flow, a.id)} handled`, now: `at most ${now}`, was: 'as many as came', at: now };
    }
    case 'field':
      return undefined;
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

const names = (flow: Flow, q: Queue): string => q.people.map(p => personName(flow, p)).join(', then ');

// what the queue would be, as a clause
function queueClause(flow: Flow, q: Queue): string {
  const { many } = namesOf(flow);
  switch (q.kind) {
    case 'grows':
      return `${many} would pile up in front of ${names(flow, q)}`;
    case 'waits':
      return `${many} would wait longest for ${names(flow, q)}`;
    case 'none':
      return 'nothing would pile up';
    default: {
      const unhandled: never = q;
      return unhandled;
    }
  }
}

// what a way of trying a guess does, as a clause: where the queue goes, or else how long half of them take, and that it makes
// no clear difference when the two times read the same, rather than "within 7.4 weeks and not 7.4 weeks"
function does(flow: Flow, base: Look, t: Tried): string {
  if (t.queueMoved) return queueClause(flow, t.look.queue);
  const { many } = namesOf(flow);
  if (base.typical === undefined || t.look.typical === undefined) return 'it would not move the queue';
  const [is, was] = [timeText(t.look.typical), timeText(base.typical)];
  if (is === was) return `it would make no clear difference to how long ${many} take`;
  return `half of the ${many} would be done within ${is} and not ${was}`;
}

/** What the way that moves `effect` most does, with what the guess is tried at: "At 7.5% of the time, ideas would pile up in
 *  front of Legal." None when it was not tried, or the guess has no number. */
export function effectLine(flow: Flow, base: Look, effect: Effect): string | undefined {
  const t = mostMoved(effect);
  const said = t && saying(flow, effect.guess, t.value);
  return t && said ? `At ${said.at}, ${does(flow, base, t)}.` : undefined;
}

/** The line beside the headline: the guess that moves the result most and what it does, or that none moved it when each was
 *  tried lower and higher. None while they are not tried, and when none could be. */
export function matterLine(flow: Flow, guessed: Guessed): string | undefined {
  const [first] = guessed.effects;
  if (!guessed.effects.some(e => e.tried.length > 0)) return undefined;
  const t = first?.matters ? mostMoved(first) : undefined;
  const said = first && t && saying(flow, first.guess, t.value);
  if (!t || !said || !first) return 'None of the guesses changed the result much when tried lower and higher.';
  return `If ${said.lead} ${said.now} and not ${said.was}, ${does(flow, guessed.base, t)}.`;
}

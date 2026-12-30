import type { Assumption } from '../engine/assumptions.ts';
import { bringsIn } from '../engine/entry.ts';
import type { Flow } from '../engine/flow.ts';
import { busyWeeks, peopleText, percent } from '../engine/numberWords.ts';
import { rangeAt, sigmaOf, widened } from '../engine/timeRange.ts';
import { personName, stepName } from '../engine/words.ts';
import { type Effect, type Guessed, type Joint, mostMoved, type Tried } from './guessMoves.ts';
import { andList } from './roleWords.ts';
import { namesOf } from './simDone.ts';
import { spanText, timeText, workScale } from './simTime.ts';
import { workedIn } from './workedWords.ts';

// What trying the guesses of a flow says, in words: the mark on one that could change the result, the line beside the headline
// that names the one that moves it most and what it does ("If Assess the pilot led to Decline 7.5% of the time and not 15%,
// ideas would pile up in front of Legal."), and the same for each guess in the list. The words are the flow's own for a case, a
// step, a choice and a person, and the numbers are the ones tried. Pure, so Node can read them.

/** The mark on a guess, in the row of the panel and in the list, when either way of trying it could change the result. */
export const MARK = 'Could change the result';

// `at`: what it is tried at, as a line that has said what it is of already says it
type Said = { lead: string; now: string; was: string; at: string };

// a guess, said as a part of "If ... and not ...": what it is of, what it is tried at and what it was. `timed`: the time a
// step is tried at in the same flow, since a whole step holds its role for half of the hours they work in whatever time that
// flow gives it
function saying(flow: Flow, a: Assumption, value: number, timed?: ReadonlyMap<string, number>): Said | undefined {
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
    case 'inProgress':
      return {
        lead: `${namesOf(flow).many} in progress as it starts numbered`,
        now: String(value),
        was: String(a.value.count),
        at: `${value} in progress`,
      };
    case 'takes': {
      const now = timeText(value);
      return { lead: `“${stepName(flow, a.id)}” took`, now, was: timeText(a.value), at: now };
    }
    case 'spread': {
      // tried at `value`, the slowest of 8 in 10 visits over the quickest, both sides of the step's time scaled alike
      const step = flow.steps.find(s => s.id === a.id);
      const { from, to } = step ? rangeAt(step.takes, widened(sigmaOf(step), value)) : { from: 0, to: 0 };
      const now = spanText(from, to);
      return { lead: `“${stepName(flow, a.id)}” took`, now, was: spanText(a.value.from, a.value.to), at: now };
    }
    case 'work': {
      const who = personName(flow, flow.steps.find(s => s.id === a.id)?.by ?? '');
      if (a.whole) {
        const half = `half of ${workedIn(flow, a.id, timed?.get(a.id) ?? a.value).shareOf}`;
        return { lead: `“${stepName(flow, a.id)}” kept ${who} busy for`, now: half, was: 'all of it', at: half };
      }
      const scale = workScale(flow, a.id);
      const now = timeText(value, undefined, scale);
      return {
        lead: `“${stepName(flow, a.id)}” kept ${who} busy for`,
        now,
        was: timeText(a.value, undefined, scale),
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
      const now = peopleText(value);
      const first = bringsIn(flow) !== undefined && flow.steps[0]?.by === a.id;
      return {
        lead: `${personName(flow, a.id)} were`,
        now,
        was: `free for every ${namesOf(flow).one} at once${first ? ', at any hour' : ''}`,
        at: now,
      };
    }
    case 'hours': {
      const [one] = a.people;
      const now = `${value} hours a day`;
      const who = a.people.length === 1 && one !== undefined ? personName(flow, one) : 'people';
      return { lead: `${who} worked`, now, was: String(a.value.to - a.value.from), at: now };
    }
    case 'arrive': {
      const was = a.who === undefined ? 'in the office day' : `in ${personName(flow, a.who)}’s hours`;
      return { lead: `${namesOf(flow).many} came in`, now: 'at any hour', was, at: 'any hour' };
    }
    case 'field':
      return undefined;
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

// people by name, "Legal and Governance board", or with `or`
const named = (flow: Flow, people: string[], or = false): string => {
  const all = people.map(p => personName(flow, p));
  return or && all.length > 1 ? `${all.slice(0, -1).join(', ')} or ${all.at(-1)}` : andList(all);
};

// what a way does to the lines that keep growing, as a clause: those it would start and those it would stop
function linesClause(flow: Flow, t: Tried): string {
  const { many } = namesOf(flow);
  const [started, stopped] = [named(flow, t.started), named(flow, t.stopped, true)];
  if (t.stopped.length === 0) {
    const also = t.queue.people.length > t.started.length ? 'also ' : '';
    return `${many} would ${also}pile up in front of ${started}`;
  }
  if (t.started.length === 0) return `${many} would no longer pile up in front of ${stopped}`;
  return `${many} would pile up in front of ${started}, and no longer in front of ${stopped}`;
}

// what a way of trying a guess does, as a clause: the lines it starts or stops growing, or else how much longer or less a
// typical case takes in the middle pair of runs when the pairs say it is clearly slower or faster, or that it makes no clear
// difference
function does(flow: Flow, t: Tried): string {
  if (t.queueMoved) return linesClause(flow, t);
  const { one, many } = namesOf(flow);
  if (t.saved === undefined || (t.sure !== 'faster' && t.sure !== 'slower'))
    return `it would make no clear difference to how long ${many} take`;
  return `a typical ${one} would take ${timeText(Math.abs(t.saved))} ${t.saved > 0 ? 'less' : 'longer'}`;
}

/** What the way that moves `effect` most does, with what the guess is tried at: "At 7.5% of the time, ideas would pile up in
 *  front of Legal." None when it was not tried, or the guess has no number. */
export function effectLine(flow: Flow, effect: Effect): string | undefined {
  const w = mostMoved(effect);
  const said = w && saying(flow, effect.guess, w.value);
  return w && said ? `At ${said.at}, ${does(flow, w.tried)}.` : undefined;
}

const COUNT = ['', 'one', 'two', 'three', 'four', 'five'];

/** What the biggest guesses tried together are called: "The three biggest guesses together, at their slower ends". */
export const jointName = (joint: Joint): string =>
  `The ${COUNT[joint.ways.length] ?? joint.ways.length} biggest guesses together, at their ${joint.side} ends`;

/** What trying the biggest guesses together did, with what each was set to: "If “Detail” took 4 days and Legal handled 1 a
 *  week, a typical idea would take 2.4 weeks longer." */
export function jointLine(flow: Flow, joint: Joint): string {
  const timed = new Map<string, number>();
  for (const w of joint.ways) if (w.guess.kind === 'takes') timed.set(w.guess.id, w.value);
  const set = joint.ways.flatMap(w => {
    const said = saying(flow, w.guess, w.value, timed);
    return said ? [`${said.lead} ${said.now}`] : [];
  });
  return `If ${andList(set)}, ${does(flow, joint.tried)}.`;
}

/** What the list says of a flow with more guesses than are tried on all the runs: "Only the 12 guesses that moved the result
 *  most in the first 20 runs were tried on all 100." None when every guess was. */
export const capLine = ({ cap }: Guessed): string | undefined =>
  cap &&
  `Only the ${cap.kept} guesses that moved the result most in the first ${cap.firstRuns} runs were tried on all ${cap.allRuns}.`;

// the guesses none of which changed the result: all of them, or the biggest of a flow with more than are tried on all runs
const noneOf = ({ cap }: Guessed): string => (cap ? `None of the ${cap.kept} biggest guesses` : 'None of the guesses');

/** That none of the guesses changed the result much, alone, or alone or together when the biggest were tried together. */
export const noneLine = (g: Guessed): string =>
  g.together.length > 0
    ? `${noneOf(g)} changed the result much when tried lower and higher, alone or the biggest together.`
    : `${noneOf(g)} changed the result much when tried lower and higher.`;

/** The line beside the headline: the guess that moves the result most and what it does; else, when only the biggest together
 *  could change it, that; or that none moved it. None while they are not tried, and when none could be. */
export function matterLine(flow: Flow, guessed: Guessed): string | undefined {
  const [first] = guessed.effects;
  if (!guessed.effects.some(e => e.tried.length > 0)) return undefined;
  const w = first?.matters ? mostMoved(first) : undefined;
  const said = first && w && saying(flow, first.guess, w.value);
  if (w && said) return `If ${said.lead} ${said.now} and not ${said.was}, ${does(flow, w.tried)}.`;
  const joint = guessed.together.find(j => j.matters);
  if (joint) return `No guess alone changed the result much, but together they could. ${jointLine(flow, joint)}`;
  return noneLine(guessed);
}

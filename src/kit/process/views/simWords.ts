import { assumptions } from '../engine/assumptions.ts';
import type { Flow } from '../engine/flow.ts';
import { type Over, spreadOf } from '../engine/overRuns.ts';
import type { CaseResult, Queue } from '../engine/simulate.ts';
import { casesOf } from '../engine/volume.ts';
import { personName } from '../engine/words.ts';
import { waitsFor, waitsForDay } from './headQueue.ts';
import { andList } from './roleWords.ts';
import { capital, type Done, leftOutWords, madeOf, namesOf } from './simDone.ts';
import { growing } from './simLines.ts';
import { percentText, quantity, timeText } from './simTime.ts';

// What Simulate says first: the headline and the line under it, in the flow's own words for a case and its people's names,
// the count of cases and runs in this model with what a range is, alone or with columns side by side, and what it says instead
// when there is nothing to run. Pure, so Node can read it.

// a whole number or one place of decimals: 3, and 3.9
const figure = (n: number): number => Math.round(n * 10) / 10;
const withArticle = (word: string): string => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;
const weeksOf = (flow: Flow): string => quantity(flow.volume?.weeks ?? 0, 'weeks');

export type Say = { headline: string; line: string; count: string };

/** Where each view says once that its runs are of this model, so that every range of runs in it ("8 in 10 runs") is of them
 *  and not a forecast of the process. A count of the runs something happened in says "of this model" itself. */
const MODEL = 'in this model';

/** What a range on the page is, said once in each view after the count of runs: luck between them, and not how sure the
 *  numbers are, which the line on guesses says. */
export const LUCK = 'Each range is where 8 in 10 of these runs fall, so it shows luck, not how sure the numbers are.';

/** The headline and the line under it, from what the runs say together:
 *  - someone's line keeps growing: that first, one person or several in the order a case meets them, with how many reach each
 *    and how many they handle, or for a role with people how busy they are and how many they get through, and that these
 *    times are for the weeks of cases there are
 *  - none does, but a typical case spends a tenth of its time or more waiting for one person once they could begin: who, and how
 *    long
 *  - otherwise nothing piles up, and with nobody having a limit it says what to write on the board; with someone's day to wait
 *    for a tenth of a typical case's time or more, which more people wouldn't shorten, it says how long; when only the whole
 *    wait for someone is that, how long it is in all and in each of its two parts
 *  - with nobody's line growing and cases in progress as the runs began, that those are being worked off, when they are. */
export function sayOf(done: Done): Say {
  const { flow, results, over } = done;
  const { one, many } = namesOf(flow);
  const made = madeOf(done);
  const count = `${made.range} made-up ${made.plural ? many : one} over ${weeksOf(flow)}, run ${results.length} times ${MODEL} with different luck${leftOutWords(done)}. ${LUCK}`;
  const grows = growing(flow, over);
  const run = results[over.middleRun ?? 0];
  if (grows.length > 0) {
    const names = grows.map(p => personName(flow, p));
    const sentences = grows.flatMap(person => {
      const q = run?.queues.find(x => x.person === person);
      return q ? [growsWords(flow, over, q, many)] : [];
    });
    return {
      headline: `${capital(many)} pile up in front of ${names.join(', then ')}`,
      line: `${sentences.join(' ')} The longer ${many} keep coming, the longer they wait, so these times are for ${weeksOf(flow)} of them.${guessedWork(flow, grows)}`,
      count,
    };
  }
  const waits = waitsFor(flow, over);
  if (waits) {
    const name = personName(flow, waits.person);
    const [reaches, guessed] = [`${capital(withArticle(one))} that reaches ${name}`, guessedWork(flow, [waits.person])];
    return {
      headline: `${capital(many)} wait longest for ${name}`,
      line: `${reaches} waits ${timeText(waits.wait)} on average ${waitFor(flow, waits.person, name)}, a tenth or more of what a typical ${one} takes.${guessed}${workedOffWords(done)}`,
      count,
    };
  }
  return {
    headline: 'Nothing piles up',
    line:
      over.people.length === 0
        ? `Nobody has a limit, so nothing waits.${suggestion(flow)}`
        : `No line keeps growing, and no one’s line holds up a typical ${one} for a tenth of its time.${dayWords(flow, over, one)}${workedOffWords(done)}`,
    count,
  };
}

// that the people the headline names are held for all of a step that doesn't say how much of it is work, which is a guess:
// "All of “Legal review” counts as Legal’s work, which is a guess." Nothing when none of their steps is.
function guessedWork(flow: Flow, people: readonly string[]): string {
  const steps = assumptions(flow).flatMap(a => {
    const step = a.kind === 'work' && a.whole && a.guess ? flow.steps.find(s => s.id === a.id) : undefined;
    return step && people.includes(step.by) ? [step] : [];
  });
  if (steps.length === 0) return '';
  const who = andList([...new Set(steps.map(s => personName(flow, s.by)))].map(n => `${n}’s`));
  const names = andList(steps.map(s => `“${s.name}”`));
  return steps.length === 1
    ? ` All of ${names} counts as ${who} work, which is a guess.`
    : ` All of ${names} count as ${who} work, which are guesses.`;
}

// what to write on the board for a flow where nobody has a limit, naming the first person a case meets whose having none is a
// guess, since they do a step on the main path that takes time, else the first who does any step that takes time; nothing
// when nobody does, since then nothing could wait
function suggestion(flow: Flow): string {
  const guessed = assumptions(flow)
    .flatMap(a => (a.kind === 'nolimit' && a.guess ? [a.id] : []))
    .at(0);
  const timed = flow.people.find(p => !p.system && flow.steps.some(s => s.by === p.id && s.takes > 0))?.id;
  const id = guessed ?? timed;
  return id === undefined ? '' : ` Say how many people do the work, such as ${personName(flow, id)} has 2 people.`;
}

// what the hours a case waits for a person are counted from: for a role that meets they are all of them, since it begins a case
// only at a meeting and meeting more often is what shortens them, and for any other they are from when the person could begin,
// since the hours before are for their day, which more people wouldn't shorten
function waitFor(flow: Flow, person: string, name: string): string {
  return flow.people.find(p => p.id === person)?.meets === undefined ? `once ${name} could begin` : 'before it starts';
}

// a sentence for the hours a typical case waits for a person that the headline names no one for, since not enough of them are
// after the person could begin: the hours for their day to begin, which more people wouldn't shorten, said alone when those are
// a tenth of a typical case or more, since the hours after are then too few to say. Only when neither part is a tenth, but the
// whole wait is, it says how long that is in all and both parts, so that it does not disagree with where the time goes.
function dayWords(flow: Flow, over: Over, one: string): string {
  const held = waitsForDay(flow, over);
  if (!held) return '';
  const name = personName(flow, held.person);
  const reaches = ` ${capital(withArticle(one))} that reaches ${name} waits`;
  const begins = `for ${name}’s day to begin, which more people wouldn’t shorten`;
  switch (held.kind) {
    case 'day':
      return `${reaches} ${timeText(held.day)} on average ${begins}.`;
    case 'whole': {
      const [wait, day, line] = [held.wait, held.day, held.line].map(h => timeText(h));
      return `${reaches} ${wait} on average: ${day} ${begins}, and ${line} once ${name} could begin.`;
    }
    default: {
      const unhandled: never = held;
      return unhandled;
    }
  }
}

// that the cases in progress as the runs began are a backlog being worked off, so that the long waits it makes don't read as a
// line that grows: in at least 8 of 10 runs, the share every range here is of, fewer are in progress at the end of the last week
// than began. A right count is passed in about half of them. Nothing when none were in progress, or when nobody has a limit,
// since then no case waits behind them.
function workedOffWords({ flow, results, over }: Done): string {
  const { volume } = flow;
  const began = volume?.inProgress?.count;
  if (!volume || began === undefined || over.people.length === 0) return '';
  // the end of week k is the Sunday midnight before hour 168k, the clock starting on a Monday
  const end = volume.weeks * 168 - 9;
  const open = (k: CaseResult) => k.start <= end && (k.hours === undefined || k.start + k.hours > end);
  const held = results.map(r => [...(r.leftOut ?? []), ...r.cases].filter(open).length);
  if (held.filter(n => n < began).length * 10 < held.length * 8) return '';
  const { one, many } = namesOf(flow);
  const start = `${began === 1 ? `1 ${one} was` : `About ${began} ${many} were`} in progress at the start`;
  const left = spreadOf(held)?.middle ?? 0;
  return left === 0
    ? ` ${start} and none at the end of week ${volume.weeks}, so that backlog gets worked off.`
    : ` ${start} and about ${left} at the end of week ${volume.weeks}, so that backlog is being worked off.`;
}

// what a role whose line keeps growing gets and can take, in words that fit what limits it
function growsWords(flow: Flow, over: Over, q: Queue, many: string): string {
  const name = personName(flow, q.person);
  const [reach, take] = [figure(q.reachedPerWeek), figure(q.canTakePerWeek)];
  if (q.people === undefined) return `${name} gets about ${reach} ${many} a week and handles ${take}.`;
  const busy = over.people.find(p => p.person === q.person)?.busy?.middle;
  const how = busy === undefined ? 'busy' : `busy ${percentText(busy)} of the time`;
  const who = q.people === 1 ? `${name} is` : `${name}’s ${q.people} people are`;
  return `${who} ${how}: about ${reach} ${many} a week reach them, and they get through about ${take}.`;
}

/** The line under the headline while columns are set side by side (`columns`, the first the process as it is now, `now`):
 *  the made-up cases every column meets, or how many each meets when an earlier version makes another number, and what a
 *  range is. */
export function countAgainst(now: Done, columns: { name: string; done: Done | undefined }[]): string {
  const { one, many } = namesOf(now.flow);
  const made = madeOf(now);
  const cases = `${made.range} made-up ${made.plural ? many : one} over ${weeksOf(now.flow)}`;
  const runs = now.results.length;
  // an earlier version can have another number of cases, and then the two don't meet the same ones
  const counts = (d: Done) => d.results.map(r => `${r.leftOut?.length ?? 0}+${r.cases.length}`).join();
  const others = columns.flatMap(c => {
    const d = c.done;
    return d && d.over.made.high > 0 && counts(d) !== counts(now) ? [`${madeOf(d).range} in “${c.name}”`] : [];
  });
  return others.length === 0
    ? `Every column meets the same ${cases}, run ${runs} times ${MODEL} with the same luck, so the difference is the change${leftOutWords(now)}. ${LUCK}`
    : `${cases}, and ${andList(others)}, each run ${runs} times ${MODEL}${leftOutWords(now)}. Some of the difference is how many come in. ${LUCK}`;
}

export type Empty = { headline: string; line: string };

/** What Simulate says when there is nothing to run: no volume, or a volume that makes no case. None when there are cases. */
export function emptyOf(flow: Flow): Empty | undefined {
  const { volume } = flow;
  if (volume === undefined)
    return {
      headline: 'Simulate needs to know how many come in',
      line: 'Write it on a card, such as 6 cases a week, and build again.',
    };
  if (casesOf(volume) > 0) return undefined;
  const { one, many } = namesOf(flow);
  return {
    headline: `Fewer than one ${one} comes in`,
    line: `${volume.perWeek} ${many} a week for ${weeksOf(flow)} makes fewer than one on average. Write a bigger number on a card, such as 6 ${many} a week, and build again.`,
  };
}

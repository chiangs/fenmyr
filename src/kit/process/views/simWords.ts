import type { Flow } from '../engine/flow.ts';
import { startedBy } from '../engine/volume.ts';
import { personName } from '../engine/words.ts';
import { capital, type Done, namesOf } from './simDone.ts';
import { growing, longestWait } from './simLines.ts';
import { quantity, timeText } from './simTime.ts';

// What Simulate says first: the headline and the line under it, in the flow's own words for a case and its people's names,
// the count of cases and runs, and what it says instead when there is nothing to run. Pure, so Node can read it.

// a whole number or one place of decimals: 3, and 3.9
const figure = (n: number): number => Math.round(n * 10) / 10;
const withArticle = (word: string): string => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;
const weeksOf = (flow: Flow): string => quantity(flow.volume?.weeks ?? 0, 'weeks');

export type Say = { headline: string; line: string; count: string };

/** The headline and the line under it, from what the runs say together:
 *  - someone's line keeps growing: that first, one person or several in the order a case meets them, with how many reach each
 *    and how many they handle, and that these times are for the weeks of cases there are
 *  - none does, but a typical case spends a tenth of its time or more waiting for one person: who, and how long
 *  - otherwise nothing piles up, and with nobody having a limit it says what to write on the board. */
export function sayOf(done: Done): Say {
  const { flow, results, over } = done;
  const { one, many } = namesOf(flow);
  const made = results[0]?.cases.length ?? 0;
  const count = `${made} made-up ${made === 1 ? one : many} over ${weeksOf(flow)}, run ${results.length} times with different luck.`;
  const grows = growing(flow, over);
  const run = results[over.middleRun ?? 0];
  if (grows.length > 0) {
    const names = grows.map(p => personName(flow, p));
    const sentences = grows.flatMap(person => {
      const q = run?.queues.find(x => x.person === person);
      return q
        ? [
            `About ${figure(q.reachedPerWeek)} ${many} a week reach ${personName(flow, person)}, and it handles ${figure(q.canTakePerWeek)}.`,
          ]
        : [];
    });
    return {
      headline: `${capital(many)} pile up in front of ${names.join(', then ')}`,
      line: `${sentences.join(' ')} The longer ${many} keep coming, the longer they wait, so these times are for ${weeksOf(flow)} of them.`,
      count,
    };
  }
  const longest = longestWait(flow, over);
  const wait = over.people.find(p => p.person === longest)?.wait?.middle;
  const typical = over.finished.typical?.middle;
  if (longest !== undefined && wait !== undefined && typical !== undefined && wait * 10 >= typical)
    return {
      headline: `${capital(many)} wait longest for ${personName(flow, longest)}`,
      line: `${capital(withArticle(one))} that reaches ${personName(flow, longest)} waits ${timeText(wait)} on average before it starts, a tenth or more of what a typical ${one} takes.`,
      count,
    };
  const who = flow.people.find(p => !p.system && flow.steps.some(s => s.by === p.id))?.name ?? 'Legal';
  return {
    headline: 'Nothing piles up',
    line:
      over.people.length === 0
        ? `Nobody has a limit, so nothing waits. Say what each person can handle, such as ${who} handles 3 a week.`
        : `No line keeps growing, and no one holds up a typical ${one} for a tenth of its time.`,
    count,
  };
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
  if (startedBy(volume.perWeek, volume.weeks) > 0) return undefined;
  const { many } = namesOf(flow);
  return {
    headline: `No ${many} would come in`,
    line: `${volume.perWeek} ${many} a week for ${weeksOf(flow)} makes none. Write a bigger number on a card, such as 6 ${many} a week, and build again.`,
  };
}

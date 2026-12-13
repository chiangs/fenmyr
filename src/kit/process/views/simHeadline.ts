import type { Flow } from '../engine/flow.ts';
import { personName } from '../engine/words.ts';
import { andList } from './roleWords.ts';
import type { Judged } from './simColumns.ts';
import { capital, namesOf } from './simDone.ts';
import { timeText } from './simTime.ts';

// What Simulate says first while changes are tried: what the best change does to the queue, from the runs. The best is the
// change that is clearly faster (in more than 6 in 10 pairs of runs) with the shortest typical time, among the changes made on
// their own, or the changes all together when there is none on its own. A change that moves a queue says where to, wherever it
// is named, so every other such change is named first. Where no change is clearly faster, the headline says which is clearly
// slower, or that none makes a clear difference, and never says a change helps on figures that don't carry it. Pure, so Node can
// read it.

const quoted = (name: string): string => `“${name}”`;

const times = (one: string, is: number | undefined, was: number | undefined): string =>
  is === undefined || was === undefined ? '' : ` A typical ${one} takes ${timeText(is)}, not ${timeText(was)}.`;

export type Headline = { text: string; best?: string };

/** The headline for the changes `judged` against the process as it is now, `nowTypical` being how long a typical case takes
 *  there, for the end the figures are for; and the column it is about when it says that one is clearly faster. */
export function headlineOf(flow: Flow, nowTypical: number | undefined, judged: Judged[]): Headline {
  const { one, many } = namesOf(flow);
  const where = (people: string[]): string => andList(people.map(p => personName(flow, p)));
  const own = judged.filter(j => j.variant.kind === 'own');
  const pool = own.length > 0 ? own : judged.filter(j => j.variant.kind === 'all');

  const [earlier] = judged;
  if (pool.length === 0 && earlier) {
    const name = quoted(earlier.variant.name);
    // it is the process now that is said to be faster or slower, so the other way round from the column
    const how = { faster: 'Slower', slower: 'Faster', same: '', unknown: '' }[earlier.sure.kind];
    return {
      text:
        how === ''
          ? `No clear difference between now and ${name} in how long ${many} take.`
          : `${how} now than in ${name}.${times(one, nowTypical, earlier.typical)}`,
    };
  }

  const sorted = (kind: 'faster' | 'slower') =>
    pool
      .filter(j => j.sure.kind === kind && j.typical !== undefined)
      .toSorted((a, b) => (a.typical ?? 0) - (b.typical ?? 0));
  const best = sorted('faster')[0];
  const shown = best ?? sorted('slower').at(-1);
  const moves = (j: Judged): string =>
    j.effect.kind === 'moved' ? `${quoted(j.variant.name)} moves the queue to ${where(j.effect.to)}.` : '';
  const before = pool.filter(j => j !== shown && j.effect.kind === 'moved').map(moves);
  if (!shown) {
    const [only, ...more] = pool;
    const who = more.length > 0 || !only ? 'None of these changes makes a' : `${quoted(only.variant.name)} makes no`;
    const none = `${before.length > 0 && more.length === 0 ? 'It makes no' : who} clear difference to how long ${many} take.`;
    return { text: [...before, none].join(' ') };
  }

  const name = quoted(shown.variant.name);
  const faster = shown === best;
  const { effect } = shown;
  const time = times(one, shown.typical, nowTypical);
  let last = `${name} makes ${many} ${faster ? 'faster' : 'slower'}.${time}`;
  if (effect.kind === 'moved')
    last = faster ? moves(shown) : `${name} makes ${many} slower, and moves the queue to ${where(effect.to)}.`;
  else if (effect.kind === 'worse')
    last = faster
      ? `${name} is faster, but the queue in front of ${where(effect.to)} is longer.`
      : `${name} makes it worse. ${capital(many)} take longer, and the queue in front of ${where(effect.to)} is longer.`;
  else if (faster && effect.kind !== 'none')
    last = `${name} ${effect.kind === 'gone' ? 'removes' : 'shortens'} ${before.length > 0 ? 'it' : 'the queue'}.`;
  return { text: [...before, last].join(' '), ...(best ? { best: best.variant.id } : {}) };
}

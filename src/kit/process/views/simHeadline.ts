import type { Flow } from '../engine/flow.ts';
import type { Spread } from '../engine/overRuns.ts';
import { personName } from '../engine/words.ts';
import { andList } from './roleWords.ts';
import type { Judged } from './simColumns.ts';
import { capital, namesOf } from './simDone.ts';
import type { Sure, TailSure } from './simPaired.ts';
import { rangeText, timeText, type Unit, unitFor } from './simTime.ts';

// What Simulate says first while changes are tried: what the best change does to the queue, from the runs. The best is the
// change that is clearly faster (simPaired.ts) with the shortest typical time, among the changes made on their own, or the
// changes all together when there is none on its own. Failing that, it is the change that is clearly faster for the slowest
// tenth with the shortest time there, when its typical case is not clearly slower; and a change whose typical case and slowest
// tenth go opposite ways says so. A change that moves a queue says where to, wherever it is named, so every
// other such change is named first. Where no change is clearly faster, the headline says which is clearly slower, for a typical
// case or else for the slowest tenth, or that none makes a clear difference, and never says a change helps on figures that
// don't carry it. It says how much the change saves or adds over the pairs of runs, and when it picked the best of several,
// how many there were, since the fastest of several is the one luck flattered most as well. An earlier version compared with
// is judged the same way, on a typical case and then on the slowest tenth. Pure, so Node can read it.

const quoted = (name: string): string => `“${name}”`;

// a time over the runs, the range 8 in 10 runs fall in, in the unit its middle reads best in
const rangeOf = (t: Spread): string => rangeText(t.low, t.high, unitFor(t.middle));

// how long a typical case takes on one side and the other: the ranges first, so no one figure is read as the answer, then the
// middle runs. A sentence of its own, so what else the headline says of the change goes before it. A pair that reads the same
// on both sides says nothing, rather than "takes 7.4 weeks, not 7.4 weeks".
function times(one: string, is: Spread | undefined, was: Spread | undefined): string[] {
  if (is === undefined || was === undefined) return [];
  const [range, rangeWas, middle, middleWas] = [rangeOf(is), rangeOf(was), timeText(is.middle), timeText(was.middle)];
  return [
    ...(range === rangeWas ? [] : [`A typical ${one} takes ${range}, not ${rangeWas}.`]),
    ...(middle === middleWas ? [] : [`In the middle run it takes ${middle}, not ${middleWas}.`]),
  ];
}

// a number of hours saved or added, in `unit`, with no sign
const amount = (hours: number, unit: Unit): string => timeText(Math.abs(hours), unit);

// how much a change saves a typical case over the pairs of runs, as a sentence: "It saves 2 to 4 days in 8 in 10 runs.", "It
// adds 2 to 4 days in 8 in 10 runs.", or both ways when the range runs from one to the other. `who` is what saves it, and
// `tenth` says it is the slowest tenth that it saves it for: "It saves the slowest tenth 2 to 4 days in 8 in 10 runs."
function savingText(saved: Spread, who = 'It', tenth = false): string {
  const unit = unitFor(Math.abs(saved.middle));
  const { low, high } = saved;
  const what = tenth ? 'the slowest tenth ' : '';
  if (low >= 0) return `${who} saves ${what}${rangeText(low, high, unit)} in 8 in 10 runs.`;
  if (high <= 0) return `${who} adds ${what}${rangeText(-high, -low, unit)} in 8 in 10 runs.`;
  const of = tenth ? ' for the slowest tenth' : '';
  return `In 8 in 10 runs the difference${of} is between ${amount(low, unit)} longer and ${amount(high, unit)} shorter.`;
}

// by how much, in 8 in 10 runs, the slowest tenth went the way `kind` says, for a sentence that has said it already; nothing when
// the range runs from one way to the other, which no one amount says
function byHow(saved: Spread | undefined, kind: 'faster' | 'slower'): string {
  if (!saved) return '';
  const unit = unitFor(Math.abs(saved.middle));
  if (kind === 'faster' && saved.low >= 0) return `, by ${rangeText(saved.low, saved.high, unit)} in 8 in 10 runs`;
  if (kind === 'slower' && saved.high <= 0) return `, by ${rangeText(-saved.high, -saved.low, unit)} in 8 in 10 runs`;
  return '';
}

// that the slowest tenth and a typical case go opposite ways, which "faster" or "slower" alone would hide: faster for a typical
// case and slower for the slowest tenth, or the other way round. Nothing when they go the same way. `who` opens the sentence.
function tradeOff(who: string, many: string, sure: Sure['kind'], tail: TailSure, saved: Spread | undefined): string {
  if (sure === 'faster' && tail.kind === 'slower')
    return `${who} of ${many} take longer, in ${tail.of}${byHow(saved, 'slower')}.`;
  if (sure === 'slower' && tail.kind === 'faster')
    return `${who} of ${many} are faster, in ${tail.of}${byHow(saved, 'faster')}.`;
  return '';
}

// that the best was picked from several changes: "It is the fastest of 3 changes tried.", or by its name when the
// sentence before names another change or ends on the queue ("“Low risk route” removes it."), where "It" could be either; for a
// change that is the best only for the slowest tenth, "It cuts the slowest tenth most of 3 changes tried."
function ofSeveral(name: string, before: string, tried: number, apart: boolean, tenth: boolean): string {
  if (tried < 2) return '';
  const changes = `${tried} changes tried${apart ? ' on their own' : ''}`;
  const alone = before.startsWith(name) && before.split('“').length === 2 && !before.endsWith(' it.');
  const who = alone ? 'It' : name;
  if (tenth) return `${who} cuts the slowest tenth ${tried === 2 ? 'more' : 'most'} of ${changes}.`;
  return `${who} is the ${tried === 2 ? 'faster' : 'fastest'} of ${changes}.`;
}

// the process as it is now said the other way round from a column of an earlier version, which says how that one does against it
const turn = { faster: 'slower', slower: 'faster', same: 'same', unknown: 'unknown' } as const;
const turned = (s: Spread | undefined): Spread | undefined => s && { low: -s.high, middle: -s.middle, high: -s.low };

// An earlier version compared with, and no change tried, said as a change is: on a typical case, with how much now saves or adds
// over the pairs of runs, then, when that is no clear difference, on the slowest tenth, and else no clear difference. The pairs are
// of the earlier version against now, so what it saves is what now adds.
function againstEarlier(earlier: Judged, nowTypical: Spread | undefined, one: string, many: string): string {
  const name = quoted(earlier.variant.name);
  const [sure, tail] = [turn[earlier.sure.kind], { ...earlier.tail, kind: turn[earlier.tail.kind] }];
  const [saved, tailSaved] = [turned(earlier.saved), turned(earlier.tailSaved)];
  if (sure === 'faster' || sure === 'slower')
    return [
      `${capital(sure)} now than in ${name}.`,
      ...(saved ? [savingText(saved, 'The process as it is now')] : []),
      ...times(one, nowTypical, earlier.typical),
      tradeOff('Now the slowest tenth', many, sure, tail, tailSaved),
    ]
      .filter(x => x !== '')
      .join(' ');
  if (tail.kind === 'faster' || tail.kind === 'slower')
    return [
      `The slowest tenth of ${many} is ${tail.kind} now than in ${name}, and a typical ${one} is not clearly ${turn[tail.kind]}.`,
      ...(tailSaved ? [savingText(tailSaved, 'The process as it is now', true)] : []),
    ].join(' ');
  return `No clear difference between now and ${name} in how long ${many} take.`;
}

export type Headline = { text: string; best?: string };

/** The headline for the changes `judged` against the process as it is now, `nowTypical` being how long a typical case takes
 *  there over its runs, for the end the figures are for; and the column it is about when it says that one is clearly faster.
 *  It is sentences: which change, and what it does, then how long a typical case takes, when that is what it says. */
export function headlineOf(flow: Flow, nowTypical: Spread | undefined, judged: Judged[]): Headline {
  const { one, many } = namesOf(flow);
  const where = (people: string[]): string => andList(people.map(p => personName(flow, p)));
  const own = judged.filter(j => j.variant.kind === 'own');
  const pool = own.length > 0 ? own : judged.filter(j => j.variant.kind === 'all');

  const [earlier] = judged;
  if (pool.length === 0 && earlier) return { text: againstEarlier(earlier, nowTypical, one, many) };

  const sorted = (kind: 'faster' | 'slower') =>
    pool
      .filter(j => j.sure.kind === kind && j.typical !== undefined)
      .toSorted((a, b) => (a.typical?.middle ?? 0) - (b.typical?.middle ?? 0));
  // failing a clearly faster typical case, a change that is clearly faster for the slowest tenth, whose typical case is not
  // clearly slower, and the one with the shortest slowest tenth of them; and, failing a clearly slower typical case, the change
  // that is clearly slower for the slowest tenth, whose typical case is not clearly faster, with the longest
  const tails = (kind: 'faster' | 'slower') =>
    pool
      .filter(j => j.tail.kind === kind && j.sure.kind !== turn[kind] && j.slowTenth !== undefined)
      .toSorted((a, b) => (a.slowTenth?.middle ?? 0) - (b.slowTenth?.middle ?? 0));
  const [typicalBest, tenthBest] = [sorted('faster')[0], tails('faster')[0]];
  const [typicalWorst, tenthWorst] = [sorted('slower').at(-1), tails('slower').at(-1)];
  const best = typicalBest ?? tenthBest;
  const shown = best ?? typicalWorst ?? tenthWorst;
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
  // it is the slowest tenth that says it, and a typical case is not clearly otherwise
  const tenth = shown !== typicalBest && shown !== typicalWorst;
  const makes = `${name} makes ${tenth ? `the slowest tenth of ${many}` : many} ${faster ? 'faster' : 'slower'}`;
  const { effect } = shown;
  // what it does to the queue, when it does something to one that says enough; else faster or slower, and the times
  const queue =
    effect.kind === 'moved'
      ? faster
        ? moves(shown)
        : `${makes}, and moves the queue to ${where(effect.to)}.`
      : effect.kind === 'worse'
        ? faster
          ? `${tenth ? makes : `${name} is faster`}, but the queue in front of ${where(effect.to)} is longer.`
          : `${name} makes it worse. ${tenth ? `The slowest tenth of ${many}` : capital(many)} take longer, and the queue in front of ${where(effect.to)} is longer.`
        : faster && effect.kind !== 'none'
          ? `${name} ${effect.kind === 'gone' ? 'removes' : 'shortens'} ${before.length > 0 ? 'it' : 'the queue'}.`
          : '';
  const noClearer = `${makes}, and a typical ${one} is not clearly ${faster ? 'slower' : 'faster'}.`;
  const first = queue || (tenth ? noClearer : `${makes}.`);
  const told = queue || tenth ? [] : times(one, shown.typical, nowTypical);
  // the changes that could only be made together, which the column of all of them lists
  const apart = judged.some(j => j.variant.kind === 'all' && j.variant.apart.length > 0);
  const several = faster && shown.variant.kind === 'own' ? ofSeveral(name, first, pool.length, apart, tenth) : '';
  const savedBy = tenth ? shown.tailSaved : shown.saved;
  const saving = savedBy ? savingText(savedBy, 'It', tenth) : '';
  const trade = tradeOff('Its slowest tenth', many, shown.sure.kind, shown.tail, shown.tailSaved);
  // the slowest tenth's saving comes straight after what it is the saving of, and then how many changes it was picked from; a
  // trade-off comes after what a typical case does, so the sentences about it stay together
  const last = (tenth ? [first, saving, several] : [first, several, saving, ...told, trade]).filter(x => x !== '');
  return { text: [...before, ...last].join(' '), ...(best ? { best: best.variant.id } : {}) };
}

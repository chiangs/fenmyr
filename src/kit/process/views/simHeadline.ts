import type { Flow } from '../engine/flow.ts';
import type { Spread } from '../engine/overRuns.ts';
import { personName } from '../engine/words.ts';
import { andList } from './roleWords.ts';
import type { Judged } from './simColumns.ts';
import { capital, namesOf } from './simDone.ts';
import { rangeText, timeText, type Unit, unitFor } from './simTime.ts';

// What Simulate says first while changes are tried: what the best change does to the queue, from the runs. The best is the
// change that is clearly faster (simPaired.ts) with the shortest typical time, among the changes made on their own, or the
// changes all together when there is none on its own. Failing that, it is the change that is clearly faster for the slowest
// tenth with the shortest time there, when its typical case is not clearly slower; and a change whose typical case and slowest
// tenth go opposite ways says so. A change that moves a queue says where to, wherever it is named, so every
// other such change is named first. Where no change is clearly faster, the headline says which is clearly slower, or that none
// makes a clear difference, and never says a change helps on figures that don't carry it. It says how much the change saves or
// adds over the pairs of runs, and when it picked the best of several, how many there were, since the fastest of several is
// the one luck flattered most as well. Pure, so Node can read it.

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

// that a change's slowest tenth and its typical case go opposite ways: a change that is faster for a typical case and slower for
// the slowest tenth, or the other way round, which "faster" or "slower" alone would hide. Nothing when they go the same way.
function tradeOff(many: string, j: Judged): string {
  const count = j.tail.of === '' ? '' : `, in ${j.tail.of}`;
  if (j.sure.kind === 'faster' && j.tail.kind === 'slower') return `Its slowest tenth of ${many} take longer${count}.`;
  if (j.sure.kind === 'slower' && j.tail.kind === 'faster') return `Its slowest tenth of ${many} are faster${count}.`;
  return '';
}

// that the best was picked from several changes: "It is the fastest of 3 changes tried.", or by its name when the
// sentence before names another change or ends on the queue ("“Low risk route” removes it."), where "It" could be either
function ofSeveral(name: string, before: string, tried: number, apart: boolean): string {
  if (tried < 2) return '';
  const changes = `${tried} changes tried${apart ? ' on their own' : ''}`;
  const alone = before.startsWith(name) && before.split('“').length === 2 && !before.endsWith(' it.');
  return `${alone ? 'It' : name} is the ${tried === 2 ? 'faster' : 'fastest'} of ${changes}.`;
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
  if (pool.length === 0 && earlier) {
    const name = quoted(earlier.variant.name);
    // it is the process now that is said to be faster or slower, so the other way round from the column
    const how = { faster: 'Slower', slower: 'Faster', same: '', unknown: '' }[earlier.sure.kind];
    // the pairs are of the earlier version against now, so what it saves is what now adds
    const { saved } = earlier;
    const back = saved && { low: -saved.high, middle: -saved.middle, high: -saved.low };
    const said =
      how === ''
        ? [`No clear difference between now and ${name} in how long ${many} take.`]
        : [
            `${how} now than in ${name}.`,
            ...(back ? [savingText(back, 'The process as it is now')] : []),
            ...times(one, nowTypical, earlier.typical),
          ];
    return { text: said.join(' ') };
  }

  const sorted = (kind: 'faster' | 'slower') =>
    pool
      .filter(j => j.sure.kind === kind && j.typical !== undefined)
      .toSorted((a, b) => (a.typical?.middle ?? 0) - (b.typical?.middle ?? 0));
  // failing a clearly faster typical case, a change that is clearly faster for the slowest tenth, whose typical case is not
  // clearly slower, and the one with the shortest slowest tenth of them
  const tails = pool
    .filter(j => j.tail.kind === 'faster' && j.sure.kind !== 'slower' && j.slowTenth !== undefined)
    .toSorted((a, b) => (a.slowTenth?.middle ?? 0) - (b.slowTenth?.middle ?? 0));
  const [typicalBest, tenthBest] = [sorted('faster')[0], tails[0]];
  const best = typicalBest ?? tenthBest;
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
  // it is the slowest tenth that is faster, and a typical case is not clearly so
  const tenth = faster && typicalBest === undefined;
  const makes = `${name} makes the slowest tenth of ${many} faster`;
  const { effect } = shown;
  // what it does to the queue, when it does something to one that says enough; else faster or slower, and the times
  const queue =
    effect.kind === 'moved'
      ? faster
        ? moves(shown)
        : `${name} makes ${many} slower, and moves the queue to ${where(effect.to)}.`
      : effect.kind === 'worse'
        ? faster
          ? `${tenth ? makes : `${name} is faster`}, but the queue in front of ${where(effect.to)} is longer.`
          : `${name} makes it worse. ${capital(many)} take longer, and the queue in front of ${where(effect.to)} is longer.`
        : faster && effect.kind !== 'none'
          ? `${name} ${effect.kind === 'gone' ? 'removes' : 'shortens'} ${before.length > 0 ? 'it' : 'the queue'}.`
          : '';
  const noSlower = `${makes}, and a typical ${one} no slower.`;
  const first = queue || (tenth ? noSlower : `${name} makes ${many} ${faster ? 'faster' : 'slower'}.`);
  const told = queue || tenth ? [] : times(one, shown.typical, nowTypical);
  // the changes that could only be made together, which the column of all of them lists
  const apart = judged.some(j => j.variant.kind === 'all' && j.variant.apart.length > 0);
  const several = faster && shown.variant.kind === 'own' ? ofSeveral(name, first, pool.length, apart) : '';
  const savedBy = tenth ? shown.tailSaved : shown.saved;
  const saving = savedBy ? savingText(savedBy, 'It', tenth) : '';
  // the slowest tenth's saving comes straight after what it is the saving of, and then how many changes it was picked from
  const last = (tenth ? [first, saving, several] : [first, several, saving, tradeOff(many, shown), ...told]).filter(
    x => x !== '',
  );
  return { text: [...before, ...last].join(' '), ...(best ? { best: best.variant.id } : {}) };
}

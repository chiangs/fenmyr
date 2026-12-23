import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../../src/kit/process/engine/flow.ts';
import type { Try } from '../../src/kit/process/engine/tries.ts';
import { guessLine } from '../../src/kit/process/views/guessLine.ts';
import { guessAll } from '../../src/kit/process/views/guessRuns.ts';
import { effectLine, jointLine, matterLine } from '../../src/kit/process/views/guessWords.ts';
import { assumedOf } from '../../src/kit/process/views/simAssume.ts';
import { barsOf } from '../../src/kit/process/views/simBars.ts';
import { busyOf } from '../../src/kit/process/views/simBusy.ts';
import { columnFigures } from '../../src/kit/process/views/simColumnFigures.ts';
import { cutSay } from '../../src/kit/process/views/simCut.ts';
import { type Done, doneAll } from '../../src/kit/process/views/simDone.ts';
import { sharedCaption } from '../../src/kit/process/views/simDots.ts';
import { endOptions, figuresOf, reachLine } from '../../src/kit/process/views/simFigures.ts';
import { queueWords } from '../../src/kit/process/views/simQueue.ts';
import { ruleRows } from '../../src/kit/process/views/simRules.ts';
import { countSaid } from '../../src/kit/process/views/simSaid.ts';
import { splitOf } from '../../src/kit/process/views/simSplit.ts';
import { countAgainst, sayOf } from '../../src/kit/process/views/simWords.ts';
import { readFlow } from './readFlow.ts';
import { settlesOf } from './settlesOf.ts';
import { type Columns, columns, LEGAL, LOW, SENT_BACK } from './simChanges.ts';
import { ANY_HOUR, contracts, work } from './simContracts.ts';
import { edit, type Raw, sim } from './simFlow.ts';
import { noLimits, part, personOf, pilots, pilotsDone } from './simPilots.ts';
import { type Change, claims, claimsColumns, REVIEW, WEEK } from './simTailFlow.ts';

// What the tests of Simulate's sentences read: every view of its words, made from the pilots, expense, requests and repairs
// flows and from changes tried on them side by side, and what each says.

/** What one view says: each line it shows, and the one that says once for the whole view that its runs are of the model. */
export type View = { name: string; flow: Flow; lines: string[]; carrier: string };

const need = (done: Done | undefined): Done => done ?? assert.fail('no runs');
const some = (...lines: (string | undefined)[]): string[] =>
  lines.flatMap(l => (l === undefined || l === '' ? [] : [l]));

// Simulate with nothing tried: everything it says of the result, for every end the figures can be for
function single(name: string, done: Done, tryGuesses = false): View {
  const { flow } = done;
  const say = sayOf(done);
  const guessed = tryGuesses ? guessAll(done) : undefined;
  const ifs = guessed
    ? some(
        matterLine(flow, guessed),
        ...guessed.effects.map(e => effectLine(flow, e)),
        ...guessed.together.map(j => jointLine(flow, j)),
      )
    : [];
  const ends = [...endOptions(done).map(o => o.id), null];
  const figures = ends.flatMap(end => {
    const f = figuresOf(done, end);
    const cards =
      f?.cards.flatMap(k =>
        some(`${k.label}: ${k.range}`, k.note, k.dots?.words, k.dots?.caption, k.middle, k.said?.line, k.said?.gap),
      ) ?? [];
    const split = splitOf(done, end);
    const steps = split ? [split.title, split.line, ...split.rows.map(r => `${r.name}: ${r.parts}`)] : [];
    return [reachLine(done, end), ...cards, ...some(f && barsOf(done, end, f.unit)?.said), ...steps];
  });
  const busy = busyOf(done);
  const busyLines = busy ? [busy.title, ...busy.named, ...busy.rows.map(r => r.said), busy.line] : [];
  const cut = cutSay(done);
  const going = countSaid(done, settlesOf(done));
  return {
    name,
    flow,
    lines: [
      say.headline,
      say.line,
      say.count,
      ...some(going?.line, going?.gap),
      ...some(guessLine(flow), assumedOf(flow).top, cut?.count, cut?.warning),
      ...ifs,
      ...figures,
      ...busyLines,
      ...ruleRows(done).map(r => r.words),
    ],
    carrier: say.count,
  };
}

// Simulate with changes tried side by side: the headline, the line under it, and what each column says
function compared(name: string, cols: Columns): View {
  const carrier = countAgainst(
    cols.now,
    cols.variants.map((v, i) => ({ name: v.name, done: cols.dones[i] })),
  );
  const judged = cols.judged.flatMap(j => [j.sure.words, j.tail.words, queueWords(j.effect, j.done.flow)]);
  const each = cols.dones.map((d, i) => ({
    f: columnFigures(d, cols.end, i === 0 ? undefined : cols.now),
    cut: cutSay(d),
  }));
  const dots = each.flatMap(({ f }) => (f.times?.dots ? [f.times.dots] : []));
  // the columns say what a dot is once, over them all, unless their strips are of different runs
  const shared = sharedCaption(dots);
  const said = each.flatMap(({ f, cut }) =>
    some(f.times?.range, f.times?.dots?.words, f.times?.middle, f.reach, cut?.count),
  );
  return {
    name,
    flow: cols.after,
    lines: [
      cols.headline.text,
      carrier,
      ...some(guessLine(cols.after)),
      ...judged,
      ...said,
      ...(shared === undefined ? dots.map(d => d.caption) : [shared]),
    ],
    carrier,
  };
}

const expense = (): Flow =>
  readFlow({
    volume: { perWeek: 5, weeks: 20, cards: ['x'] },
    ...JSON.parse(fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8')),
  });
// the requests flow with Review sending a case back to Check this often, so that some go round until they are cut off
const looping = (share: number): Flow =>
  readFlow(
    edit(sim({ volume: { perWeek: 5, weeks: 20, cards: ['x'] } }), 'moves', 'review-check', {
      share: { of: share, cards: ['x'] },
    }),
  );
// the pilots flow with the Governance board meeting every 4 weeks for up to 20, which never fills, and Legal 6 a week, so that
// nothing grows and an idea waits longest for the board's next meeting
const waitedFor = (raw: Raw): void => {
  Object.assign(part(personOf(raw, 'board'), 'meets'), { upTo: 20 });
  Object.assign(part(personOf(raw, 'legal'), 'handles'), { cases: 6 });
};
const fewerBack: Try = { kind: 'share', step: 'review', choice: 'Send back', of: 0.5 };
const weekOrTwo = { actual: { from: WEEK, to: 2 * WEEK, cards: ['t'] } };
// the repairs flow, whose roles have people and whose steps have work; at 8 a week the fixer, on an office day, can't keep up
const repairs = (perWeek: number): Flow => {
  const raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8'));
  return readFlow({ ...raw, volume: { ...raw.volume, perWeek } });
};

// the claims flow, whose slowest tenth is the claims sent back to a fix of 3 weeks, with changes that move only that, only a
// typical claim or both ways, and an earlier version with a fix of a week
function slowest(): View[] {
  const [now, quickReview] = [claims(REVIEW, 3 * WEEK), claims(REVIEW * 0.8, 4 * WEEK)];
  const week: Change = ['Fix in a week', claims(REVIEW, WEEK)];
  return [
    compared(
      'claims with a fix in a week',
      claimsColumns(now, [
        week,
        ['Fix in 2 weeks', claims(REVIEW, 2 * WEEK)],
        ['Fix in 4 weeks', claims(REVIEW, 4 * WEEK)],
      ]),
    ),
    compared('claims with a fix in 4 weeks', claimsColumns(now, [['Fix in 4 weeks', claims(REVIEW, 4 * WEEK)]])),
    compared('claims with a quicker review and a longer fix', claimsColumns(now, [['Quicker review', quickReview]])),
    compared('claims with a longer review and a shorter fix', claimsColumns(quickReview, [['Longer review', now]])),
    compared('claims against an earlier version', claimsColumns(now, [['Before', week[1], 'was']])),
    compared('claims against an earlier version, a trade-off', claimsColumns(now, [['Before', quickReview, 'was']])),
  ];
}

export const views: View[] = [
  single('pilots', need(doneAll(pilots())), true),
  single('expense', need(doneAll(expense())), true),
  single('requests that loop', need(doneAll(looping(0.95)))),
  single('repairs', need(doneAll(repairs(4))), true),
  single('busy repairs', need(doneAll(repairs(8)))),
  // a headline for the wait more people would shorten, for a role that meets, and the line for Legal's day to begin, which they
  // wouldn't, said alone and, when neither part is enough, as a whole with its two parts, for contracts that come in at any hour
  single('a board that is waited for', pilotsDone(waitedFor)),
  single('contracts in a day to wait for', contracts(2, work(2), [], ANY_HOUR)),
  single('contracts in two parts of a wait', contracts(3, { takes: 168, ...work(12) }, [], ANY_HOUR)),
  single('claims people say take longer', need(doneAll({ ...claims(REVIEW, 3 * WEEK), ...weekOrTwo }))),
  single(
    'ideas far more in progress than people say',
    pilotsDone(raw => Object.assign(part(raw, 'volume'), { inProgress: { count: 20, cards: ['ip'] } })),
  ),
  compared('pilots with three changes', columns([LEGAL, SENT_BACK, LOW])),
  compared('pilots against an earlier version', columns([], pilots(), { label: 'Before', flow: pilots(noLimits) })),
  compared('requests that loop, with fewer sent back', columns([fewerBack], looping(0.95))),
  ...slowest(),
];

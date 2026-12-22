// Every sentence Simulate makes about a result claims no more than the model knows, with no app. The words of each view are
// made from the pilots, expense, requests and repairs flows and from changes tried on them side by side: the headline, the
// line under it, the count of runs, the guesses and what trying them does, the figures for every end and what people say beside them, the words of the
// strip of dots and the line that says what a dot is, the bars, where a case's time goes and how busy people are, the rules
// broken and the cases cut off; and for each column, how sure it is, what it does to the queue, how long a typical case takes,
// its strip of dots, how many reach the end and how many were cut off, with the line over the columns that says what a dot is. None says "will", "chance" or "likely",
// since a run of the model is not a forecast of the process. A count of the runs something happened in ("96 of 100 runs of
// this model") says "of this model" in its own words, so it still does when quoted alone. Any other count of runs ("8 in 10
// runs", "20 of the 87 runs") says "in this model", in its own sentence or in the one line of its view that says it for all
// of them, which is the count of runs. No sentence sets a time against itself ("7.4 weeks and not 7.4 weeks"). Each view says how many of its
// numbers are guesses, of how many, as What this assumes counts them. And a headline that names a clearly faster change says
// what it saves in 8 in 10 runs, and how many changes it was picked from.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import type { Try } from '../src/kit/process/engine/tries.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine, jointLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf, guessLine } from '../src/kit/process/views/simAssume.ts';
import { barsOf } from '../src/kit/process/views/simBars.ts';
import { busyOf } from '../src/kit/process/views/simBusy.ts';
import { columnFigures } from '../src/kit/process/views/simColumnFigures.ts';
import { cutSay } from '../src/kit/process/views/simCut.ts';
import { type Done, doneAll } from '../src/kit/process/views/simDone.ts';
import { DOTS, sharedCaption } from '../src/kit/process/views/simDots.ts';
import { endOptions, figuresOf, reachLine } from '../src/kit/process/views/simFigures.ts';
import { queueWords } from '../src/kit/process/views/simQueue.ts';
import { ruleRows } from '../src/kit/process/views/simRules.ts';
import { splitOf } from '../src/kit/process/views/simSplit.ts';
import { countAgainst, sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { type Columns, columns, LEGAL, LOW, SENT_BACK } from './support/simChanges.ts';
import { contracts, work } from './support/simContracts.ts';
import { edit, type Raw, sim } from './support/simFlow.ts';
import { noLimits, part, personOf, pilots, pilotsDone } from './support/simPilots.ts';
import { type Change, claims, claimsColumns, REVIEW, WEEK } from './support/simTailFlow.ts';

const c = checks();

/** What one view says: each line it shows, and the one that says once for the whole view that its runs are of the model. */
type View = { name: string; flow: Flow; lines: string[]; carrier: string };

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
  return {
    name,
    flow,
    lines: [
      say.headline,
      say.line,
      say.count,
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

const views: View[] = [
  single('pilots', need(doneAll(pilots())), true),
  single('expense', need(doneAll(expense())), true),
  single('requests that loop', need(doneAll(looping(0.95)))),
  single('repairs', need(doneAll(repairs(4))), true),
  single('busy repairs', need(doneAll(repairs(8)))),
  // a headline for the wait more people would shorten, for a role that meets, and the line for Legal's day to begin, which they
  // wouldn't, said alone and, when neither part is enough, as a whole with its two parts
  single('a board that is waited for', pilotsDone(waitedFor)),
  single('contracts in a day to wait for', contracts(2, work(2))),
  single('contracts in two parts of a wait', contracts(3, { takes: 72, ...work(10) })),
  single('claims people say take longer', need(doneAll({ ...claims(REVIEW, 3 * WEEK), ...weekOrTwo }))),
  compared('pilots with three changes', columns([LEGAL, SENT_BACK, LOW])),
  compared('pilots against an earlier version', columns([], pilots(), { label: 'Before', flow: pilots(noLimits) })),
  compared('requests that loop, with fewer sent back', columns([fewerBack], looping(0.95))),
  ...slowest(),
];

// a sentence ends at a full stop, a question or an exclamation followed by a space; a decimal point has none after it
const sentences = (line: string): string[] => line.split(/(?<=[.!?])\s+/).filter(s => s !== '');
const FORECAST = /\b(will|chance|chances|likely|likelihood|probably|probability)\b/i;
const RUN_COUNT = /\b\d+ (?:of|in) (?:the )?\d+ runs?\b/;
// a count of the runs something happened in, such as a column's "Faster in 96 of 100 runs", which is quoted on its own
const IN_RUNS = /\bin \d+ of \d+ runs?\b(?! of this model)/;
const MODEL = 'in this model';
// a time, or a range of them, said against the same time: "7.4 weeks, not 7.4 weeks", "within 3 days and not 3 days"
const SAME = /(?<![\d.])(\d+(?:\.\d+)?(?: to \d+(?:\.\d+)?)? (?:hours?|days?|weeks?))(?:,| and) not \1(?!\w)/;

/** What breaks the rules in a view's words: a forecast word anywhere, and a count of runs said as a fact about runs with no
 *  "in this model" in its sentence or in the view's carrier. */
const broken = (v: View): string[] =>
  v.lines.flatMap(sentences).flatMap(s => {
    if (FORECAST.test(s)) return [`${v.name}: a forecast: ${s}`];
    if (SAME.test(s)) return [`${v.name}: a time against itself: ${s}`];
    if (IN_RUNS.test(s)) return [`${v.name}: a count of runs not of this model: ${s}`];
    if (RUN_COUNT.test(s) && !/\b(?:in|of) this model\b/.test(s) && !v.carrier.includes(MODEL))
      return [`${v.name}: runs not of this model: ${s}`];
    return [];
  });

await c.check(
  'no sentence about a result says will, chance or likely, and every count of runs is of this model',
  () => {
    assert.deepEqual(views.flatMap(broken), []);
  },
);

await c.check(
  'each view says its runs are of this model once, in the line that counts them, and has counts to say it of',
  () => {
    for (const v of views) {
      assert.ok(v.lines.includes(v.carrier), `${v.name}: the carrier is one of its lines`);
      assert.equal(v.carrier.split(MODEL).length - 1, 1, `${v.name}: said once: ${v.carrier}`);
      assert.ok(
        v.lines.filter(l => l !== v.carrier).every(l => !l.includes(MODEL)),
        `${v.name}: and only there`,
      );
    }
    const counted = (v: View) => v.lines.flatMap(sentences).filter(s => RUN_COUNT.test(s) && s !== v.carrier).length;
    const three = views.find(v => v.name === 'pilots with three changes') ?? assert.fail('no columns');
    assert.ok(counted(three) > 0, 'the columns count the runs a change is faster or slower in');
  },
);

await c.check(
  'the line that says what a dot is counts the runs as the view ran them, never more than it ran or drew',
  () => {
    const said = /^Each dot is one run: (?:all (\d+)|the (\d+) with a time|(\d+) of the (\d+)(?: with a time)?)\.$/;
    for (const v of views) {
      const ran = Number(v.carrier.match(/\brun (\d+) times\b/)?.[1]);
      assert.ok(ran > 0, `${v.name}: the carrier says how many runs: ${v.carrier}`);
      const lines = v.lines.filter(l => l.startsWith('Each dot is one run'));
      assert.ok(lines.length > 0, `${v.name}: a strip of dots says what a dot is`);
      for (const line of lines) {
        const m = line.match(said);
        assert.ok(m, `${v.name}: the line counts its runs: ${line}`);
        const [shown, of] = [Number(m[1] ?? m[2] ?? m[3]), Number(m[4] ?? m[1] ?? m[2])];
        assert.ok(
          shown <= DOTS && shown <= of && of <= ran,
          `${v.name}: ${shown} dots of ${of} of ${ran} runs: ${line}`,
        );
      }
    }
  },
);

await c.check(
  'each view says how many of its numbers are guesses, of how many, as What this assumes counts them',
  () => {
    for (const v of views) {
      const { rows } = assumedOf(v.flow);
      const guesses = rows.filter(r => r.guess).length;
      const said =
        guesses === 0
          ? `None of the ${rows.length} numbers this rests on is a guess.`
          : `This rests on ${guesses} ${guesses === 1 ? 'guess' : 'guesses'} of ${rows.length} numbers`;
      assert.ok(
        v.lines.some(l => l.startsWith(said)),
        `${v.name}: ${said}`,
      );
    }
  },
);

await c.check('the words on work and waiting are among those read', () => {
  const lines = (name: string) => (views.find(v => v.name === name) ?? assert.fail(`no view ${name}`)).lines;
  for (const want of [
    /^Where a repair’s time goes$/,
    /^Someone is working on it for: \d+% to \d+%$/,
    /^How busy people are$/,
  ])
    assert.ok(
      lines('repairs').some(l => want.test(l)),
      `repairs: ${want}`,
    );
  assert.ok(
    lines('busy repairs').some(l =>
      /^Fixer is busy \d+% of the time, and repairs wait longer and longer for them\.$/.test(l),
    ),
  );
  assert.ok(lines('busy repairs').some(l => /^Fixer is busy \d+% of the time: about /.test(l)));
});

await c.check('the words on a wait split at the hour someone could begin are among those read', () => {
  const lines = (name: string) => (views.find(v => v.name === name) ?? assert.fail(`no view ${name}`)).lines;
  const has = (name: string, want: RegExp) =>
    assert.ok(
      lines(name).some(l => want.test(l)),
      `${name}: ${want}`,
    );
  has(
    'a board that is waited for',
    /waits [\d.]+ (?:weeks|days) on average before it starts, a tenth or more of what a typical idea takes\./,
  );
  has(
    'repairs',
    /waits [\d.]+ (?:hours|days) on average once Fixer could begin, a tenth or more of what a typical repair takes\./,
  );
  has(
    'contracts in a day to wait for',
    /waits [\d.]+ hours on average for Legal’s day to begin, which more people wouldn’t shorten\./,
  );
  has(
    'contracts in two parts of a wait',
    /: [\d.]+ hours for Legal’s day to begin, which more people wouldn’t shorten, and [\d.]+ hours once Legal could begin\./,
  );
});

await c.check('the rules find what they are for', () => {
  const view = (lines: string[], carrier = 'x'): View => ({ name: 't', flow: pilots(), lines, carrier });
  assert.equal(broken(view(['Faster in 96 of 100 runs'])).length, 1, 'a count of runs with nothing to say whose');
  assert.equal(broken(view(['8 in 10 runs: 4 to 11'])).length, 1);
  assert.equal(broken(view(['20 of the 87 runs that have a time to give, one dot each: from 2 to 9 days.'])).length, 1);
  assert.equal(broken(view(['Faster in 96 of 100 runs of this model'])).length, 0, 'in its own words');
  assert.equal(broken(view(['Faster in 96 of 100 runs'], 'Runs in this model.')).length, 1, 'not only the view’s');
  assert.equal(broken(view(['8 in 10 runs: 4 to 11'], 'Runs in this model.')).length, 0, 'a range leans on the view’s');
  assert.equal(broken(view(['Ideas will pile up.'])).length, 1);
  assert.equal(broken(view(['A 96% chance it is faster.'])).length, 1);
  assert.equal(broken(view(['It is likely to be faster.'])).length, 1);
  assert.equal(broken(view(['Run 100 times with different luck.', 'Willow handles 3 a week.'])).length, 0);
  assert.equal(broken(view(['At 25%, half of the cases would be done within 3 days and not 3 days.'])).length, 1);
  assert.equal(broken(view(['A typical idea takes 5.9 to 8.6 weeks, not 5.9 to 8.6 weeks.'])).length, 1);
  assert.equal(broken(view(['Half would be done within 7.4 weeks and not 17.4 weeks.'])).length, 0);
  assert.equal(broken(view(['Half would be done within 7.4 weeks and not 7.45 weeks.'])).length, 0);
});

await c.check(
  'a headline that names a clearly faster change says what it saves in 8 in 10 runs, and of how many',
  () => {
    const head = (name: string): string =>
      (views.find(v => v.name === name) ?? assert.fail(`no view ${name}`)).lines[0] ?? '';
    assert.match(
      head('pilots with three changes'),
      /“Low risk route” removes it\. “Low risk route” is the fastest of 3 changes tried\. It saves [\d.]+ to [\d.]+ weeks in 8 in 10 runs\.$/,
    );
    assert.match(
      head('pilots against an earlier version'),
      /^Slower now than in “Before”\. The process as it is now adds [\d.]+ to [\d.]+ weeks in 8 in 10 runs\. A typical/,
    );
    assert.match(head('requests that loop, with fewer sent back'), / in 8 in 10 runs\./);
    assert.doesNotMatch(head('requests that loop, with fewer sent back'), /changes tried/, 'one change is no pick');
  },
);

await c.check(
  'what is said of the slowest tenth is read: the headline, the trade-off and the column’s second line',
  () => {
    const lines = (name: string) => (views.find(v => v.name === name) ?? assert.fail(`no view ${name}`)).lines;
    const [head, tenths] = [
      (name: string) => lines(name)[0] ?? '',
      (name: string) => lines(name).filter(l => /^Slowest tenth/.test(l)),
    ];
    assert.match(
      head('claims with a fix in a week'),
      /^“Fix in a week” makes the slowest tenth of claims faster, and a typical claim is not clearly slower\. It saves the slowest tenth [\d.]+ to [\d.]+ days in 8 in 10 runs\. It cuts the slowest tenth most of 3 changes tried\.$/,
    );
    assert.match(
      head('claims with a fix in 4 weeks'),
      /^“Fix in 4 weeks” makes the slowest tenth of claims slower, and a typical claim is not clearly faster\. It adds the slowest tenth [\d.]+ to [\d.]+ days in 8 in 10 runs\.$/,
    );
    assert.match(
      head('claims with a quicker review and a longer fix'),
      / Its slowest tenth of claims take longer, in \d+ of 100 runs of this model, by [\d.]+ to [\d.]+ days in 8 in 10 runs\.$/,
    );
    assert.match(
      head('claims with a longer review and a shorter fix'),
      / Its slowest tenth of claims are faster, in \d+ of 100 runs of this model, by [\d.]+ to [\d.]+ days in 8 in 10 runs\.$/,
    );
    assert.match(
      head('claims against an earlier version'),
      /^The slowest tenth of claims is slower now than in “Before”, and a typical claim is not clearly faster\. /,
    );
    assert.match(
      head('claims against an earlier version, a trade-off'),
      / Now the slowest tenth of claims are faster, in \d+ of 100 runs of this model, by [\d.]+ to [\d.]+ days in 8 in 10 runs\.$/,
    );
    assert.deepEqual(
      tenths('claims with a fix in a week').map(l => l.replace(/\d+ of 100/, 'N of 100')),
      [
        'Slowest tenth faster in N of 100 runs of this model',
        'Slowest tenth faster in N of 100 runs of this model',
        'Slowest tenth slower in N of 100 runs of this model',
      ],
      'a column says it for each change that moves it',
    );
  },
);

c.done();

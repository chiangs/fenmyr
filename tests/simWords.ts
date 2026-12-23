// What Simulate says first, with no app: the headline for each case (one person's line keeps growing, two in the order a case
// meets them, none but a person waited on for a tenth of the time, and nothing piles up), the line under it with the numbers,
// the count of cases and runs with what a range is, the line about guesses, and what it says when there is no volume, a volume
// that makes no case and nobody has a limit. On the pilots flow, run 100 times, and a few changes of it. Then the cases cut off
// for going round one step too often: counted, the range first, with a warning above 1% of them, and nothing said and no figure
// changed for a flow with no loop.
import assert from 'node:assert';
import fs from 'node:fs';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { CaseResult } from '../src/kit/process/engine/simulate.ts';
import { guessLine } from '../src/kit/process/views/guessLine.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { cutSay } from '../src/kit/process/views/simCut.ts';
import { type Done, doneAll, doneOf } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, figuresOf, reachLine } from '../src/kit/process/views/simFigures.ts';
import { emptyOf, LUCK, sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { edit, type Raw, sim } from './support/simFlow.ts';
import {
  fixedTimes,
  looseLimits,
  noLimits,
  part,
  personOf,
  pilots,
  pilotsDone,
  pilotsRaw,
  stepOf,
} from './support/simPilots.ts';

const c = checks();
const need = (done: Done | undefined): Done => done ?? assert.fail('no runs');
const COUNT = `139 to 172 made-up ideas over 26 weeks, run 100 times in this model with different luck; the first 6 weeks are left out while the queues fill, so the figures are of the 105 to 133 ideas after. ${LUCK}`;
const AGAIN = 'The longer ideas keep coming, the longer they wait, so these times are for 26 weeks of them.';

await c.check('two lines that keep growing are named in the order a case meets them, with how many reach each', () => {
  const say = sayOf(pilotsDone());
  assert.equal(say.headline, 'Ideas pile up in front of Legal, then Governance board');
  assert.equal(
    say.line,
    `Legal gets about 3.4 ideas a week and handles 3. Governance board gets about 2.9 ideas a week and handles 2.5. ${AGAIN}`,
  );
  assert.equal(say.count, COUNT);
});

await c.check('one line that keeps growing is the headline alone', () => {
  const say = sayOf(
    pilotsDone(raw => {
      const meets = personOf(raw, 'board').meets;
      assert.ok(typeof meets === 'object' && meets !== null);
      Object.assign(meets, { upTo: 20 });
    }),
  );
  assert.equal(say.headline, 'Ideas pile up in front of Legal');
  assert.equal(say.line, `Legal gets about 3.5 ideas a week and handles 3. ${AGAIN}`);
});

await c.check('with no line growing, the person waited for a tenth of the time or more is named with how long', () => {
  const say = sayOf(
    pilotsDone(raw => {
      Object.assign(part(personOf(raw, 'board'), 'meets'), { upTo: 20 });
      Object.assign(part(personOf(raw, 'legal'), 'handles'), { cases: 6 });
    }),
  );
  assert.equal(say.headline, 'Ideas wait longest for Governance board');
  assert.equal(
    say.line,
    'An idea that reaches Governance board waits 2.1 weeks on average before it starts, a tenth or more of what a typical idea takes.',
  );
});

await c.check('with limits that hold nothing up for a tenth of the time, nothing piles up', () => {
  const say = sayOf(pilotsDone(looseLimits));
  assert.equal(say.headline, 'Nothing piles up');
  assert.equal(say.line, 'No line keeps growing, and no one’s line holds up a typical idea for a tenth of its time.');
});

await c.check('with nobody having a limit it says so and what to write on the board', () => {
  const say = sayOf(pilotsDone(noLimits));
  assert.equal(say.headline, 'Nothing piles up');
  assert.equal(
    say.line,
    'Nobody has a limit, so nothing waits. Say how many people do the work, such as Triage team has 2 people.',
  );
});

// two people, the owner submitting and a second doing the work, with who does it and how long each step takes as given
const contracts = (second: Raw, submit: number, review: number): Done => {
  const raw: Raw = {
    v: 1,
    name: 'Contracts',
    volume: { perWeek: 6, weeks: 26, one: 'contract', many: 'contracts', cards: ['vol'] },
    people: [{ id: 'owner', name: 'Owner' }, second],
    fields: [],
    steps: [
      { id: 'submit', name: 'Submit', by: 'owner', takes: submit, takesSaid: { cards: ['s'] }, days: [] },
      { id: 'review', name: 'Review', by: second.id, takes: review, takesSaid: { cards: ['r'] }, days: [] },
    ],
    moves: [
      { id: 'm1', from: 'submit', to: 'review' },
      { id: 'm2', from: 'review', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  };
  return need(doneAll(readFlow(raw)));
};
const LEGAL = { id: 'legal', name: 'Legal' };

await c.check('it names someone a case meets who does a step that takes time, not the person at Start', () => {
  assert.equal(
    sayOf(contracts(LEGAL, 0, 48)).line,
    'Nobody has a limit, so nothing waits. Say how many people do the work, such as Legal has 2 people.',
  );
  // once the person at Start has a step that takes time, they are the first a case meets
  assert.match(sayOf(contracts(LEGAL, 1, 48)).line, /, such as Owner has 2 people\.$/);
});

await c.check('with a step that takes time on no one’s part it says only that nothing waits', () => {
  const robot = { id: 'robot', name: 'Robot', system: true };
  assert.equal(sayOf(contracts(LEGAL, 0, 0)).line, 'Nobody has a limit, so nothing waits.');
  assert.equal(sayOf(contracts(robot, 0, 48)).line, 'Nobody has a limit, so nothing waits.');
});

await c.check('with the only step that takes time off the main path it names whoever does it', () => {
  // one case in ten is escalated to the boss, whose step takes a day; no case a typical one meets waits for anyone
  const raw: Raw = {
    v: 1,
    name: 'Contracts',
    volume: { perWeek: 6, weeks: 26, one: 'contract', many: 'contracts', cards: ['vol'] },
    people: [LEGAL, { id: 'boss', name: 'Boss' }],
    fields: [],
    steps: [
      { id: 'review', name: 'Review', by: 'legal', takes: 0, days: [] },
      { id: 'escalate', name: 'Escalate', by: 'boss', takes: 24, takesSaid: { cards: ['e'] }, days: [] },
    ],
    moves: [
      { id: 'pass', from: 'review', to: 'done', choice: 'Pass', share: { of: 0.9, cards: ['s'] } },
      { id: 'up', from: 'review', to: 'escalate', choice: 'Escalate', share: { of: 0.1, cards: ['s'] } },
      { id: 'end', from: 'escalate', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  };
  const flow = readFlow(raw);
  assert.equal(
    assumptions(flow).filter(a => a.kind === 'nolimit' && a.guess).length,
    0,
    'no one’s having no limit is a guess',
  );
  assert.equal(
    sayOf(need(doneAll(flow))).line,
    'Nobody has a limit, so nothing waits. Say how many people do the work, such as Boss has 2 people.',
  );
});

await c.check('a case is told in the flow’s own words, and one case is not many', () => {
  // about one a run makes none in some runs and two in others, so the count is a range
  const few = sayOf(pilotsDone(raw => Object.assign(part(raw, 'volume'), { perWeek: 0.04, weeks: 26 })));
  assert.equal(
    few.count,
    `0 to 2 made-up ideas over 26 weeks, run 100 times in this model with different luck; the first 6 weeks are left out while the queues fill, so the figures are of the 0 to 2 ideas after. ${LUCK}`,
  );
  // runs that each make the one case, by hand
  const done = pilotsDone();
  const one = need(
    doneOf(
      done.flow,
      done.results.map(r => ({ ...r, cases: r.cases.slice(0, 1), leftOut: undefined })),
    ),
  );
  assert.match(sayOf(one).count, /^1 made-up idea over 26 weeks, run 100 times/);
  const after = need(
    doneOf(
      done.flow,
      done.results.map(r => ({ ...r, cases: r.cases.slice(0, 1) })),
    ),
  );
  assert.match(
    sayOf(after).count,
    /, so the figures are of the 1 idea after\./,
    'one counted after the weeks left out',
  );
  const said = sayOf(pilotsDone(raw => Object.assign(part(raw, 'volume'), { one: 'claim', many: 'claims' })));
  assert.match(said.headline, /^Claims pile up in front of Legal/);
  assert.match(said.count, /^139 to 172 made-up claims over 26 weeks/);
});

await c.check('a flow with no volume says what is missing and what to write', () => {
  const raw = pilotsRaw();
  delete raw.volume;
  assert.deepEqual(emptyOf(readFlow(raw)), {
    headline: 'Simulate needs to know how many come in',
    line: 'Write it on a card, such as 6 cases a week, and build again.',
  });
  assert.equal(emptyOf(pilots()), undefined, 'a flow with a volume has none');
});

await c.check('a volume that makes fewer than one case on average says so, with the numbers it was given', () => {
  const raw = pilotsRaw();
  Object.assign(part(raw, 'volume'), { perWeek: 0.001, weeks: 1 });
  assert.deepEqual(emptyOf(readFlow(raw)), {
    headline: 'Fewer than one idea comes in',
    line: '0.001 ideas a week for 1 week makes fewer than one on average. Write a bigger number on a card, such as 6 ideas a week, and build again.',
  });
});

// the pilots flow with a card saying each person with a limit works 09:00 to 17:00, and one that cases come in at any hour,
// which follow no office day for the idea owner, whose hours nobody says, to leave a guess of
const saidHours = (raw: Raw) => {
  for (const id of ['triage', 'assessors', 'security', 'legal', 'board'])
    personOf(raw, id).hours = { from: 9, to: 17, cards: ['said'] };
  Object.assign(part(raw, 'volume'), { arrive: { at: 'always', cards: ['said'] } });
};

await c.check(
  'the line about guesses counts them of all the numbers, names one on the busiest step, and says when none is',
  () => {
    assert.equal(
      guessLine(pilots()),
      'This rests on 10 guesses of 25 numbers, such as how much Review it for legal varies (13.1 to 44 hours). A different number could change it.',
    );
    assert.equal(
      assumedOf(pilots()).top,
      '10 of these 25 are guesses. The results are only as good as they are.',
      'as What this assumes counts them',
    );
    // with every step's time said to be the same on each visit, how far it varies is no guess
    const raw = pilotsRaw();
    fixedTimes(raw);
    const moves = raw.moves;
    assert.ok(Array.isArray(moves));
    for (const m of moves)
      if (m.id === 'triage-decline' || m.id === 'assess-decline') m.share = { of: m.share.of, cards: ['said'] };
    assert.equal(
      guessLine(readFlow(raw)),
      'This rests on 2 guesses of 25 numbers, such as when people work (09:00 to 17:00). A different number could change it.',
      'of those that are on the longest step, whose people’s hours are a guess',
    );
    assert.ok(
      assumptions(readFlow(raw)).some(a => a.kind === 'takes' && a.id === 'detail' && a.guess),
      'a step time nobody gave is one',
    );
    stepOf(raw, 'detail').takesSaid = { cards: ['said'] };
    assert.equal(
      guessLine(readFlow(raw)),
      'This rests on 1 guess of 25 numbers: when people work (09:00 to 17:00). A different number could change it.',
      'and the hours of the people with a limit, as one',
    );
    saidHours(raw);
    assert.equal(
      guessLine(readFlow(raw)),
      'None of the 29 numbers this rests on is a guess.',
      'said, each is a number',
    );
    const empty = pilotsRaw();
    delete empty.volume;
    assert.equal(guessLine(readFlow(empty)), undefined, 'and nothing with no numbers to run');
    assert.equal(
      assumptions(readFlow(raw)).some(a => a.guess),
      false,
    );
  },
);

await c.check('one guess says so as one and not as a number of them', () => {
  const raw = pilotsRaw();
  fixedTimes(raw);
  const moves = raw.moves;
  assert.ok(Array.isArray(moves));
  for (const m of moves) if (m.id === 'triage-decline') m.share = { of: m.share.of, cards: ['said'] };
  stepOf(raw, 'detail').takesSaid = { cards: ['said'] };
  saidHours(raw);
  assert.equal(
    guessLine(readFlow(raw)),
    'This rests on 1 guess of 29 numbers: how often Assess the pilot leads to Decline (15%). A different number could change it.',
  );
});

const volume = { perWeek: 5, weeks: 20, cards: ['x'] };
// the requests flow with Review sending a case back to Check this often
const sentBack = (share: number) =>
  need(doneAll(readFlow(edit(sim({ volume }), 'moves', 'review-check', { share: { of: share, cards: ['x'] } }))));
const CUT = 'cut off for reaching one step more than 50 times';

await c.check('cases cut off are counted, and above 1% of them a warning names the step most were cut off at', () => {
  assert.deepEqual(cutSay(sentBack(0.95)), {
    count: `3 to 8 of about 75 cases were ${CUT}, 6 in the middle run.`,
    warning:
      'The figures leave out the 7.5% of cases that were cut off, most of them at Check. The process may loop more than the cards say, so cases may take longer than these figures show.',
  });
  assert.deepEqual(
    cutSay(sentBack(0.9)),
    { count: `0 to 1 of about 75 cases were ${CUT}, 0 in the middle run.` },
    'under 1%, no warning',
  );
  // by hand: one run of 100 cases with `n` cut off, and runs with a cut case too few to reach the range
  const kase = (i: number, cut: boolean): CaseResult => ({
    n: i,
    name: `Case ${i}`,
    start: 0,
    ...(cut ? { hours: 9, cut: { kind: 'visits', step: 'review', cap: 50 } } : { end: 'done', hours: 9 }),
    waited: {},
    path: [],
    broke: [],
  });
  const runs = (cut: number[]) =>
    need(
      doneOf(
        readFlow(sim({ volume })),
        cut.map(n => ({
          weeks: 20,
          ends: ['done'],
          rules: [],
          cases: Array.from({ length: 100 }, (_, i) => kase(i + 1, i < n)),
          queues: [],
        })),
      ),
    );
  assert.deepEqual(cutSay(runs([1])), { count: `1 of 100 cases was ${CUT}.` }, 'exactly 1% has no warning');
  assert.deepEqual(cutSay(runs([3, 3])), { count: `3 of 100 cases were ${CUT}.`, warning: cutSay(runs([3]))?.warning });
  assert.match(
    cutSay(runs([2]))?.warning ?? '',
    /^The figures leave out the 2% of cases that were cut off, most of them at Review\./,
  );
  assert.deepEqual(cutSay(runs([1, ...Array<number>(19).fill(0)])), {
    count: `Some cases were ${CUT}, in 1 of 20 runs of this model.`,
  });
  assert.equal(cutSay(runs([0, 0])), undefined, 'none cut off, nothing said');
});

await c.check('a flow with no loop says nothing of cases cut off, and its figures are those it had before', () => {
  const raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8'));
  fixedTimes(raw);
  const done = need(doneAll(readFlow({ volume, ...raw })));
  assert.equal(cutSay(done), undefined);
  const end = defaultEnd(done);
  assert.equal(end, 'paid');
  assert.equal(reachLine(done, end), '40 of about 75 cases end at Paid');
  // as Simulate gave them before cases cut off were counted, with each step taking its one time as it then did, and the cases
  // one by one under the typical time, which came later, moved only by the steps now beginning in their people's hours, so a
  // case that reaches one outside them waits for the morning
  const figures = figuresOf(done, end);
  assert.equal(
    figures?.cards[0]?.dots?.words,
    '20 dots, each 1 in 20 cases of the 100 runs: from 2 to 5.8 days, half of them within 3 days.',
  );
  const before = figures && {
    unit: figures.unit,
    cards: figures.cards.map(({ id, label, range, note, red, middle }) => ({ id, label, range, note, red, middle })),
  };
  assert.deepEqual(before, {
    unit: 'days',
    cards: [
      {
        id: 'typical',
        label: 'Half are done within',
        range: '3 days',
        note: '',
        red: false,
        middle: '',
      },
      {
        id: 'slow',
        label: 'The slowest tenth take over',
        range: '4 to 4.9 days',
        note: '',
        red: false,
        middle: '4.8 days in the middle run',
      },
    ],
  });
});

c.done();

// No limit as a Simulate guess, with no app. The main path is the steps at least half of a run's cases start, and someone with
// no limit who does a step on it that takes time is a guess: counted, tried as one person, who is busy for the work of each of
// their steps, or for a step that says none the hours of it done in their hours, a working day of them at most, so that it
// adds only the wait in that one person's line, marked when that moves the result, said in words and sent with who to ask
// and the steps they do. Someone only off the main path, a system, and someone whose only step there takes no time keep no
// limit and no guess.
import assert from 'node:assert';
import { arrivalClock } from '../src/kit/process/engine/arriveHours.ts';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { mainPath } from '../src/kit/process/engine/mainPath.ts';
import { simulate } from '../src/kit/process/engine/simulate.ts';
import { guessFacts } from '../src/kit/process/views/guessFacts.ts';
import { guessLine } from '../src/kit/process/views/guessLine.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { guessItem, readGuesses } from '../src/shared/guessAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';
import { noLimits, personOf, pilots, stepOf } from './support/simPilots.ts';

const must = <T>(x: T | undefined | null): T => {
  if (x === undefined || x === null) assert.fail('nothing worked out');
  return x;
};

// a request that Ana checks in 8 hours, every time, and accepts or refuses half the time each, every number said by a card but
// what she can take on; she works round the clock, as a card says, so a limit tried adds no nights, though it keeps her to
// Monday to Friday
const ANA = { id: 'ana', name: 'Ana', hours: { from: 0, to: 24, cards: ['h'] } };
const requests = (more: Raw = {}): Flow =>
  readFlow({
    v: 1,
    name: 'Requests',
    people: [ANA],
    steps: [
      {
        id: 'check',
        name: 'Check',
        by: 'ana',
        takes: 8,
        takesSaid: { cards: ['t'] },
        takesRange: { from: 8, to: 8, cards: ['t'] },
      },
    ],
    ends: [
      { id: 'yes', name: 'Yes' },
      { id: 'no', name: 'No' },
    ],
    moves: [
      { id: 'm1', from: 'check', to: 'yes', choice: 'Accept', share: { of: 0.5, cards: ['s'] } },
      { id: 'm2', from: 'check', to: 'no', choice: 'Reject', share: { of: 0.5, cards: ['s'] } },
    ],
    cases: [{ id: 'k', name: 'K' }],
    volume: {
      perWeek: 3,
      weeks: 10,
      one: 'request',
      many: 'requests',
      cards: ['v'],
      arrive: { at: 'office', cards: ['v'] },
    },
    ...more,
  });

// Legal reviews in 2 days, which it says nothing of the work of unless a test does, 6 contracts a week unless a test says
const contracts = (review: Raw = {}, perWeek = 6): Flow =>
  readFlow({
    v: 1,
    name: 'Contracts',
    people: [
      { id: 'owner', name: 'Owner' },
      { id: 'legal', name: 'Legal' },
    ],
    steps: [
      { id: 'submit', name: 'Submit', by: 'owner', takes: 0, takesSaid: { cards: ['s'] }, days: [] },
      {
        id: 'review',
        name: 'Legal review',
        by: 'legal',
        takes: 48,
        takesSaid: { cards: ['r'] },
        takesRange: { from: 48, to: 48, cards: ['r'] },
        days: [],
        ...review,
      },
    ],
    moves: [
      { id: 'm1', from: 'submit', to: 'review' },
      { id: 'm2', from: 'review', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
    volume: {
      perWeek,
      weeks: 26,
      one: 'contract',
      many: 'contracts',
      cards: ['v'],
      arrive: { at: 'office', cards: ['v'] },
    },
  });

// each person with no limit, whether it is a guess, and the steps on the main path that make it one
const free = (flow: Flow) => assumptions(flow).flatMap(a => (a.kind === 'nolimit' ? [[a.id, a.guess, a.steps]] : []));

const c = checks();

await c.check('the main path is the steps at least half of the cases start', () => {
  const flow = pilots();
  assert.deepStrictEqual(
    [...mainPath(flow)].toSorted(),
    ['assessment', 'decide', 'legal', 'security', 'triage'],
    'about two in three ideas pass triage, most of those the assessment, and about a third are ever sent back for detail',
  );
  assert.strictEqual(mainPath(flow), mainPath(flow), 'kept for the flow');
  const { volume: _none, ...still } = flow;
  assert.deepStrictEqual([...mainPath(still)], [], 'a flow with no volume makes no cases, so has none');
});

await c.check(
  'no limit is a guess for someone who does a step on the main path that takes time, and nobody else',
  () => {
    assert.deepStrictEqual(free(pilots(noLimits)), [
      ['triage', true, ['triage']],
      ['owner', false, []],
      ['assessors', true, ['assessment']],
      ['security', true, ['security']],
      ['legal', true, ['legal']],
      ['board', true, ['decide']],
    ]);
    const system = pilots(raw => {
      noLimits(raw);
      personOf(raw, 'legal').system = true;
      stepOf(raw, 'decide').takes = 0;
    });
    assert.deepStrictEqual(
      free(system).filter(([id]) => id === 'legal' || id === 'board'),
      [
        ['legal', false, []],
        ['board', false, []],
      ],
      'a system, and a step that takes no time, leave nothing waiting',
    );
    const counted = assumedOf(pilots(noLimits));
    // six of the guesses are how far each step that takes time varies, and one the office day cases come in in, which nobody's
    // hours follow
    assert.strictEqual(counted.top, '15 of these 25 are guesses. The results are only as good as they are.');
    assert.strictEqual(counted.nolimit, 'No limit: Idea owner', 'who is off it is listed at the end, as before');
    assert.strictEqual(
      guessLine(requests()),
      'This rests on 2 guesses of 8 numbers, such as what Ana can take on (no limit). A different number could change it.',
      'the hours Ana works are none of them, since the check is how a request comes in and waits for no hours of Ana’s',
    );
    const given = requests({ people: [{ ...ANA, handles: { cases: 5, per: 'week', cards: ['h'] } }] });
    assert.strictEqual(
      guessLine(given),
      'This rests on 1 guess of 9 numbers: what hours the office day is (09:00 to 17:00). A different number could change it.',
      'a limit a card gives is none, and the office day cases come in in is the only guess left',
    );
  },
);

await c.check('it is tried as one person, lower only, and nothing else changes', () => {
  const flow = requests();
  assert.deepStrictEqual(
    guessesOf(flow).map(t => [t.key, t.lower?.value, t.higher]),
    [
      ['limit:ana', 1, undefined],
      ['hours:', undefined, undefined],
    ],
    'with no runs to read, and the office day cases come in in has nobody’s hours to try',
  );
  const [tried] = guessesOf(flow);
  assert.deepStrictEqual(must(tried?.lower).flow, {
    ...flow,
    arriving: arrivalClock(flow),
    people: [{ ...must(flow.people[0]), people: { count: 1, cards: [] }, asTimed: true }],
  });
  assert.ok(
    guessesOf(pilots(noLimits)).every(t => t.key !== 'limit:owner'),
    'someone off the main path is no guess, so is not tried',
  );
});

await c.check('when it moves the result it is marked, said, and sent with who to ask and the steps they do', () => {
  // one person, who works Monday to Friday round the clock (120 hours), busy 8 hours for each request, is busy 20% of that
  // at 3 a week, so requests seldom wait and nothing moves clearly, and 67% at 10 a week, so they often do; a line left at
  // the end of Friday waits through the weekend, which no limit works through
  const quiet = requests();
  assert.deepStrictEqual(
    must(guessAll(must(doneAll(quiet)))).effects.map(e => [e.key, e.matters, e.tried.map(t => [t.dir, t.value])]),
    [
      ['limit:ana', false, [['lower', 1]]],
      ['hours:', false, []],
    ],
  );
  const flow = requests({
    volume: {
      perWeek: 10,
      weeks: 10,
      one: 'request',
      many: 'requests',
      cards: ['v'],
      arrive: { at: 'office', cards: ['v'] },
    },
  });
  const got = must(guessAll(must(doneAll(flow))));
  assert.deepStrictEqual(
    got.effects.map(e => [e.key, e.matters, e.tried.map(t => [t.dir, t.value])]),
    [
      ['limit:ana', true, [['lower', 1]]],
      ['hours:', false, []],
    ],
  );
  assert.strictEqual(
    matterLine(flow, got),
    'If Ana were 1 person and not free for every request at once, at any hour, a typical request would take 7.3 hours longer.',
  );
  assert.strictEqual(
    effectLine(flow, must(got.effects[0])),
    'At 1 person, a typical request would take 7.3 hours longer.',
  );
  const facts = must(guessFacts(flow, got.effects));
  assert.deepStrictEqual(facts.guesses, [
    { kind: 'nolimit', who: 'Ana', steps: ['Check'] },
    { kind: 'hours', who: [], from: 9, to: 17 },
  ]);
  const read = readGuesses(facts);
  assert.ok(read.kind === 'ok', 'which Fenmyr reads');
  assert.strictEqual(
    guessItem(read.set, must(read.set.guesses[0])),
    'Ana: how many requests can be taken on in a week, or how many people do “Check”? Simulate guesses no limit.',
  );
});

await c.check('one person is held for a step’s work, or for the time of a step that says none', () => {
  const words = (flow: Flow) => matterLine(flow, must(guessAll(must(doneAll(flow)))));
  assert.strictEqual(
    words(contracts()),
    'If Legal were 1 person and not free for every contract at once, contracts would pile up in front of Legal.',
    'a review of 2 days that says no work holds them for a day of it, 8 hours, 48 a week of the 40 they work',
  );
  assert.strictEqual(
    words(contracts({ work: 2, workSaid: { cards: ['w'] } })),
    'None of the guesses changed the result much when tried lower and higher, alone or the biggest together.',
    'with 2 hours of work said they are held for that, 12 a week, which one person can take on',
  );
  assert.strictEqual(
    words(contracts({ work: 2, workSaid: { cards: ['w'] } }, 16)),
    'If Legal were 1 person and not free for every contract at once, a typical contract would take 3.5 hours longer.',
    'and 32 a week of the 40 they work, held for that and not for the 16 hours of the wait',
  );
});

// what the one person adds to each case, on average over the first 20 runs paired by case, and how long those cases waited in
// their line once they could have begun: a case of no limit begins in its person's hours and does up to a day of its time in
// them too, so the one person, held for that, makes it wait only for the person before it,
// give or take a fraction of an hour
const addsOf = (flow: Flow, who: string) => {
  const one = must(must(guessesOf(flow).find(t => t.guess.kind === 'nolimit')).lower).flow;
  let [adds, line, n] = [0, 0, 0];
  for (let run = 0; run < 20; run++) {
    const alone = new Map(simulate(one, run).cases.map(k => [k.n, k]));
    for (const k of simulate(flow, run).cases) {
      const tried = alone.get(k.n);
      if (k.hours === undefined || tried?.hours === undefined) continue;
      adds += tried.hours - k.hours;
      line += (tried.waited[who] ?? 0) - (tried.closed?.[who] ?? 0);
      n++;
    }
  }
  return [adds / n, line / n].map(x => x.toFixed(1));
};

await c.check('the one person adds only the wait in their line, unless they bring the cases in', () => {
  // Ana works 09:00 to 17:00, so a night follows every request, and Legal a review of 2 days, which a weekend falls in
  // requests come in by a system's step, so that Ana's check waits for Ana's hours with no limit too
  const own = requests();
  const ana: Flow = {
    ...own,
    people: [
      ...own.people.map(p => ({ ...p, hours: { from: 9, to: 17, cards: ['h'] } })),
      { ...must(own.people[0]), id: 'mail', name: 'Email', system: true, hours: undefined },
    ],
    steps: [{ ...must(own.steps[0]), id: 'arrive', name: 'Arrive', by: 'mail', takes: 0 }, ...own.steps],
    moves: [{ id: 'm0', from: 'arrive', to: ['check'], cards: [] }, ...own.moves],
  };
  assert.deepStrictEqual(addsOf(ana, 'ana'), ['20.9', '21.2'], 'not the nights between 17:00 and 09:00 as well');
  // with no step before it the check is how a request comes in, which waits for no day until a limit makes Ana staff
  const first = requests({ people: [{ ...ANA, hours: { from: 9, to: 17, cards: ['h'] } }] });
  assert.deepStrictEqual(addsOf(first, 'ana'), ['46.8', '21.2'], 'and the nights too for one who brings requests in');
  assert.deepStrictEqual(addsOf(contracts({}, 1), 'legal'), ['4.5', '4.4'], 'nor the weekends');
  assert.deepStrictEqual(
    addsOf(contracts({ work: 2, workSaid: { cards: ['w'] } }, 16), 'legal'),
    ['14.4', '14.4'],
    'and when the review says its work, held for that and no more',
  );
});

c.done();

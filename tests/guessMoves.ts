// Which guesses a Simulate result depends on, with no app. Each guess is tried lower and higher on the same cases: a share at
// half and one and a half times kept within 0 and 1, a number of cases and a step's time at half and double, changing only
// that number. The pilots flow's steps each take one time here, so how far they vary (tests/guessSpread.ts) is no guess. Each
// way runs on the result's own run numbers and is judged pair by pair as a tried change is (tests/guessPaired.ts): a guess
// matters when a way makes a typical case clearly faster or slower, or clearly starts or stops a line growing, as triage's and
// the assessment's shares do on the pilots flow. They are put in the order of how far they move the result, said as the line
// beside the headline and in the list (each kind's words are in tests/guessWords.ts), and sent to Fenmyr as facts (the most
// 12) only from inside its preview.
import assert from 'node:assert';
import { arrivalClock } from '../src/kit/process/engine/arriveHours.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { sharesAt } from '../src/kit/process/engine/shares.ts';
import { askAbout, guessFacts } from '../src/kit/process/views/guessFacts.ts';
import { mostMoved, shiftOf } from '../src/kit/process/views/guessMoves.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine, MARK, matterLine } from '../src/kit/process/views/guessWords.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { readGuesses } from '../src/shared/guessAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { type Raw, sim } from './support/simFlow.ts';
import { fixedTimes, part, personOf, pilots, pilotsDone } from './support/simPilots.ts';

const flow = pilots(fixedTimes);
const fixed = (edit: (raw: Raw) => void) => pilots(raw => edit(fixedTimes(raw)));
const asGiven = structuredClone(flow);
const must = <T>(x: T | undefined | null): T => {
  if (x === undefined || x === null) assert.fail('nothing worked out');
  return x;
};
const share = (f: Flow, step: string, choice: string) => sharesAt(f, step).find(s => s.choice === choice)?.share;
const guess = (f: Flow, key: string) => must(guessesOf(f).find(t => t.key === key));
const percent = (shift: number) => Math.round(shift * 100);

// a request that is accepted or refused by one person, with the split a guess and how long the check takes said by a card
const REQUESTS: Raw = {
  v: 1,
  name: 'Requests',
  people: [{ id: 'ana', name: 'Ana' }],
  steps: [{ id: 'check', name: 'Check', by: 'ana', takes: 2, takesSaid: { cards: ['t'] } }],
  ends: [
    { id: 'yes', name: 'Yes' },
    { id: 'no', name: 'No' },
  ],
  moves: [
    { id: 'm1', from: 'check', to: 'yes', choice: 'Accept' },
    { id: 'm2', from: 'check', to: 'no', choice: 'Reject' },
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
};
const requests = (more: Raw = {}): Flow => readFlow(fixedTimes({ ...structuredClone(REQUESTS), ...more }));

const c = checks();

await c.check(
  'the pilots flow guesses two shares, a step time and the hours people work, each tried lower and higher',
  () => {
    const found = guessesOf(flow);
    assert.deepStrictEqual(
      found.map(t => t.key),
      ['choice:triage:Decline', 'takes:detail', 'choice:assessment:Decline', 'hours:'],
    );
    const [triage, , assessment] = found;
    assert.deepStrictEqual(
      [triage?.lower?.value, triage?.higher?.value],
      [0.1, 0.3],
      'triage declines 20%: half, and one and a half',
    );
    assert.deepStrictEqual([assessment?.lower?.value, assessment?.higher?.value], [0.075, 0.225]);
    assert.deepStrictEqual(asGiven, flow, 'the flow it was given is as it was');
    assert.strictEqual(share(must(assessment?.higher).flow, 'assessment', 'Decline'), 0.225);
    assert.strictEqual(
      share(must(assessment?.higher).flow, 'assessment', 'Pass on'),
      0.775,
      'and the choice that takes what is left follows',
    );
  },
);

await c.check('the number is all that changes, so the cases are the same ones', () => {
  const lower = must(guess(flow, 'choice:assessment:Decline').lower).flow;
  const [a, b] = [madeCases(flow, 7), madeCases(lower, 7)];
  assert.strictEqual(a.length, b.length);
  assert.deepStrictEqual(
    b.map(m => [m.at, m.kase.name]),
    a.map(m => [m.at, m.kase.name]),
  );
  assert.deepStrictEqual(
    { ...lower, moves: flow.moves },
    { ...flow, arriving: arrivalClock(flow) },
    'nothing else of the flow changed, and the cases still come in at its hours',
  );
});

await c.check('a share is kept within 0 and 1, and a way that changes nothing is left out', () => {
  const at = (of: number) =>
    guessesOf(
      fixed(raw => {
        const moves = raw.moves;
        if (!Array.isArray(moves)) throw new Error('no moves');
        const m = moves.find(x => x.id === 'assess-decline');
        m.share = { of, cards: [] };
      }),
    ).find(t => t.key === 'choice:assessment:Decline');
  assert.strictEqual(at(0.9)?.higher?.value, 1, '90% one and a half times is 100%');
  assert.strictEqual(at(1)?.higher, undefined, 'at 100% there is no higher');
  assert.ok(at(1)?.lower, 'and a lower');
  assert.deepStrictEqual([at(0)?.lower, at(0)?.higher], [undefined, undefined], 'at 0 neither');
});

await c.check('a number of cases is tried at half and double, and a flow that can’t take a way leaves it out', () => {
  const many = fixed(raw => {
    Object.assign(part(raw, 'volume'), { cards: [] });
    personOf(raw, 'legal').handles = { cases: 3, per: 'week', cards: [] };
    personOf(raw, 'board').meets = { everyWeeks: 4, upTo: 10, cards: [] };
  });
  const got = (key: string) => {
    const t = guess(many, key);
    return [t.lower?.value, t.higher?.value];
  };
  assert.deepStrictEqual(got('volume'), [3, 12]);
  assert.deepStrictEqual(got('limit:legal'), [1.5, 6]);
  assert.deepStrictEqual(got('limit:board'), [5, 20], 'what a meeting takes, and not how often it is held');
  assert.strictEqual(
    must(guess(many, 'limit:legal').higher).flow.people.find(p => p.id === 'legal')?.handles?.per,
    'week',
  );
  const big = pilots(raw => Object.assign(part(raw, 'volume'), { perWeek: 150, weeks: 10, cards: [] }));
  assert.strictEqual(guess(big, 'volume').higher, undefined, '300 a week for 10 weeks is more cases than are made');
  assert.strictEqual(guess(big, 'volume').lower?.value, 75);
  const few = pilots(raw => Object.assign(part(raw, 'volume'), { perWeek: 0.03, weeks: 26, cards: [] }));
  assert.strictEqual(guess(few, 'volume').lower, undefined, 'and half of 0.03 a week makes no case at all');
});

await c.check('a guess about how a field varies has nothing to try, and is still listed', () => {
  const asked = readFlow(sim({ volume: { perWeek: 3, weeks: 10, cards: [] } }));
  const fields = guessesOf(asked).filter(t => t.guess.kind === 'field');
  assert.ok(fields.length > 0, 'the amount that a move reads is a guess');
  for (const t of fields) assert.deepStrictEqual([t.lower, t.higher], [undefined, undefined]);
});

const done = pilotsDone(fixedTimes);
const guessed = must(guessAll(done));
const effect = (key: string) => must(guessed.effects.find(e => e.key === key));

await c.check('on the pilots flow fewer declined by triage or the assessment stops a line growing', () => {
  assert.strictEqual(sayOf(done).headline, 'Ideas pile up in front of Legal, then Governance board');
  assert.deepStrictEqual(guessed.headline, { kind: 'grows', people: ['legal', 'board'] }, 'the guesses start from it');
  const lines = (key: string) => effect(key).tried.map(w => [w.dir, w.tried.sure, w.tried.started, w.tried.stopped]);
  assert.deepStrictEqual(
    lines('choice:triage:Decline'),
    [
      ['lower', 'slower', [], []],
      ['higher', 'faster', [], ['legal', 'board']],
    ],
    'a third more declined takes both lines under what their people can take',
  );
  assert.deepStrictEqual(lines('choice:assessment:Decline'), [
    ['lower', 'slower', [], []],
    ['higher', 'faster', [], ['legal']],
  ]);
  assert.deepStrictEqual(
    [effect('choice:triage:Decline'), effect('choice:assessment:Decline')].map(e =>
      e.tried.map(w => percent(shiftOf(w.tried))),
    ),
    [
      [-54, 45],
      [-18, 24],
    ],
    'the share of the middle pair’s typical time each way saves, lower then higher',
  );
});

await c.check(
  'they are in the order of how far they move the result, and the mark is on those that could change it',
  () => {
    assert.deepStrictEqual(
      guessed.effects.map(e => [e.key, e.matters]),
      [
        ['choice:triage:Decline', true],
        ['choice:assessment:Decline', true],
        ['hours:', false],
        ['takes:detail', false],
      ],
      'the time the idea owner takes moves nothing clearly: most ideas are never sent back to them; nor do the hours',
    );
    assert.deepStrictEqual(
      guessed.effects.map(e => mostMoved(e)).map(w => [w?.dir, w?.tried.queueMoved]),
      [
        ['higher', true],
        ['higher', true],
        ['lower', false],
        ['lower', false],
      ],
    );
    assert.strictEqual(MARK, 'Could change the result');
  },
);

await c.check(
  'they are in the order of the effect and not of the flow: with the assessment declining half, it is first',
  () => {
    const half = (raw: Raw) => {
      const moves = raw.moves;
      if (!Array.isArray(moves)) throw new Error('no moves');
      moves.find(m => m.id === 'assess-decline').share = { of: 0.5, cards: [] };
    };
    const asked = fixed(half);
    const got = must(guessAll(must(doneAll(asked))));
    assert.deepStrictEqual(
      got.effects.map(e => [e.key, e.matters]),
      [
        ['choice:assessment:Decline', true],
        ['choice:triage:Decline', true],
        ['takes:detail', false],
        ['hours:', false],
      ],
      'the flow has triage first',
    );
    assert.deepStrictEqual(
      guessesOf(asked).map(t => t.key),
      ['choice:triage:Decline', 'takes:detail', 'choice:assessment:Decline', 'hours:'],
    );
    assert.strictEqual(
      matterLine(asked, got),
      'If “Assess the pilot” led to “Decline” 25% of the time and not 50%, ideas would pile up in front of Governance board.',
    );
    assert.deepStrictEqual(
      must(guessFacts(asked, got.effects)).guesses.flatMap(g => (g.kind === 'share' ? [[g.step, g.share]] : [])),
      [
        ['Assess the pilot', 0.5],
        ['Triage the idea', 0.2],
      ],
      'and so it is in the facts that are sent',
    );
  },
);

await c.check('a guess that moves nothing is not marked, and says so when none moved it', () => {
  // Ana does what every request reaches, so she is given a limit a card says, loose enough that nobody waits, and hours a
  // card says, since a request that comes in at night waits for her
  const hours = { from: 9, to: 17, cards: ['h'] };
  const split = requests({
    people: [{ id: 'ana', name: 'Ana', hours, handles: { cases: 10, per: 'day', cards: ['h'] } }],
  });
  const none = must(guessAll(must(doneAll(split))));
  assert.deepStrictEqual(
    none.effects.map(e => [e.key, e.matters, e.tried.length]),
    [
      ['choice:check:Accept', false, 2],
      ['choice:check:Reject', false, 2],
      ['hours:', false, 0],
    ],
    'a split between ends that take as long, with nobody waiting, and an office day to come in in that has no hours to try',
  );
  assert.deepStrictEqual(none.together, [], 'the two choices at Check are one guess, so nothing is tried together');
  assert.strictEqual(
    matterLine(split, none),
    'None of the guesses changed the result much when tried lower and higher.',
  );
  // one that does and one that doesn't: how many come in decides the queue, and the split doesn't, as all wait for a meeting
  const busy = requests({
    people: [{ id: 'ana', name: 'Ana', hours, meets: { everyWeeks: 1, upTo: 3, cards: ['h'] } }],
    volume: { perWeek: 2, weeks: 10, one: 'request', many: 'requests', arrive: { at: 'office', cards: ['v'] } },
  });
  const both = must(guessAll(must(doneAll(busy))));
  assert.deepStrictEqual(
    both.effects.map(e => [e.key, e.matters]),
    [
      ['choice:check:Accept', false],
      ['choice:check:Reject', false],
      ['volume', true],
      ['hours:', false],
    ].toSorted((a, b) => Number(b[1]) - Number(a[1])),
    'only the volume is marked, and comes first though the split is first in the flow',
  );
});

await c.check('the line beside the headline names the one that moves it most, and what it does', () => {
  assert.strictEqual(
    matterLine(flow, guessed),
    'If “Triage the idea” led to “Decline” 30% of the time and not 20%, ideas would no longer pile up in front of Legal or Governance board.',
  );
  assert.strictEqual(
    effectLine(flow, effect('choice:assessment:Decline')),
    'At 22.5%, ideas would no longer pile up in front of Legal.',
    'in the list, a line for each, at the number that moves it most',
  );
});

await c.check('the facts are each guess in that order with who to ask, and no more than 12 are sent', () => {
  const facts = must(guessFacts(flow, guessed.effects));
  assert.deepStrictEqual(facts, {
    process: 'AI pilot ideas',
    one: 'idea',
    many: 'ideas',
    guesses: [
      { kind: 'share', step: 'Triage the idea', who: 'Triage team', choice: 'Decline', share: 0.2 },
      { kind: 'share', step: 'Assess the pilot', who: 'Assessment team', choice: 'Decline', share: 0.15 },
      {
        kind: 'hours',
        who: ['Idea owner', 'Triage team', 'Assessment team', 'Security', 'Legal', 'Governance board'],
        from: 9,
        to: 17,
      },
      { kind: 'takes', step: 'Add the missing detail', who: 'Idea owner', hours: 48 },
    ],
    more: 0,
  });
  assert.strictEqual(readGuesses(facts).kind, 'ok', 'which Fenmyr reads');
  const system = fixed(raw => {
    const people = raw.people;
    if (!Array.isArray(people)) throw new Error('no people');
    for (const p of people) if (p.id === 'assessors') p.system = true;
  });
  const asked = must(guessFacts(system, must(guessAll(must(doneAll(system)))).effects));
  assert.ok(
    asked.guesses.every(g => g.kind !== 'share' || (g.step === 'Assess the pilot') === (g.who === undefined)),
    'a system is nobody to ask',
  );
  // 8 steps of two choices with no number, each with a time and a spread nobody gave, are 32 guesses, and Ana's no limit and
  // the office day cases come in in are two more
  const steps = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, name: `Step ${i}`, by: 'ana', takes: 1 }));
  const wide = readFlow({
    v: 1,
    name: 'Wide',
    people: [{ id: 'ana', name: 'Ana' }],
    steps,
    ends: [{ id: 'end', name: 'End' }],
    moves: steps.flatMap((s, i) => [
      { id: `${s.id}-a`, from: s.id, to: i === 7 ? 'end' : `s${i + 1}`, choice: 'Yes' },
      { id: `${s.id}-b`, from: s.id, to: 'end', choice: 'No' },
    ]),
    cases: [{ id: 'k', name: 'K' }],
    volume: { perWeek: 1, weeks: 10, cards: ['v'], arrive: { at: 'office', cards: ['v'] } },
  });
  const sent = must(guessFacts(wide, must(guessAll(must(doneAll(wide)))).effects));
  assert.strictEqual(sent.guesses.length, 12);
  assert.strictEqual(sent.more, 22);
  assert.strictEqual(readGuesses(sent).kind, 'ok');
});

await c.check('the kit sends the guesses only from inside Fenmyr’s preview, as a guesses message', () => {
  const facts = must(guessFacts(flow, guessed.effects));
  const sent: unknown[] = [];
  const postMessage = (m: unknown, to: unknown) => {
    sent.push([m, to]);
  };
  const page = {};
  Reflect.set(globalThis, 'window', page);
  Reflect.set(globalThis, 'parent', page);
  try {
    askAbout(facts);
    assert.deepStrictEqual(sent, [], 'a page that is its own parent is no preview');
    Reflect.set(globalThis, 'parent', { postMessage });
    askAbout(facts);
    assert.deepStrictEqual(sent, [[{ fenmyrPreview: true, type: 'guesses', guesses: facts }, '*']]);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'parent');
  }
});

c.done();
console.log('GUESS MOVES OK');

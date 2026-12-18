// Which guesses a Simulate result depends on, with no app. Each guess is tried lower and higher on the same cases: a share at half
// and one and a half times kept within 0 and 1, a number of cases and a step's time at half and double, and what changes is only
// that number. The pilots flow's steps each take one time on every visit here, so how far they vary (tests/guessSpread.ts) is no
// guess. A guess matters when either way moves the queue the headline is about or the typical time by more than a fifth: on the
// pilots flow the assessment's share does, and so does triage's, while a split that changes nothing is not marked. They are put in
// the order of how far they move the result, said in words as the line beside the headline and in the list, sent to Fenmyr as
// facts (the most 12, and how many were left out) only from inside its preview, and tried a few runs at a time to the same answer.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { sharesAt } from '../src/kit/process/engine/shares.ts';
import { askAbout, guessFacts } from '../src/kit/process/views/guessFacts.ts';
import {
  type Effect,
  type Guessed,
  type Look,
  MATTERS,
  mostMoved,
  triedOf,
} from '../src/kit/process/views/guessMoves.ts';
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
  volume: { perWeek: 3, weeks: 10, one: 'request', many: 'requests', cards: ['v'] },
};
const requests = (more: Raw = {}): Flow => readFlow(fixedTimes({ ...structuredClone(REQUESTS), ...more }));

const c = checks();

await c.check('the pilots flow guesses two shares and a step time, each tried lower and higher', () => {
  const found = guessesOf(flow);
  assert.deepStrictEqual(
    found.map(t => t.key),
    ['choice:triage:Decline', 'takes:detail', 'choice:assessment:Decline'],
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
});

await c.check('the number is all that changes, so the cases are the same ones', () => {
  const lower = must(guess(flow, 'choice:assessment:Decline').lower).flow;
  const [a, b] = [madeCases(flow, 7), madeCases(lower, 7)];
  assert.strictEqual(a.length, b.length);
  assert.deepStrictEqual(
    b.map(m => [m.at, m.kase.name]),
    a.map(m => [m.at, m.kase.name]),
  );
  assert.deepStrictEqual({ ...lower, moves: flow.moves }, flow, 'nothing else of the flow changed');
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
const keys = guessed.effects.map(e => e.key);
const effect = (key: string) => must(guessed.effects.find(e => e.key === key));

await c.check('on the pilots flow the assessment’s share changes the queue, and triage’s moves it further', () => {
  assert.strictEqual(sayOf(done).headline, 'Ideas pile up in front of Legal, then Governance board');
  // the guesses are tried on the first 20 runs, where Legal's line grows in fewer than 9 in 10 of them
  assert.deepStrictEqual(guessed.base.queue, { kind: 'grows', people: ['board'] });
  const assess = effect('choice:assessment:Decline');
  assert.strictEqual(assess.matters, true);
  const [lower, higher] = ['lower', 'higher'].map(d => must(assess.tried.find(t => t.dir === d)));
  assert.deepStrictEqual([lower?.queueMoved, higher?.queueMoved], [true, false]);
  assert.deepStrictEqual(
    lower?.look.queue,
    { kind: 'grows', people: ['legal', 'board'] },
    'Legal’s line grows too when fewer are declined',
  );
  assert.ok(
    Math.abs(percent(must(higher).shift)) > MATTERS * 100 - 1,
    'and the typical time moves by more than a fifth when more are',
  );
  const triage = effect('choice:triage:Decline');
  assert.strictEqual(triage.matters, true);
  assert.deepStrictEqual(must(triage.tried.find(t => t.dir === 'higher')).look.queue, {
    kind: 'waits',
    people: ['board'],
  });
  assert.deepStrictEqual(
    [triage, assess].map(e => e.tried.map(t => percent(t.shift))),
    [
      [55, -48],
      [19, -27],
    ],
    'the percent the typical time moves, lower then higher',
  );
});

await c.check(
  'they are in the order of how far they move the result, and the mark is on those that could change it',
  () => {
    assert.deepStrictEqual(keys, ['choice:triage:Decline', 'choice:assessment:Decline', 'takes:detail']);
    const moved = guessed.effects.map(e => mostMoved(e));
    assert.deepStrictEqual(
      moved.map(t => [t?.queueMoved, percent(t?.shift ?? 0)]),
      [
        [true, 55],
        [true, 19],
        [false, 1],
      ],
      'the time the idea owner takes moves neither much: most ideas are never sent back to them',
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
      ],
      'the flow has triage first',
    );
    assert.deepStrictEqual(
      guessesOf(asked).map(t => t.key),
      ['choice:triage:Decline', 'takes:detail', 'choice:assessment:Decline'],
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
  // Ana does what every request reaches, so she is given a limit a card says, loose enough that nobody waits
  const split = requests({ people: [{ id: 'ana', name: 'Ana', handles: { cases: 10, per: 'day', cards: ['h'] } }] });
  const none = must(guessAll(must(doneAll(split))));
  assert.deepStrictEqual(
    none.effects.map(e => [e.key, e.matters, e.tried.length]),
    [
      ['choice:check:Accept', false, 2],
      ['choice:check:Reject', false, 2],
    ],
    'a split between ends that take as long, with nobody waiting',
  );
  assert.strictEqual(
    matterLine(split, none),
    'None of the guesses changed the result much when tried lower and higher.',
  );
  // one that does and one that doesn't: how many come in decides the queue, and the split doesn't, as all wait for a meeting
  const busy = requests({
    people: [{ id: 'ana', name: 'Ana', meets: { everyWeeks: 1, upTo: 3, cards: ['h'] } }],
    volume: { perWeek: 2, weeks: 10, one: 'request', many: 'requests' },
  });
  const both = must(guessAll(must(doneAll(busy))));
  assert.deepStrictEqual(
    both.effects.map(e => [e.key, e.matters]),
    [
      ['choice:check:Accept', false],
      ['choice:check:Reject', false],
      ['volume', true],
    ].toSorted((a, b) => Number(b[1]) - Number(a[1])),
    'only the volume is marked, and comes first though the split is first in the flow',
  );
});

await c.check('the line beside the headline names the one that moves it most, and what it does', () => {
  assert.strictEqual(
    matterLine(flow, guessed),
    'If “Triage the idea” led to “Decline” 10% of the time and not 20%, ideas would pile up in front of Legal, then Governance board.',
  );
  assert.strictEqual(
    effectLine(flow, guessed.base, effect('choice:assessment:Decline')),
    'At 7.5%, ideas would pile up in front of Legal, then Governance board.',
    'in the list, a line for each, at the number that moves it most',
  );
});

// the words for each kind of guess and each thing a way of trying one can do, from looks put together
await c.check('every kind of guess says what it is of, and each kind of result says where the queue went', () => {
  const many = fixed(raw => {
    Object.assign(part(raw, 'volume'), { cards: [] });
    personOf(raw, 'legal').handles = { cases: 3, per: 'week', cards: [] };
    personOf(raw, 'board').meets = { everyWeeks: 4, upTo: 10, cards: [] };
  });
  const base: Look = { queue: { kind: 'grows', people: ['legal'] }, typical: 168 * 10 };
  const effectAt = (key: string, value: number, look: Look) => {
    const t = guess(many, key);
    const e: Effect = { key, guess: t.guess, tried: [triedOf('higher', value, look, base)], matters: true };
    return { e, g: { end: null, base, effects: [e] } satisfies Guessed };
  };
  const gone: Look = { queue: { kind: 'none', people: [] }, typical: 168 * 10 };
  const faster: Look = { queue: base.queue, typical: 168 * 4 };
  const waits: Look = { queue: { kind: 'waits', people: ['board'] }, typical: 168 * 10 };
  const lines = [
    [effectAt('volume', 12, gone), 'If ideas came in 12 a week and not 6, nothing would pile up.'],
    [
      effectAt('limit:legal', 6, faster),
      'If Legal handled 6 a week and not 3, half of the ideas would be done within 4 weeks and not 10 weeks.',
    ],
    [
      effectAt('limit:board', 20, waits),
      'If Governance board took up to 20 at a meeting and not 10, ideas would wait longest for Governance board.',
    ],
  ] as const;
  for (const [{ g }, words] of lines) assert.strictEqual(matterLine(many, g), words);
  assert.strictEqual(
    effectLine(many, base, effectAt('limit:legal', 6, faster).e),
    'At 6 a week, half of the ideas would be done within 4 weeks and not 10 weeks.',
  );
  const moved = effectAt('limit:legal', 6, {
    queue: { kind: 'grows', people: ['legal', 'board'] },
    typical: 168 * 10,
  }).e;
  assert.strictEqual(moved.tried[0]?.queueMoved, true);
  assert.strictEqual(
    effectLine(many, base, moved),
    'At 6 a week, ideas would pile up in front of Legal, then Governance board.',
  );
  // 10 weeks and 2 hours reads as 10 weeks, which is no time to set against 10 weeks
  const hair = effectAt('limit:legal', 6, { queue: base.queue, typical: 168 * 10 + 2 }).e;
  assert.strictEqual(
    effectLine(many, base, hair),
    'At 6 a week, it would make no clear difference to how long ideas take.',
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
  // 8 steps of two choices with no number, each with a time and a spread nobody gave, are 32 guesses, and Ana's no limit is another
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
    volume: { perWeek: 1, weeks: 10, cards: ['v'] },
  });
  const sent = must(guessFacts(wide, must(guessAll(must(doneAll(wide)))).effects));
  assert.strictEqual(sent.guesses.length, 12);
  assert.strictEqual(sent.more, 21);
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

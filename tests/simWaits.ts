// How long a process's cases wait, as Simulate tells Fenmyr after each result and as the board's cards then say it, with no
// app. On the AI pilot ideas flow, which says nothing of work, each person with a limit and a card has their wait over the
// runs, Legal's and the Governance board's lines keep growing, and a step its person does alone has that person's wait; the
// idea owner, who has no limit, has none. On the repairs flow, which says what is work, a step's wait is the runs' own wait in
// line before it, and a step that waits for nobody (the parts that come from a supplier) has no mark though its person's line
// grows. Fenmyr reads what the frame sent all or none: malformed, too many, too long or a range that isn't one is refused
// with a line. The words lead with the range in the unit Simulate uses, and each mark goes on the first of its cards that is
// on the board, a person's before a step's. A person whose wait is the one marked step of theirs names that step, and the
// board says that wait once, on the step, the person's card saying only that their line piles up when it does; a lane with
// two steps that wait still says its wait in all beside theirs. A wait with hours in it before its role's day begins, which more
// people wouldn't shorten, is sent split into those and the wait in line, so the pill's two parts add up to the wait the headline
// uses; a role that meets has no such hours, and a split that isn't two ranges is refused with the rest.
import assert from 'node:assert';
import fs from 'node:fs';
import { simulate } from '../src/kit/process/engine/simulate.ts';
import { type Done, doneAll, doneOf } from '../src/kit/process/views/simDone.ts';
import { type WaitFacts, waitFacts } from '../src/kit/process/views/waitFacts.ts';
import type { Card } from '../src/shared/model.ts';
import {
  MAX_WAIT_CARDS,
  MAX_WAIT_PEOPLE,
  MAX_WAIT_STEPS,
  MAX_WAITS_JSON,
  readSimWaits,
  type SimWaits,
  type WaitPart,
  waitMarks,
  waitWords,
} from '../src/shared/simWaits.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { pilotCards } from './support/simCards.ts';
import { ANY_HOUR, contractsRaw, work } from './support/simContracts.ts';
import { personOf, pilotsRaw, stepOf } from './support/simPilots.ts';

const need = <T>(x: T | undefined): T => {
  if (x === undefined) assert.fail('nothing worked out');
  return x;
};
const pilots = need(doneAll(readFlow(pilotsRaw())));
const repairs = need(doneAll(readFlow(JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8')))));
const tick = (h: number) => Math.round(h * 1e6) / 1e6;
const ticked = (s: { middle: number; low: number; high: number }) => ({
  middle: tick(s.middle),
  low: tick(s.low),
  high: tick(s.high),
});
const personWait = (d: Done, person: string) => ticked(need(d.over.people.find(p => p.person === person)?.wait));
const read = (x: unknown): SimWaits => {
  const got = readSimWaits(x);
  if (got.kind === 'refused') assert.fail(got.why);
  return got.waits;
};

const c = checks();

await c.check('the pilots flow: each person with a limit and a card has their wait over the runs', () => {
  const f = waitFacts(pilots);
  assert.deepStrictEqual(
    f.people.map(p => [p.cards, p.growing]),
    [
      [['triage-team'], false],
      [['assessment-team'], false],
      [['security-team'], false],
      [['legal-team'], true],
      [['governance-board'], true],
    ],
  );
  for (const [i, person] of ['triage', 'assessors', 'security', 'legal', 'board'].entries())
    assert.deepStrictEqual(f.people[i]?.wait, personWait(pilots, person), person);
});

await c.check('and a step its person does alone has that person’s wait; the idea owner’s has none', () => {
  const f = waitFacts(pilots);
  assert.deepStrictEqual(
    f.steps.map(s => [s.cards, s.growing]),
    [
      [['triage-step'], false],
      [['assessment-step'], false],
      [['security-step'], false],
      [['legal-step'], true],
      [['board-step'], true],
    ],
  );
  assert.deepStrictEqual(f.steps[3]?.wait, personWait(pilots, 'legal'));
  assert.ok(!f.steps.some(s => s.cards.includes('detail-step')), 'Add the missing detail waits for nobody');
});

await c.check('the repairs flow: a step’s wait is the runs’ own wait in line before it', () => {
  const f = waitFacts(repairs);
  // worked out apart: in each run, the hours the finished cases that went through the visit waited in line for it, over them
  const each = repairs.results.map(r => {
    const through = r.cases.filter(
      x => x.end !== undefined && x.hours !== undefined && !x.cut && x.path.includes('visit'),
    );
    const line = (r.steps ?? []).filter(t => t.step === 'visit').reduce((sum, t) => sum + t.line, 0);
    return line / through.length;
  });
  const sorted = each.toSorted((a, b) => a - b);
  const at = (pct: number) => sorted[Math.ceil((pct * sorted.length) / 100) - 1] ?? -1;
  const visit = f.steps.find(s => s.cards.includes('visit-step'));
  assert.deepStrictEqual(visit?.wait, ticked({ middle: at(50), low: at(10), high: at(90) }));
  assert.strictEqual(visit?.growing, true, 'the fixer’s line keeps growing');
  assert.ok(
    !f.steps.some(s => s.cards.includes('parts-step')),
    'waiting for parts holds up no line, so it has no mark',
  );
  assert.ok(!f.steps.some(s => s.cards.includes('start')), 'reporting it waits for nobody');
});

await c.check('Fenmyr reads what the kit sends as it is', () => {
  for (const d of [pilots, repairs]) {
    const f = waitFacts(d);
    assert.deepStrictEqual(read(JSON.parse(JSON.stringify(f))), f);
  }
});

// the contracts flow of 2 people reviewing for 2 days, with 2 hours of work, coming in at any hour of any day so that some wait
// for Legal's day to begin, with a card on Legal and on its review as the board gives them, so that each can carry a mark
const cardedContracts = () => {
  const raw = contractsRaw(2, work(2), [], ANY_HOUR);
  personOf(raw, 'legal').cards = ['legal-lane'];
  stepOf(raw, 'review').cards = ['review-step'];
  return readFlow(raw);
};
const partsOf = (f: WaitFacts) => [...f.steps, ...f.people];

await c.check('the pill’s parts add up to the wait the headline uses', () => {
  for (const flow of [cardedContracts(), readFlow(pilotsRaw())]) {
    // on one run the spreads are that run's figures, which add up; over many the middle of a sum isn't the sum of middles
    const done = need(doneOf(flow, [simulate(flow, 0)]));
    const f = waitFacts(done);
    const split = partsOf(f).filter(p => p.split);
    assert.ok(split.length > 0, `a part of the flow of ${flow.people.length} people has its wait split`);
    for (const p of split) {
      const { line, day } = need(p.split);
      assert.ok(
        Math.abs(line.middle + day.middle - p.wait.middle) < 1e-5,
        `${p.cards[0]}: ${line.middle} + ${day.middle}`,
      );
      assert.ok(day.high > 0.05, `${p.cards[0]}: the hours before the day begins are worth saying`);
    }
    for (const p of f.people.filter(x => x.split)) {
      const who = flow.people.find(x => x.cards.includes(p.cards[0] ?? ''));
      const inLine = need(done.over.people.find(x => x.person === who?.id)?.inLine);
      assert.deepStrictEqual(p.split?.line, ticked(inLine), `${who?.id}: the part in line is the headline’s`);
    }
  }
});

await c.check(
  'Legal reviewing 2 hours of work waits hours for its day to begin and barely any in line; a role that meets has no split',
  () => {
    const review = waitFacts(need(doneAll(cardedContracts()))).steps.find(s => s.cards.includes('review-step'));
    assert.ok((review?.split?.day.middle ?? 0) > 14, 'the review waits more than 14 hours for Legal’s day to begin');
    assert.ok((review?.split?.line.high ?? 2) < 1, 'and 8 in 10 runs wait under an hour in line');
    const f = waitFacts(pilots);
    for (const card of ['governance-board', 'board-step'])
      assert.ok(!partsOf(f).find(p => p.cards.includes(card))?.split, `${card} has no split`);
    assert.ok(
      f.steps.some(s => s.split),
      'the other teams of the pilots do',
    );
  },
);

const part = (more: Record<string, unknown> = {}) => ({
  cards: ['a'],
  wait: { middle: 2, low: 1, high: 3 },
  growing: false,
  ...more,
});
const sent = (more: Record<string, unknown> = {}) => ({ steps: [part()], people: [], ...more });

await c.check('what isn’t waits, or is too many or too long, is refused as a whole with a line', () => {
  const bad: [string, unknown][] = [
    ['nothing', undefined],
    ['a list', []],
    ['words', 'ideas'],
    ['steps not a list', sent({ steps: {} })],
    ['no people', sent({ people: undefined })],
    ['a step that isn’t one', sent({ steps: [part(), 3] })],
    ['a card that isn’t an id', sent({ steps: [part({ cards: [7] })] })],
    ['an empty card id', sent({ steps: [part({ cards: [''] })] })],
    ['a card id too long', sent({ steps: [part({ cards: ['x'.repeat(65)] })] })],
    [
      'too many cards',
      sent({ steps: [part({ cards: Array.from({ length: MAX_WAIT_CARDS + 1 }, (_, i) => `c${i}`) })] }),
    ],
    ['a wait below 0', sent({ steps: [part({ wait: { middle: 2, low: -1, high: 3 } })] })],
    ['a wait that isn’t a number', sent({ steps: [part({ wait: { middle: Number.NaN, low: 1, high: 3 } })] })],
    ['a wait over ten years', sent({ steps: [part({ wait: { middle: 2, low: 1, high: 24 * 3661 } })] })],
    ['a range the wrong way round', sent({ steps: [part({ wait: { middle: 2, low: 3, high: 1 } })] })],
    ['a middle outside its range', sent({ steps: [part({ wait: { middle: 5, low: 1, high: 3 } })] })],
    ['growing that isn’t yes or no', sent({ steps: [part({ growing: 'yes' })] })],
    ['a step that isn’t a place', sent({ people: [part({ inStep: 0.5 })] })],
    ['a step that isn’t sent', sent({ people: [part({ inStep: 1 })] })],
    ['too many steps', sent({ steps: Array.from({ length: MAX_WAIT_STEPS + 1 }, () => part()) })],
    ['too many people', sent({ people: Array.from({ length: MAX_WAIT_PEOPLE + 1 }, () => part()) })],
    ['too long', sent({ steps: [part({ cards: ['x'.repeat(60)] })], pad: 'x'.repeat(MAX_WAITS_JSON) })],
  ];
  for (const [what, x] of bad) {
    const got = readSimWaits(x);
    assert.strictEqual(got.kind, 'refused', what);
    if (got.kind === 'refused') assert.match(got.why, /none are shown on the board|so none are\./, what);
  }
  assert.strictEqual(readSimWaits(sent({ steps: [], people: [] })).kind, 'ok', 'a process with no waits is read');
  assert.strictEqual(readSimWaits(sent({ people: [part({ inStep: 0 })] })).kind, 'ok', 'a step that is sent is read');
});

const spread = (middle: number, low: number, high: number) => ({ middle, low, high });
const halves = (more: Record<string, unknown> = {}) => ({ line: spread(0.2, 0.1, 0.3), day: spread(8, 7, 9), ...more });

await c.check('a split is kept as sent, on a step or a person, and facts with no split read as before', () => {
  const both = halves();
  const got = read(sent({ steps: [part({ split: both })], people: [part({ split: both, inStep: 0 })] }));
  assert.deepStrictEqual(got.steps[0]?.split, both);
  assert.deepStrictEqual(got.people[0]?.split, both);
  assert.ok(!('split' in need(read(sent()).steps[0])), 'a part with no split has none');
});

await c.check('a split that isn’t two ranges is refused as a whole', () => {
  const bad: [string, unknown][] = [
    ['nothing but null', null],
    ['words', 'later'],
    ['a list', []],
    ['no day', { line: spread(0.2, 0.1, 0.3) }],
    ['no line', { day: spread(8, 7, 9) }],
    ['a line with its low above its middle', halves({ line: spread(0.2, 0.3, 0.4) })],
    ['a day with its middle above its high', halves({ day: spread(10, 7, 9) })],
    ['a day below 0', halves({ day: spread(8, -1, 9) })],
    ['a line over ten years', halves({ line: spread(2, 1, 24 * 3661) })],
    ['a day that isn’t a number', halves({ day: spread(Number.NaN, 7, 9) })],
  ];
  for (const [what, x] of bad) {
    for (const sentOf of [(p: unknown) => sent({ steps: [p] }), (p: unknown) => sent({ people: [p] })]) {
      const got = readSimWaits(sentOf(part({ split: x })));
      assert.strictEqual(got.kind, 'refused', what);
      if (got.kind === 'refused') assert.match(got.why, /none are shown on the board/, what);
    }
  }
});

await c.check(
  'the most steps and people, each with a split and its cards, are read, though they are over 30,000 characters',
  () => {
    const full = () => part({ cards: [0, 1, 2, 3, 4, 5, 6, 7].map(i => `card-${i}`.padEnd(30, 'x')), split: halves() });
    const most = sent({
      steps: Array.from({ length: MAX_WAIT_STEPS }, full),
      people: Array.from({ length: MAX_WAIT_PEOPLE }, full),
    });
    const length = JSON.stringify(most).length;
    assert.ok(
      length > 30_000 && length <= MAX_WAITS_JSON,
      `${length} characters is over the old cap and under the new one`,
    );
    assert.strictEqual(readSimWaits(most).kind, 'ok');
  },
);

const hours = (middle: number, low: number, high: number, growing = false): WaitPart => ({
  cards: ['a'],
  wait: { middle, low, high },
  growing,
});

await c.check('the words lead with the range, in the unit Simulate tells the middle in', () => {
  assert.deepStrictEqual(waitWords(hours(29.08, 22.23, 39.72), false), {
    shown: 'Waits 22.2 to 39.7 hours',
    day: '',
    more: '29.1 hours in the middle run',
  });
  assert.deepStrictEqual(waitWords(hours(72, 30, 100), true), {
    shown: 'Waits 1.3 to 4.2 days in all',
    day: '',
    more: '3 days in the middle run',
  });
  assert.deepStrictEqual(waitWords(hours(462.8, 242.3, 810.5, true), true), {
    shown: 'Piles up: waits 1.4 to 4.8 weeks in all',
    day: '',
    more: '2.8 weeks in the middle run',
  });
  assert.deepStrictEqual(waitWords(hours(1, 1, 1), false), { shown: 'Waits 1 hour', day: '', more: '' });
  assert.deepStrictEqual(waitWords(hours(0.01, 0.01, 0.02), false), { shown: 'Waits 0.1 hours', day: '', more: '' });
});

const card = (id: string): Card => ({ id, type: 'note', x: 0, y: 0, w: 220, h: 140 });

await c.check('a mark goes on the first of its cards on the board, a person’s before a step’s, one to a card', () => {
  const waits: SimWaits = {
    people: [{ ...hours(10, 5, 20), cards: ['lane'] }],
    steps: [
      { ...hours(4, 2, 6), cards: ['gone', 'step'] },
      { ...hours(10, 5, 20), cards: ['lane'] },
      { ...hours(3, 3, 3), cards: ['nowhere'] },
    ],
  };
  const marks = waitMarks([card('lane'), card('step'), card('other')], waits);
  assert.deepStrictEqual([...marks.keys()], ['lane', 'step']);
  assert.strictEqual(marks.get('lane')?.shown, 'Waits 5 to 20 hours in all');
  assert.strictEqual(marks.get('step')?.shown, 'Waits 2 to 6 hours');
});

await c.check('a person whose wait is their one marked step’s names it, and one with two such steps doesn’t', () => {
  assert.deepStrictEqual(
    waitFacts(pilots).people.map(p => p.inStep),
    [0, 1, 2, 3, 4],
    'every team of the pilots does one step, whose wait is theirs',
  );
  const repairing = waitFacts(repairs);
  const fixer = repairing.people.find(p => p.cards.includes('fixer'));
  assert.deepStrictEqual(
    repairing.steps[fixer?.inStep ?? -1]?.cards,
    ['visit-step'],
    'the fixer’s other step waits for nobody, so the visit says their wait',
  );
  // the desk is one person, who triages and signs off as well, and waits in line for both
  const raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8'));
  raw.steps.find((s: { id: string }) => s.id === 'sign').by = 'desk';
  raw.people.find((p: { id: string }) => p.id === 'desk').people.count = 1;
  raw.people.find((p: { id: string }) => p.id === 'fixer').people.count = 2;
  const f = waitFacts(need(doneAll(readFlow(raw))));
  const desk = f.people.find(p => p.cards.includes('desk'));
  assert.ok(desk && !('inStep' in desk), 'the desk’s wait in all is neither step’s');
  const cards = ['desk', 'triage-step', 'sign-step'].map(card);
  const marks = waitMarks(cards, read(JSON.parse(JSON.stringify(f))));
  assert.deepStrictEqual([...marks.keys()], ['desk', 'triage-step', 'sign-step'], 'a two-step lane shows all three');
  assert.match(marks.get('desk')?.shown ?? '', /^Waits .* in all$/);
});

await c.check('a wait a person’s one step says is said once, on the step, and a growing line still piles up', () => {
  const lane = { ...hours(10, 5, 20), cards: ['lane'], inStep: 0 };
  const step = { ...hours(10, 5, 20), cards: ['step'] };
  const one = waitMarks([card('lane'), card('step')], { people: [lane], steps: [step] });
  assert.deepStrictEqual([...one.keys()], ['step'], 'the lane has no pill of its own');
  assert.strictEqual(one.get('step')?.shown, 'Waits 5 to 20 hours');
  const grows = waitMarks([card('lane'), card('step')], {
    people: [{ ...lane, growing: true }],
    steps: [{ ...step, growing: true }],
  });
  assert.deepStrictEqual(grows.get('lane'), { shown: 'Piles up', day: '', more: '', growing: true });
  assert.strictEqual(grows.get('step')?.shown, 'Piles up: waits 5 to 20 hours');
  // with the step's card off the board, or the step on the lane's own card, the lane says it all
  const off = waitMarks([card('lane')], { people: [lane], steps: [step] });
  assert.strictEqual(off.get('lane')?.shown, 'Waits 5 to 20 hours in all');
  const shared = waitMarks([card('lane')], { people: [lane], steps: [{ ...step, cards: ['lane'] }] });
  assert.deepStrictEqual(
    [...shared.values()].map(m => m.shown),
    ['Waits 5 to 20 hours in all'],
  );
});

await c.check('the pilots board marks every step that waits, and a lane only where its line grows', () => {
  const marks = waitMarks(pilotCards(), read(JSON.parse(JSON.stringify(waitFacts(pilots)))));
  // the wait in line leads, each below the whole wait the board said before, and the day's hours come after it where the role
  // doesn't meet, as the governance board does
  const day = (a: string, b: string) => `and ${a} to ${b} hours for the day to begin`;
  assert.deepStrictEqual(
    [...marks].map(([id, m]) => [id, m.shown, m.day, m.growing]),
    [
      ['legal-team', 'Piles up', '', true],
      ['governance-board', 'Piles up', '', true],
      ['triage-step', 'Waits 6.6 to 20.6 hours', day('7.6', '12.2'), false],
      ['assessment-step', 'Waits 3.8 to 11.2 hours', day('3.7', '7.1'), false],
      ['security-step', 'Waits 2.5 to 13.8 hours', day('13.5', '18.5'), false],
      ['legal-step', 'Piles up: waits 1.3 to 4.8 weeks', day('12.9', '18.7'), true],
      ['board-step', 'Piles up: waits 3.7 to 5.6 weeks', '', true],
    ],
  );
});

await c.check('Legal reviewing 2 hours of work shows its overnight hours apart from a wait in line of minutes', () => {
  const facts = read(JSON.parse(JSON.stringify(waitFacts(need(doneAll(cardedContracts()))))));
  const review = {
    shown: 'Waits 0.2 to 0.6 hours',
    day: 'and 13.7 to 17.2 hours for the day to begin',
    more: '0.4 hours in line in the middle run',
    growing: false,
  };
  assert.deepStrictEqual(waitMarks([card('legal-lane'), card('review-step')], facts).get('review-step'), review);
  // with the step's card off the board the lane says the same, in all
  assert.deepStrictEqual(waitMarks([card('legal-lane')], facts).get('legal-lane'), {
    ...review,
    shown: 'Waits 0.2 to 0.6 hours in all',
  });
});

c.done();

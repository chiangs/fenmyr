// The cases a simulation is made of, from a flow's volume, mixes and shares: each a plain case that runCase takes as it is,
// starting on a weekday, with luck that stays the same, so the same run is always the same cases, two runs differ, and
// changing one number moves only the draws that use it. Each share and mix is met over many draws, the fraction of a week
// carries over, and the cases of every fixture given a volume reach an end. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { type Made, madeCases } from '../src/kit/process/engine/madeCases.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';
import { add, drop, edit, type Raw, said, sim } from './support/simFlow.ts';

const c = checks();

const load = (file: string): Raw => JSON.parse(fs.readFileSync(file, 'utf8'));
const fixture = (name: string): Raw => load(`tests/fixtures/flow/${name}.flow.json`);
const pilots = (): Raw => load('tests/fixtures/flow/pilots.flow.json');
const FIXTURES = ['expense', 'clearance', 'leave', 'onboarding'];
const volume = (perWeek: number, weeks: number, more: Raw = {}) => ({ perWeek, weeks, ...more });
// the requests flow with a volume, the review's and the sign-off's choices said, and a mix on each kind of field
const requests = (v: Raw = volume(20, 100), change: (flow: Raw) => Raw = f => f): Flow => {
  let flow = sim({ volume: v });
  flow = edit(flow, 'moves', 'review-done', { share: said(0.5) });
  flow = edit(flow, 'moves', 'review-refused', { share: said(0.2) });
  flow = edit(flow, 'moves', 'sign-done', { share: said(0.7) });
  flow = edit(flow, 'fields', 'amount', { mix: { from: 20, to: 9000.5 } });
  flow = edit(flow, 'fields', 'tier', { mix: { shares: { Basic: 0.5, Plus: 0.3, Gold: 0.2 } } });
  flow = edit(flow, 'fields', 'urgent', { mix: { shares: { true: 0.25, false: 0.75 } } });
  flow = edit(flow, 'fields', 'items', { mix: { from: 1, to: 9 } });
  return read(change(flow));
};
// the weekday of an hour on the engine's clock, Monday 0
const weekday = (at: number) => Math.floor((at + 9) / 24) % 7;
const picks = (made: Made[], step: string) => made.flatMap(m => m.kase.choices[step] ?? []);
const share = (list: unknown[], of: unknown) => list.filter(x => x === of).length / list.length;
const near = (got: number, want: number, what: string) =>
  assert.ok(Math.abs(got - want) < 0.01, `${what} is ${got}, not within 0.01 of ${want}`);
const valuesOf = (made: Made[], field: string) => made.map(m => m.kase.values[field]);
const starts = (made: Made[]) => made.map(m => m.at);
const weeksOf = (made: Made[]) => made.map(m => Math.floor(m.at / 168));

await c.check('the same run twice is the same cases, and two runs are different', () => {
  const flow = requests();
  assert.deepEqual(madeCases(flow, 1), madeCases(flow, 1));
  const [one, two] = [madeCases(flow, 1), madeCases(flow, 2)];
  assert.equal(one.length, two.length);
  assert.ok(one.filter((m, i) => m.at === two[i]?.at).length < one.length / 20, 'the starts differ');
  assert.notDeepEqual(valuesOf(one, 'amount'), valuesOf(two, 'amount'));
  assert.notDeepEqual(picks(one, 'sign'), picks(two, 'sign'));
});

await c.check('a number changed at one step or field moves only the draws that use it', () => {
  const was = madeCases(requests(), 1);
  const starts = (m: Made[]) => m.map(x => x.at);
  const choices = (m: Made[], step: string) => m.map(x => x.kase.choices[step]);
  const same = (now: Made[], what: string, ...except: string[]) => {
    if (!except.includes('start')) assert.deepEqual(starts(now), starts(was), `${what}: every start`);
    for (const f of ['amount', 'tier', 'urgent', 'items', 'note'])
      if (!except.includes(f)) assert.deepEqual(valuesOf(now, f), valuesOf(was, f), `${what}: every ${f}`);
    for (const s of ['review', 'sign'])
      if (!except.includes(s)) assert.deepEqual(choices(now, s), choices(was, s), `${what}: every ${s}`);
  };
  const moved = (now: unknown[], then: unknown[]) => {
    const n = now.filter((x, i) => x !== then[i]).length;
    assert.ok(n > 0 && n < now.length, `some moved, not all: ${n} of ${now.length}`);
  };
  const sign = madeCases(
    requests(volume(20, 100), f => edit(f, 'moves', 'sign-done', { share: said(0.4) })),
    1,
  );
  same(sign, 'the sign-off share', 'sign');
  moved(picks(sign, 'sign'), picks(was, 'sign'));
  const review = madeCases(
    requests(volume(20, 100), f => edit(f, 'moves', 'review-done', { share: said(0.3) })),
    1,
  );
  same(review, 'the review share', 'review');
  moved(picks(review, 'review'), picks(was, 'review'));
  const amount = madeCases(
    requests(volume(20, 100), f => edit(f, 'fields', 'amount', { mix: { from: 20, to: 800 } })),
    1,
  );
  same(amount, 'the amount', 'amount');
  assert.ok(valuesOf(amount, 'amount').every(v => typeof v === 'number' && v <= 800 && v >= 20));
  assert.notDeepEqual(valuesOf(amount, 'amount'), valuesOf(was, 'amount'), 'a new range is new amounts');
  const tier = madeCases(
    requests(volume(20, 100), f =>
      edit(f, 'fields', 'tier', { mix: { shares: { Basic: 0.1, Plus: 0.1, Gold: 0.8 } } }),
    ),
    1,
  );
  same(tier, 'the tier', 'tier');
  const names = madeCases(requests(volume(20, 100, { one: 'ask', many: 'asks' })), 1);
  same(names, 'the names');
  assert.equal(names[0]?.kase.name, `Ask ${names[0]?.kase.id.slice(5)}`);
  const slower = madeCases(requests(volume(10, 100)), 1);
  const byId = new Map(was.map(m => [m.kase.id, m.kase]));
  assert.equal(slower.length, 1000);
  for (const m of slower)
    assert.deepEqual(m.kase, byId.get(m.kase.id), `${m.kase.id} is the same case at half the volume`);
});

await c.check('each share is met to 1 in 100 over 20,000 draws', () => {
  const flow = requests();
  const reviews = picks(madeCases(flow, 1), 'review').slice(0, 20000);
  assert.equal(reviews.length, 20000);
  for (const [choice, want] of [
    ['Pass', 0.5],
    ['Refuse', 0.2],
    ['Send back', 0.3],
  ] as const)
    near(share(reviews, choice), want, `review ${choice}`);
  const runs = Array.from({ length: 10 }, (_, run) => madeCases(flow, run));
  const signs = runs.flatMap(r => picks(r, 'sign'));
  near(share(signs, 'Sign'), 0.7, 'sign-off Sign');
  near(share(signs, 'Hold'), 0.3, 'sign-off Hold');
  const tiers = runs.flatMap(r => valuesOf(r, 'tier'));
  for (const [tier, want] of [
    ['Basic', 0.5],
    ['Plus', 0.3],
    ['Gold', 0.2],
  ] as const)
    near(share(tiers, tier), want, `tier ${tier}`);
  near(
    share(
      runs.flatMap(r => valuesOf(r, 'urgent')),
      true,
    ),
    0.25,
    'urgent',
  );
  const amounts = runs.flatMap(r => valuesOf(r, 'amount')).map(Number);
  near(
    amounts.filter(a => a < 20 + (9000.5 - 20) / 4).length / amounts.length,
    0.25,
    'the lowest quarter of the amounts',
  );
  near(
    share(
      runs.flatMap(r => starts(r).map(at => weekday(at))),
      2,
    ),
    24 / 111,
    'the cases that start on a Wednesday',
  );
});

await c.check(
  'a field with a mix draws its own, to the penny and whole when it can be, and the rest come from the flow’s cases',
  () => {
    const made = madeCases(requests(), 1);
    for (const v of valuesOf(made, 'amount'))
      assert.ok(
        typeof v === 'number' && v >= 20 && v <= 9000.5 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6,
        `${v}`,
      );
    assert.ok(
      valuesOf(made, 'amount').some(v => typeof v === 'number' && !Number.isInteger(v)),
      'with pence',
    );
    const items = valuesOf(made, 'items');
    assert.ok(items.every(v => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 9));
    assert.deepEqual([...new Set(items)].toSorted(), [1, 2, 3, 4, 5, 6, 7, 8, 9], 'both ends are met');
    assert.ok(valuesOf(made, 'tier').every(v => v === 'Basic' || v === 'Plus' || v === 'Gold'));
    assert.ok(valuesOf(made, 'urgent').every(v => typeof v === 'boolean'));
    const notes = new Set(valuesOf(made, 'note'));
    assert.deepEqual([...notes].toSorted(), ['plain', undefined].toSorted(), 'a note is one example case’s or none');
    const fractional = madeCases(
      requests(volume(20, 100), f => edit(f, 'fields', 'items', { mix: { from: 1.5, to: 2.5 } })),
      1,
    );
    for (const v of valuesOf(fractional, 'items'))
      assert.ok(
        typeof v === 'number' && v >= 1.5 && v <= 2.5 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-9,
        `${v}`,
      );
    const pence = madeCases(
      requests(volume(20, 100), f => edit(f, 'fields', 'amount', { mix: { from: 10, to: 12 } })),
      1,
    );
    assert.ok(valuesOf(pence, 'amount').every(v => typeof v === 'number' && v >= 10 && v <= 12));
    assert.ok(
      valuesOf(pence, 'amount').some(v => typeof v === 'number' && !Number.isInteger(v)),
      'money with whole ends has pence',
    );
  },
);

await c.check('a field with no mix takes the values of one of the flow’s cases, each case being picked', () => {
  const flow = read(sim({ volume: volume(20, 100) }));
  const runs = Array.from({ length: 10 }, (_, run) => madeCases(flow, run));
  const kinds = new Set(runs.flat().map(m => JSON.stringify(m.kase.values)));
  assert.deepEqual([...kinds].toSorted(), flow.cases.map(k => JSON.stringify(k.values)).toSorted());
  const first = runs.flat().filter(m => m.kase.values.amount === 200).length / (runs.length * 2000);
  near(first, 0.5, 'the share that take the first example');
  assert.equal(madeCases({ ...flow, cases: [] }, 1)[0]?.kase.values.amount, undefined, 'with no example there is none');
});

await c.check(
  'cases are numbered across the weeks, a fraction carries over, and they come in the order they start',
  () => {
    const week = (perWeek: number, weeks: number) => {
      const made = madeCases(read(sim({ volume: volume(perWeek, weeks) })), 1);
      return [0, ...weeksOf(made)].map((w, i, all) => (i === 0 ? 0 : w - (all[i - 1] ?? 0)));
    };
    const counts = (perWeek: number, weeks: number) => {
      const made = madeCases(read(sim({ volume: volume(perWeek, weeks) })), 1);
      return Array.from({ length: weeks }, (_, w) => weeksOf(made).filter(x => x === w).length);
    };
    assert.ok(week);
    assert.deepEqual(counts(2.5, 6), [2, 3, 2, 3, 2, 3]);
    assert.deepEqual(counts(0.5, 6), [0, 1, 0, 1, 0, 1]);
    assert.deepEqual(counts(6, 3), [6, 6, 6]);
    assert.deepEqual(
      counts(0.1, 20).reduce((a, b) => a + b, 0),
      2,
      '0.1 a week for 20 weeks is 2 cases',
    );
    assert.deepEqual(
      counts(1.1, 10).reduce((a, b) => a + b, 0),
      11,
    );
    const made = madeCases(read(sim({ volume: volume(2.5, 4) })), 1);
    assert.deepEqual(
      made.map(m => m.kase.id).toSorted(),
      Array.from({ length: 10 }, (_, i) => `made-${i + 1}`).toSorted(),
    );
    assert.ok(
      made.every((m, i) => i === 0 || (made[i - 1]?.at ?? 0) <= m.at),
      'sorted by the hour they start',
    );
  },
);

await c.check('every case starts on a weekday, in its week, on a quarter hour from Monday 09:00', () => {
  const made = madeCases(requests(), 1);
  assert.equal(made.length, 2000);
  const days = new Set<number>();
  for (const { at } of made) {
    days.add(weekday(at));
    assert.ok(weekday(at) <= 4, `hour ${at} is on a weekday`);
    assert.ok(at >= 0 && at % 168 < 111, `hour ${at} is Monday 09:00 to the end of Friday`);
    assert.equal(at * 4, Math.round(at * 4), 'a quarter hour');
  }
  assert.deepEqual([...days].toSorted(), [0, 1, 2, 3, 4], 'every weekday has some');
  assert.deepEqual(
    weeksOf(made).filter(w => w >= 100),
    [],
  );
});

await c.check(
  'a case is a plain case: made-n, named from the volume, with nothing of its own set, and none without a volume',
  () => {
    const made = madeCases(requests(volume(2, 2, { one: 'idea', many: 'ideas' })), 1);
    assert.deepEqual(made.map(m => m.kase.id).toSorted(), ['made-1', 'made-2', 'made-3', 'made-4']);
    const four = made.find(m => m.kase.id === 'made-4');
    assert.equal(four?.kase.name, 'Idea 4');
    assert.deepEqual([four?.kase.takes, four?.kase.cards], [{}, []]);
    assert.equal(madeCases(read(sim({ volume: volume(1, 1) })), 1)[0]?.kase.name, 'Case 1');
    assert.deepEqual(madeCases(read(sim()), 1), []);
  },
);

await c.check(
  'a step that can come round to itself draws 50 choices and any other one, as the last is used again',
  () => {
    const made = madeCases(requests(volume(1, 2)), 1);
    for (const m of made) assert.deepEqual([m.kase.choices.review?.length, m.kase.choices.sign?.length], [50, 1]);
    assert.equal(made[0]?.kase.choices.check, undefined, 'a step with no choice has none');
  },
);

// the review sends a case round only as an optional path, and a case that takes none goes on with no choice
const optional = (v: Raw): Flow => {
  let flow = sim({ volume: v });
  flow = drop(flow, 'moves', 'review-done', 'review-refused');
  flow = edit(flow, 'moves', 'review-sign', { choice: undefined, if: undefined });
  flow = edit(flow, 'moves', 'review-check', { optional: true, share: said(0.2) });
  flow = edit(flow, 'moves', 'sign-done', { choice: undefined });
  flow = edit(flow, 'moves', 'sign-refused', { optional: true, share: said(0.3) });
  return read(
    add(flow, 'moves', {
      id: 'review-ask',
      from: 'review',
      to: 'refused',
      choice: 'Ask',
      optional: true,
      share: said(0.1),
    }),
  );
};

await c.check(
  'a visit that makes no choice is written empty, and a step none of whose visits choose is left out',
  () => {
    const flow = optional(volume(20, 100));
    const made = madeCases(flow, 1);
    const visits = picks(made, 'review').slice(0, 20000);
    near(share(visits, ''), 0.7, 'visits that take no optional path');
    near(share(visits, 'Send back'), 0.2, 'visits that send it back');
    near(share(visits, 'Ask'), 0.1, 'visits that ask');
    const holds = Array.from({ length: 10 }, (_, run) => madeCases(flow, run)).flat();
    near(
      holds.filter(m => m.kase.choices.sign !== undefined).length / holds.length,
      0.3,
      'cases that hold at the sign-off',
    );
    assert.deepEqual(
      holds.flatMap(m => m.kase.choices.sign ?? []).filter(x => x !== 'Hold'),
      [],
      'a case that holds has the one visit, and the others have no entry',
    );
    const never = madeCases(
      { ...flow, moves: flow.moves.map(m => (m.optional ? { ...m, share: { of: 0, cards: [] } } : m)) },
      1,
    );
    assert.ok(
      never.every(m => m.kase.choices.review === undefined),
      'nobody takes an optional path nobody gave a share',
    );
    for (const m of made.slice(0, 200)) {
      const out = runCase(flow, m.kase);
      assert.ok(out.end !== undefined && out.loop === undefined, `${m.kase.id} reaches an end`);
    }
  },
);

await c.check('every case made from a fixture given a volume runs to an end', () => {
  for (const [name, raw] of [...FIXTURES.map(n => [n, fixture(n)] as const), ['pilots', pilots()] as const]) {
    const flow = read({ ...raw, volume: volume(5, 20) });
    const made = madeCases(flow, 3);
    assert.equal(made.length, 100, name);
    for (const m of made) {
      const o = runCase(flow, m.kase);
      assert.ok(
        o.end !== undefined && o.loop === undefined,
        `${name} ${m.kase.id}: ${JSON.stringify(m.kase.choices)} ended ${o.end}, loop ${o.loop}`,
      );
    }
  }
});

await c.check('the pilots flow makes its 156 ideas, of which about a fifth are declined at triage', () => {
  const flow = read(pilots());
  const made = madeCases(flow, 1);
  assert.equal(made.length, 156);
  assert.equal(made[0]?.kase.name.startsWith('Idea '), true);
  const ends = made.map(m => runCase(flow, m.kase).end);
  assert.ok(ends.every(e => e === 'approved' || e === 'declined'));
  const declined = share(ends, 'declined');
  assert.ok(declined > 0.3 && declined < 0.55, `${declined} of the ideas are declined`);
});

await c.check('a volume of 2000 cases makes them all', () => {
  assert.equal(madeCases(read(sim({ volume: volume(20, 100) })), 1).length, 2000);
  assert.equal(madeCases(read(sim({ volume: volume(19.2, 104) })), 1).length, 1996);
});

c.done();

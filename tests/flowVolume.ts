// The numbers a simulation of many cases is made from, read from flow.json: a flow's volume, a field's mix, a move's share
// and what a person handles or when they meet. Each wrong one is refused in words the builder can act on, a flow with none
// of them reads exactly as it did, and the cases of the flows that have them run as they do without. The pilots flow of
// tests/fixtures/flow has all of them. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { type Parsed, parseFlow } from '../src/kit/process/engine/parse.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';
import { edit, type Raw, sim } from './support/simFlow.ts';

const c = checks();

const load = (file: string): Raw => JSON.parse(fs.readFileSync(file, 'utf8'));
const fixture = (name: string): Raw => load(`tests/fixtures/flow/${name}.flow.json`);
const pilots = (): Raw => load('tests/fixtures/flow/pilots.flow.json');
const OLD = ['expense', 'clearance', 'leave', 'onboarding'];

const errorsOf = (p: Parsed) => {
  assert.equal(p.kind, 'bad', 'it is refused');
  return p.kind === 'bad' ? p.errors : [];
};
const refuses = (flow: Raw, error: string) => {
  const errors = errorsOf(parseFlow(flow));
  assert.ok(errors.includes(error), `"${error}" is among:\n  ${errors.join('\n  ')}`);
};
const volume = (v: unknown) => sim({ volume: v });
const mix = (field: string, m: unknown) => edit(sim(), 'fields', field, { mix: m });
const share = (move: string, s: unknown) => edit(sim(), 'moves', move, { share: s });
const person = (patch: Raw) => edit(sim(), 'people', 'lead', patch);

await c.check('a volume reads with its names and cards, and the defaults for what was left out', () => {
  assert.deepEqual(read(volume({ perWeek: 2.5 })).volume, {
    perWeek: 2.5,
    weeks: 26,
    one: 'case',
    many: 'cases',
    cards: [],
  });
  const said = { perWeek: 6, weeks: 12, one: 'idea', many: 'ideas', cards: ['intake'] };
  assert.deepEqual(read(volume(said)).volume, said);
  assert.equal(read(volume({ perWeek: 0.2, weeks: 104 })).volume?.weeks, 104);
});

await c.check('what is wrong with a volume is said so the builder can write it right', () => {
  refuses(volume('six a week'), 'volume: must be an object, or left out when nobody said how many cases come in');
  const perWeek = 'volume: perWeek must be a number above 0: how many cases start in a week (2.5 is fine)';
  for (const bad of [{}, { perWeek: 0 }, { perWeek: -2 }, { perWeek: '6' }, { perWeek: null }])
    refuses(volume(bad), perWeek);
  const weeks =
    'volume: weeks must be a whole number from 1 to 104: how many weeks cases keep starting (26 when left out)';
  for (const bad of [0, 105, 1.5, '26', null]) refuses(volume({ perWeek: 6, weeks: bad }), weeks);
  const names =
    'volume: one and many must be text, what one case and several are called ("idea" and "ideas"), or both left out';
  for (const bad of [{ one: 'idea' }, { many: 'ideas' }, { one: 'idea', many: '' }, { one: 3, many: 'x' }])
    refuses(volume({ perWeek: 6, ...bad }), names);
});

await c.check('a volume of more than 2000 cases is refused with the number it makes, and 2000 is not', () => {
  refuses(
    volume({ perWeek: 100, weeks: 26 }),
    'volume: 26 weeks of 100 a week make 2600 cases on average, and at most 2000 are made: lower perWeek or weeks',
  );
  refuses(
    volume({ perWeek: 19.5, weeks: 104 }),
    'volume: 104 weeks of 19.5 a week make 2028 cases on average, and at most 2000 are made: lower perWeek or weeks',
  );
  assert.equal(read(volume({ perWeek: 20, weeks: 100 })).volume?.weeks, 100);
  refuses(
    volume({ perWeek: 20.01, weeks: 100 }),
    'volume: 100 weeks of 20.01 a week make 2001 cases on average, and at most 2000 are made: lower perWeek or weeks',
  );
});

await c.check('a volume’s busy periods read in order with their own cards, and what is wrong with them is said', () => {
  const busy = [
    { fromWeek: 20, toWeek: 30, perWeek: 0, source: 'request', cards: [] },
    { fromWeek: 10, toWeek: 14, perWeek: 12, cards: ['march'] },
  ];
  assert.deepEqual(read(volume({ perWeek: 6, weeks: 26, busy })).volume?.busy, [
    { fromWeek: 10, toWeek: 14, perWeek: 12, cards: ['march'] },
    { fromWeek: 20, toWeek: 30, perWeek: 0, cards: [], source: 'request' },
  ]);
  assert.equal(read(volume({ perWeek: 6, busy: [] })).volume?.busy, undefined, 'an empty list is none');
  const at = (b: unknown) => volume({ perWeek: 6, weeks: 26, busy: [b] });
  refuses(
    volume({ perWeek: 6, busy: { fromWeek: 1 } }),
    'volume: busy must be a list of periods, such as [{"fromWeek": 10, "toWeek": 14, "perWeek": 6}], or left out',
  );
  refuses(at('march'), 'volume.busy[0]: must be an object with fromWeek, toWeek and perWeek');
  const from =
    "volume.busy[0]: fromWeek must be a whole number from 1 to 26, the volume's weeks: the first week it is busy";
  for (const bad of [0, 27, 1.5, '3']) refuses(at({ fromWeek: bad, toWeek: 30, perWeek: 6 }), from);
  const to = 'volume.busy[0]: toWeek must be a whole number from fromWeek to 104: the last week it is busy';
  for (const bad of [9, 105, undefined]) refuses(at({ fromWeek: 10, toWeek: bad, perWeek: 6 }), to);
  const rate = 'volume.busy[0]: perWeek must be a number from 0: how many cases start in a week in those weeks';
  for (const bad of [-1, '6', null]) refuses(at({ fromWeek: 10, toWeek: 12, perWeek: bad }), rate);
  refuses(
    volume({
      perWeek: 6,
      busy: [
        { fromWeek: 10, toWeek: 14, perWeek: 12 },
        { fromWeek: 14, toWeek: 16, perWeek: 2 },
      ],
    }),
    'volume: busy periods overlap at week 14: give each week one number',
  );
  refuses(
    volume({ perWeek: 19, weeks: 100, busy: [{ fromWeek: 1, toWeek: 10, perWeek: 30 }] }),
    'volume: 100 weeks of 19 a week with its busy weeks make 2010 cases on average, and at most 2000 are made: lower perWeek or weeks',
  );
});

await c.check('a mix reads for a choice, a yes or no, money and a number', () => {
  const flow = read({
    ...edit(
      edit(
        edit(mix('tier', { shares: { Basic: 0.5, Gold: 0.5 }, cards: ['tiers'] }), 'fields', 'urgent', {
          mix: { shares: { true: 0.2, false: 0.8 } },
        }),
        'fields',
        'amount',
        { mix: { from: 20, to: 900.5, cards: ['spend'] } },
      ),
      'fields',
      'items',
      { mix: { from: 1, to: 9 } },
    ),
  });
  const mixOf = (id: string) => flow.fields.find(f => f.id === id)?.mix;
  assert.deepEqual(mixOf('tier'), { shares: { Basic: 0.5, Gold: 0.5 }, cards: ['tiers'] });
  assert.deepEqual(mixOf('urgent'), { shares: { true: 0.2, false: 0.8 }, cards: [] });
  assert.deepEqual(mixOf('amount'), { from: 20, to: 900.5, cards: ['spend'] });
  assert.deepEqual(mixOf('items'), { from: 1, to: 9, cards: [] });
  assert.ok(!('mix' in (flow.fields.find(f => f.id === 'note') ?? {})), 'a field with none has no key');
});

await c.check('what is wrong with a mix is said so the builder can write it right', () => {
  refuses(
    mix('tier', 'varied'),
    'fields.tier: mix must be an object: "shares" for a choice or a yes or no, "from" and "to" for money or a number',
  );
  refuses(
    mix('note', { shares: { a: 1 } }),
    'fields.note: a text field has no mix, only a choice, a yes or no, money or a number do: take "mix" off',
  );
  refuses(
    mix('tier', { shares: { Basic: 0.5, Silver: 0.5 } }),
    'fields.tier: mix.shares names "Silver", which is not one of its values (Basic, Plus, Gold)',
  );
  refuses(
    mix('urgent', { shares: { yes: 1 } }),
    'fields.urgent: mix.shares names "yes", which is not one of its values (true, false)',
  );
  refuses(mix('tier', { shares: { Basic: 1.5 } }), 'fields.tier: mix.shares "Basic" must be a number from 0 to 1');
  refuses(mix('tier', { shares: { Basic: -0.1 } }), 'fields.tier: mix.shares "Basic" must be a number from 0 to 1');
  refuses(
    mix('tier', { shares: { Basic: 0.5, Plus: 0.3 } }),
    'fields.tier: mix.shares add up to 0.8, and they must add up to 1: change one so that they do',
  );
  refuses(
    mix('tier', { shares: { Basic: 0.7, Plus: 0.5 } }),
    'fields.tier: mix.shares add up to 1.2, and they must add up to 1: change one so that they do',
  );
  const needs =
    'fields.tier: mix needs "shares", how often each of Basic, Plus, Gold comes as a number from 0 to 1 that add up to 1';
  refuses(mix('tier', {}), needs);
  refuses(mix('tier', { shares: 'even' }), needs);
  refuses(
    mix('tier', { from: 1, to: 2 }),
    'fields.tier: mix.from and mix.to are for money and numbers: a choice takes "shares"',
  );
  refuses(
    mix('amount', { shares: { a: 1 }, from: 1, to: 2 }),
    'fields.amount: mix.shares is for a choice or a yes or no: money takes "from" and "to"',
  );
  const range =
    'fields.amount: mix needs "from" and "to", the least and the most it can be, such as {"from": 20, "to": 900}';
  for (const bad of [{}, { from: 1 }, { to: 1 }, { from: '1', to: 2 }, { from: 1, to: null }])
    refuses(mix('amount', bad), range);
  refuses(
    mix('items', { from: 9, to: 1 }),
    'fields.items: mix.from is above mix.to: write the least as from and the most as to',
  );
});

await c.check(
  'a share reads with its cards, and what is wrong with one is said so the builder can write it right',
  () => {
    const flow = read(share('review-refused', { of: 0.1, cards: ['refusals'] }));
    assert.deepEqual(flow.moves.find(m => m.id === 'review-refused')?.share, { of: 0.1, cards: ['refusals'] });
    assert.deepEqual(read(share('review-refused', { of: 0 })).moves[3]?.share, { of: 0, cards: [] });
    const of =
      'moves.review-refused: share must be an object with "of", how often the choice is made as a number from 0 to 1 (0.35 for 35%)';
    for (const bad of [0.35, '35%', {}, { of: 1.2 }, { of: -0.1 }, { of: '0.3' }, null])
      refuses(share('review-refused', bad), of);
    refuses(
      share('check-review', { of: 0.5 }),
      'moves.check-review: share belongs to a choice: give the move a "choice", or take the "share" off',
    );
  },
);

await c.check('what a person handles or when they meet reads, and what is wrong with either is said', () => {
  const handles = read(person({ handles: { cases: 3, per: 'day', cards: ['load'] } })).people[1];
  assert.deepEqual(handles?.handles, { cases: 3, per: 'day', cards: ['load'] });
  assert.ok(!('meets' in (handles ?? {})));
  const meets = read(person({ meets: { everyWeeks: 4, upTo: 10 } })).people[1];
  assert.deepEqual(meets?.meets, { everyWeeks: 4, upTo: 10, cards: [] });
  assert.ok(!('handles' in (meets ?? {})));
  const cases = 'people.lead: handles.cases must be a whole number above 0: how many cases the role begins at most';
  for (const bad of [0, 2.5, -1, '3']) refuses(person({ handles: { cases: bad, per: 'week' } }), cases);
  for (const bad of ['month', undefined, 'Day'])
    refuses(person({ handles: { cases: 3, per: bad } }), 'people.lead: handles.per must be "day" or "week"');
  refuses(
    person({ handles: 3 }),
    'people.lead: handles must be an object, such as {"cases": 3, "per": "day"}, or left out when nobody said',
  );
  const every = 'people.lead: meets.everyWeeks must be a whole number of weeks from 1 to 52: how often they meet';
  for (const bad of [0, 53, 1.5, '4']) refuses(person({ meets: { everyWeeks: bad, upTo: 10 } }), every);
  for (const bad of [0, 1.5, '10'])
    refuses(
      person({ meets: { everyWeeks: 4, upTo: bad } }),
      'people.lead: meets.upTo must be a whole number above 0: how many cases they take at a meeting',
    );
  refuses(
    person({ meets: 'monthly' }),
    'people.lead: meets must be an object, such as {"everyWeeks": 4, "upTo": 10}, or left out when nobody said',
  );
  refuses(
    person({ handles: { cases: 3, per: 'day' }, meets: { everyWeeks: 4, upTo: 10 } }),
    'people.lead: handles and meets are both set: a role takes so many cases a day or a week (handles), meets now and then (meets) or has so many people (people), so keep one',
  );
});

await c.check('a flow with none of them reads exactly as it did, with none of their keys', () => {
  const keys = new Set(['mix', 'share', 'handles', 'meets', 'volume']);
  const plain = [...OLD.map(n => fixture(n)), sim()];
  for (const raw of plain) {
    const flow = read(raw);
    assert.ok(!Object.keys(flow).some(k => keys.has(k)), `${flow.name} has no volume`);
    for (const list of [flow.people, flow.fields, flow.moves])
      for (const part of list) assert.ok(!Object.keys(part).some(k => keys.has(k)), `${flow.name} ${part.id} has none`);
  }
  assert.deepEqual(Object.keys(read(sim())), [
    ...['v', 'name', 'currency', 'orgs', 'people', 'fields', 'steps', 'moves'],
    ...['ends', 'reminders', 'messages', 'rules', 'cases'],
  ]);
  for (const name of OLD) assert.equal(parseFlow(fixture(name)).kind, 'ok', name);
});

await c.check('a name and a volume is still a blank flow, and a wrong one in it is still refused', () => {
  const blank = { v: 1, name: 'Process', orgs: [], people: [], fields: [], steps: [], moves: [], ends: [] };
  assert.equal(parseFlow(blank).kind, 'empty');
  assert.equal(parseFlow({ ...blank, volume: { perWeek: 6 } }).kind, 'empty', 'there is no process to hold it');
  assert.equal(parseFlow({ ...blank, volume: { perWeek: 0 } }).kind, 'bad');
});

await c.check('the pilots flow reads, with what was said and what was not', () => {
  const flow = read(pilots());
  assert.deepEqual(flow.volume, {
    perWeek: 6,
    weeks: 26,
    one: 'idea',
    many: 'ideas',
    cards: ['intake'],
    arrive: { at: 'office', cards: ['intake'] },
  });
  assert.equal(flow.target?.hours, 1008, 'six weeks');
  const handles = (id: string) => flow.people.find(p => p.id === id)?.handles;
  assert.deepEqual(
    ['triage', 'assessors', 'security', 'legal'].map(id => [handles(id)?.cases, handles(id)?.per]),
    [
      [3, 'day'],
      [8, 'week'],
      [6, 'week'],
      [3, 'week'],
    ],
  );
  assert.deepEqual(flow.people.find(p => p.id === 'board')?.meets, { everyWeeks: 4, upTo: 10, cards: ['board-meets'] });
  const share = (id: string) => flow.moves.find(m => m.id === id)?.share;
  assert.equal(share('triage-detail')?.of, 0.35);
  assert.deepEqual(share('triage-decline'), { of: 0.2, cards: [] }, 'a guess has no card');
  assert.deepEqual(share('assess-decline'), { of: 0.15, cards: [] });
  assert.equal(share('triage-assess'), undefined);
});

await c.check('a case runs the same with the numbers as without them', () => {
  const strip = (f: Flow): Flow => {
    const { volume: _v, ...rest } = f;
    return {
      ...rest,
      people: f.people.map(({ handles: _h, meets: _m, ...p }) => p),
      fields: f.fields.map(({ mix: _x, ...p }) => p),
      moves: f.moves.map(({ share: _s, ...p }) => p),
    };
  };
  const flow = read(pilots());
  assert.ok(flow.volume && flow.moves.some(m => m.share));
  const bare = strip(flow);
  assert.deepEqual(
    flow.cases.map(k => runCase(flow, k)),
    flow.cases.map(k => runCase(bare, k)),
  );
});

c.done();

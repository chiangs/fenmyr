// A process prototype's flow.json is read once by parseFlow. The three reference cases, expense approval, security
// clearance and a leave request, read with no problem (the leave request has nothing wrong with it and runs both its cases
// to an end). The flow every new process prototype starts with, a name and no parts, reads as blank: no problem and no
// process, which is not a flow with problems. The shorthand the builder may write (a move to one step, one
// choice at a step, join: "all") comes out in one shape, and a step's time says who gave it, or nothing in a flow written
// before it could, which reads as it did. A flow with a mistake is refused, with each mistake named where
// it is: a person, step, end, field, message slot or choice that doesn't exist, a value of the wrong kind, an id used
// twice. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import { findings } from '../src/kit/process/engine/checks.ts';
import { type Parsed, parseFlow } from '../src/kit/process/engine/parse.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { checks } from './support/checks.ts';

const fixture = (name: string) => fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8');
const expense = fixture('expense'),
  clearance = fixture('clearance'),
  leave = fixture('leave');

const flowOf = (p: Parsed) => {
  if (p.kind === 'bad') assert.fail(`expected it to read, got:\n  ${p.errors.join('\n  ')}`);
  if (p.kind === 'empty') assert.fail('expected it to read, got a blank flow');
  return p.flow;
};
const errorsOf = (p: Parsed) => {
  assert.equal(p.kind, 'bad', 'it is refused');
  return p.kind === 'bad' ? p.errors : [];
};
// the fixture's text with one passage changed, which must appear in it exactly once
const changed = (text: string, from: string, to: string) => {
  assert.equal(text.split(from).length, 2, `"${from}" appears once in the fixture`);
  return JSON.parse(text.replace(from, to));
};
const refuses = (raw: unknown, error: string) => {
  const errors = errorsOf(parseFlow(raw));
  assert.ok(errors.includes(error), `"${error}" is among:\n  ${errors.join('\n  ')}`);
};
const tiny = (more: Record<string, unknown> = {}) => ({
  v: 1,
  name: 'Tiny',
  people: [{ id: 'p', name: 'P' }],
  steps: [{ id: 's', name: 'S', by: 'p', takes: 1 }],
  ...more,
});

const c = checks();

await c.check('the expense approval case reads', () => {
  const f = flowOf(parseFlow(JSON.parse(expense)));
  assert.deepEqual(
    [f.people.length, f.steps.length, f.moves.length, f.messages.length, f.rules.length, f.cases.length],
    [3, 4, 8, 6, 3, 6],
  );
  assert.equal(f.steps.find(s => s.id === 'pay')?.needs, 'Release payments');
});

await c.check('the clearance case reads, with its parallel checks and join', () => {
  const f = flowOf(parseFlow(JSON.parse(clearance)));
  assert.deepEqual(f.moves.find(m => m.id === 'w-checks')?.to, ['records-check', 'reference-1', 'reference-2']);
  assert.equal(f.steps.find(s => s.id === 'adjudicate')?.join, true);
  assert.equal(f.steps.find(s => s.id === 'open')?.join, false);
  assert.deepEqual(f.cases.find(k => k.id === 'sent-back')?.choices.complete, ['Send back', 'Complete']);
  assert.equal(f.people.find(p => p.id === 'records')?.system, true);
  assert.deepEqual(f.rules.find(r => r.id === 'referees-blind')?.when, 'always');
});

await c.check('the leave request case reads', () => {
  const f = flowOf(parseFlow(JSON.parse(leave)));
  const choices = new Set(f.moves.flatMap(m => (m.choice ? [m.from] : [])));
  assert.deepEqual(
    [f.people.length, f.steps.length, choices.size, f.ends.length, f.messages.length, f.rules.length, f.cases.length],
    [3, 4, 1, 2, 1, 1, 2],
  );
  assert.equal(f.name, 'Leave request');
  assert.deepEqual(findings(f), [], 'it has nothing wrong with it');
  const ended = f.cases.map(k => [k.id, runCase(f, k).end]);
  assert.deepEqual(
    ended,
    [
      ['short', 'booked'],
      ['month', 'declined'],
    ],
    'and its two cases end in the two ends',
  );
});

await c.check('the flow a new process prototype starts with is blank, which is not a problem', () => {
  const started = JSON.parse(fs.readFileSync('src/kit/process/flow.json', 'utf8'));
  assert.deepEqual(parseFlow(started), { kind: 'empty' });
  assert.deepEqual(parseFlow({ v: 1, name: 'Nothing yet' }), { kind: 'empty' }, 'whatever lists it spells out');
  // blank is a flow with nothing to run, not one that is wrong: any part makes it a flow, which must then be whole
  refuses(tiny({ steps: [] }), 'steps: needs at least one step');
  refuses({ ...started, people: [{ id: 'p', name: 'P' }] }, 'steps: needs at least one step');
  refuses({ ...started, cases: [{ id: 'k', name: 'K' }] }, 'steps: needs at least one step');
  refuses({ ...started, name: undefined }, 'flow: name must be text');
  refuses({ ...started, steps: 'none' }, 'steps: must be a list');
});

await c.check('shorthand comes out in one shape, and missing lists are empty', () => {
  const f = flowOf(
    parseFlow(
      tiny({
        steps: [
          { id: 's', name: 'S', by: 'p', takes: 1 },
          { id: 't', name: 'T', by: 'p', takes: 1, join: 'all' },
        ],
        moves: [{ id: 'm', from: 's', to: 't', choice: 'Go' }],
        cases: [{ id: 'k', name: 'K', choices: { s: 'Go' } }],
      }),
    ),
  );
  assert.deepEqual(f.moves[0]?.to, ['t']);
  assert.deepEqual(f.cases[0]?.choices, { s: ['Go'] });
  assert.deepEqual([f.orgs, f.ends, f.reminders, f.messages, f.rules], [[], [], [], [], []]);
  assert.deepEqual(f.steps[0]?.cards, []);
  assert.equal(f.currency, '£');
  assert.equal(flowOf(parseFlow(tiny({ currency: '€' }))).currency, '€');
});

await c.check('a step’s time says who gave it, and a flow from before it could reads as it did', () => {
  const old = flowOf(parseFlow(JSON.parse(expense)));
  assert.ok(
    old.steps.every(s => !('takesSaid' in s)),
    'no step of a flow written before takesSaid has one',
  );
  assert.deepEqual(
    old.steps.map(s => s.takes),
    [0.1, 24, 25, 48],
    'and its times are as they were',
  );
  const said = (takesSaid: unknown) =>
    flowOf(parseFlow(tiny({ steps: [{ id: 's', name: 'S', by: 'p', takes: 1, takesSaid }] }))).steps[0];
  assert.deepEqual(said({ cards: ['n7'] })?.takesSaid, { cards: ['n7'] });
  assert.deepEqual(said({ cards: [], source: 'request' })?.takesSaid, { cards: [], source: 'request' });
  assert.deepEqual(said({})?.takesSaid, { cards: [] }, 'no cards and no source, which is a guess');
  refuses(
    tiny({ steps: [{ id: 's', name: 'S', by: 'p', takes: 1, takesSaid: ['n7'] }] }),
    'steps.s: takesSaid must be an object, such as {"cards": ["n7"]}, or left out when no card or request gives the time',
  );
  refuses(
    tiny({ steps: [{ id: 's', name: 'S', by: 'p', takes: 1, takesSaid: { cards: [], source: 'control' } }] }),
    'steps.s.takesSaid: source must be "request", for a number the person gave in the request and no card says, or left out',
  );
});

await c.check('a step done by someone who does not exist', () =>
  refuses(
    changed(expense, '"by": "sam"', '"by": "nobody"'),
    "steps.submit: by names a person that doesn't exist (nobody)",
  ),
);

await c.check('a move to nowhere', () =>
  refuses(
    changed(expense, '"to": "finance"', '"to": "nowhere"'),
    "moves.w-big: to names a step or an end that doesn't exist (nowhere)",
  ),
);

await c.check('a message slot that is not a field', () =>
  refuses(
    changed(expense, '{purpose}. Receipt', '{purpos}. Receipt'),
    "messages.new: {purpos} names a field that doesn't exist",
  ),
);

await c.check('a case choosing what no move offers', () =>
  refuses(
    changed(expense, '"finance": "Reject"', '"finance": "Refuse"'),
    'cases.conference.choices.finance: no move from finance is chosen by "Refuse"',
  ),
);

await c.check('a condition on a field that does not exist', () =>
  refuses(
    changed(expense, '"field": "reason"', '"field": "reasons"'),
    "rules.say-why.must: field names a field that doesn't exist (reasons)",
  ),
);

await c.check('a value of the wrong kind', () =>
  refuses(changed(expense, '"amount": 99,', '"amount": "lots",'), 'cases.lunch.values: amount can\'t be "lots"'),
);

await c.check('a choice that is not one of the options', () =>
  refuses(changed(clearance, '"access": "interim"', '"access": "half"'), 'steps.interim.sets: access can\'t be "half"'),
);

await c.check('a rule about what someone knows, naming someone who does not exist', () =>
  refuses(
    changed(clearance, '"knows": "ref1"', '"knows": "ref3"'),
    "rules.referees-blind.must: knows names a person that doesn't exist (ref3)",
  ),
);

await c.check('an end with a step’s id, and an id used twice', () => {
  refuses(tiny({ ends: [{ id: 's', name: 'Clash' }] }), 'ends.s: has the same id as a step');
  refuses(
    tiny({
      people: [
        { id: 'p', name: 'P' },
        { id: 'p', name: 'Again' },
      ],
    }),
    'people.p: has the same id as another',
  );
});

await c.check('not a flow at all', () => {
  assert.deepEqual(errorsOf(parseFlow([])), ['flow.json does not hold an object']);
  refuses(tiny({ v: 2 }), 'v: must be 1');
  refuses(tiny({ steps: [] }), 'steps: needs at least one step');
});

await c.check('a flow with many mistakes lists the first 50', () => {
  const steps = Array.from({ length: 80 }, (_, i) => ({ id: `s${i}`, name: 'S', by: 'nobody', takes: 1 }));
  assert.equal(errorsOf(parseFlow(tiny({ steps }))).length, 50);
});

c.done();

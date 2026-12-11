// What changed between two versions of a flow, no app: a flow against itself changes nothing, each kind of edit comes out
// as one change naming the part, its id and the keys that differ, in the order the flow lists its parts, and a part that
// is added or removed is told apart from one that changed.
import assert from 'node:assert';
import fs from 'node:fs';
import { type Change, diffFlows } from '../src/kit/process/engine/diff.ts';
import type { Flow, Step } from '../src/kit/process/engine/flow.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { checks } from './support/checks.ts';

const read = (name: string): Flow => {
  const p = parseFlow(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
  if (p.kind === 'bad') assert.fail(`the flow doesn't read:\n  ${p.errors.join('\n  ')}`);
  return p.flow;
};
const expense = read('expense');
const clearance = read('clearance');
const edited = (edit: (f: Flow) => void): Flow => {
  const f = structuredClone(expense);
  edit(f);
  return f;
};
const part = <T extends { id: string }>(list: T[], id: string): T => {
  const x = list.find(y => y.id === id);
  if (!x) assert.fail(`no ${id}`);
  return x;
};
const step = (id: string, more: Partial<Step> = {}): Step => ({
  id,
  name: id,
  by: 'jo',
  uses: [],
  days: [],
  takes: 1,
  join: false,
  sets: {},
  cards: [],
  ...more,
});
const brief = (changes: Change[]) =>
  changes.map(x => `${x.part} ${x.id || '-'} ${x.kind} ${x.fields.join(',')}`.trim());

const c = checks();

await c.check('a flow against itself, or against a copy of itself, changes nothing', () => {
  assert.deepEqual(diffFlows(expense, expense), []);
  assert.deepEqual(diffFlows(expense, structuredClone(expense)), []);
  assert.deepEqual(diffFlows(clearance, structuredClone(clearance)), []);
});

await c.check(
  'six edits come out as six changes, each with the keys that differ, in the order of the flow’s parts',
  () => {
    const b = edited(f => {
      f.currency = '€';
      part(f.people, 'priya').authority = ['Approve expenses', 'Approve up to £5,000'];
      f.steps.push(step('audit', { name: 'Audit' }));
      const small = part(f.moves, 'w-small').if;
      if (small?.kind !== 'field') assert.fail('w-small is a field condition');
      small.value = 1000;
      f.reminders = f.reminders.filter(r => r.id !== 'chase');
      part(f.messages, 'with-priya').text = 'We will tell you when she decides.';
    });
    assert.deepEqual(diffFlows(expense, b), [
      { part: 'flow', id: '', kind: 'changed', fields: ['currency'] },
      { part: 'people', id: 'priya', kind: 'changed', fields: ['authority'] },
      { part: 'steps', id: 'audit', kind: 'added', fields: [] },
      { part: 'moves', id: 'w-small', kind: 'changed', fields: ['if'] },
      { part: 'reminders', id: 'chase', kind: 'removed', fields: [] },
      { part: 'messages', id: 'with-priya', kind: 'changed', fields: ['text'] },
    ]);
  },
);

await c.check(
  'a part with several keys changed lists each, and the cards it came from count like any other key',
  () => {
    const b = edited(f => {
      const pay = part(f.steps, 'pay');
      pay.name = 'Pay out';
      pay.takes = 24;
      pay.cards = ['card-9'];
      f.name = 'Expenses';
      f.currency = '$';
    });
    assert.deepEqual(diffFlows(expense, b), [
      { part: 'flow', id: '', kind: 'changed', fields: ['name', 'currency'] },
      { part: 'steps', id: 'pay', kind: 'changed', fields: ['name', 'takes', 'cards'] },
    ]);
  },
);

await c.check('a change deep inside a part is found, and a list is the same only when it is the same in order', () => {
  const nested = edited(f => {
    const rule = part(f.rules, 'finance-first');
    if (rule.if?.kind !== 'all') assert.fail('finance-first is an all');
    rule.if.of = [...rule.if.of].reverse();
  });
  assert.deepEqual(brief(diffFlows(expense, nested)), ['rules finance-first changed if']);
  const kase = edited(f => {
    part(f.cases, 'taxi').values.amount = 1002;
  });
  assert.deepEqual(brief(diffFlows(expense, kase)), ['cases taxi changed values']);
  const sets = edited(f => {
    part(f.steps, 'submit').sets = { receipt: true };
  });
  assert.deepEqual(brief(diffFlows(expense, sets)), ['steps submit changed sets']);
});

await c.check('a part that moved id is one removed and one added, and parts match by id wherever they sit', () => {
  const renamed = edited(f => {
    part(f.ends, 'rejected').id = 'declined';
  });
  assert.deepEqual(brief(diffFlows(expense, renamed)), ['ends rejected removed', 'ends declined added']);
  const shuffled = edited(f => {
    f.steps.reverse();
  });
  assert.deepEqual(diffFlows(expense, shuffled), [], 'only the place in the list moved');
});

await c.check('changes follow the new list, with each removed part where the old list had it', () => {
  const b = edited(f => {
    f.steps = [step('intake'), part(f.steps, 'approve'), { ...part(f.steps, 'pay'), takes: 12 }, step('audit')];
    part(f.steps, 'approve').takes = 36;
  });
  // submit was first and finance sat between approve and pay
  assert.deepEqual(brief(diffFlows(expense, b)), [
    'steps submit removed',
    'steps intake added',
    'steps approve changed takes',
    'steps finance removed',
    'steps pay changed takes',
    'steps audit added',
  ]);
});

await c.check('every list a flow has is compared, so a part nobody listed cannot go unseen', () => {
  const lists = Object.entries(clearance)
    .filter(([, v]) => Array.isArray(v))
    .map(([k]) => k);
  const emptied: Flow = {
    v: 1,
    name: clearance.name,
    currency: clearance.currency,
    orgs: [],
    people: [],
    fields: [],
    steps: [],
    moves: [],
    ends: [],
    reminders: [],
    messages: [],
    rules: [],
    cases: [],
  };
  const seen = new Set(diffFlows(clearance, emptied).map(x => x.part));
  assert.deepEqual([...seen].sort(), lists.sort());
  assert.ok(diffFlows(clearance, emptied).every(x => x.kind === 'removed'));
  assert.deepEqual(
    new Set(diffFlows(emptied, clearance).map(x => x.part)),
    seen,
    'and the same parts come back as added',
  );
});

c.done();

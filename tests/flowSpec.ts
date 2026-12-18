// A flow written as a spec, no app: the expense and clearance flows come out as markdown with the six parts in order, each
// table row says what the flow says (the seeded £1,001 shows as £1,001, so the person can spot it, and a step time nobody
// gave says it is a guess), a rule says which cases
// break it, nothing a name holds can break a table or open a tag, and a condition reads in words with names and labels,
// never ids.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Cond, Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { specOf } from '../src/kit/process/engine/spec.ts';
import { condText } from '../src/kit/process/engine/words.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';

const fixture = (name: string): Flow =>
  read(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
const expense = fixture('expense');
const clearance = fixture('clearance');
const specFor = (flow: Flow): string =>
  specOf(
    flow,
    flow.cases.map(k => runCase(flow, k)),
  );

// The lines under one heading. `## Steps` is a whole line, so a heading is found by its name and nothing else.
const under = (spec: string, heading: string): string[] => {
  const lines = spec.split('\n');
  const from = lines.indexOf(`## ${heading}`);
  if (from < 0) assert.fail(`no ## ${heading}`);
  const rest = lines.slice(from + 1);
  const to = rest.findIndex(l => l.startsWith('## '));
  return (to < 0 ? rest : rest.slice(0, to)).filter(l => l !== '');
};
// A table row as a markdown reader splits it: at every pipe that a backslash does not hold, then each cell with its
// backslashes undone.
const cells = (row: string): string[] => {
  const out: string[] = [];
  let cell = '';
  for (let i = 1; i < row.length; i++) {
    const ch = row[i] ?? '';
    if (ch === '\\') cell += row[++i] ?? '';
    else if (ch === '|') {
      out.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  return out;
};
const rowOf = (spec: string, heading: string, first: string): string[] => {
  const row = under(spec, heading).find(l => cells(l)[0] === first);
  if (!row) assert.fail(`no ${first} row under ${heading}`);
  return cells(row);
};

const field = (f: string, op: '<' | '<=' | '=' | '!=' | '>=' | '>' | 'set', value?: number | string | boolean): Cond =>
  value === undefined ? { kind: 'field', field: f, op } : { kind: 'field', field: f, op, value };
const say = (flow: Flow, ...expected: [Cond, string][]) => {
  for (const [cond, words] of expected) assert.equal(condText(cond, flow), words, JSON.stringify(cond));
};
const amount = (op: '<' | '<=' | '=' | '!=' | '>=' | '>', n: number) => field('amount', op, n);
const finance: Cond = { kind: 'visited', step: 'finance' };
const paid: Cond = { kind: 'ended', end: 'paid' };

const c = checks();

await c.check('the spec has the title, one sentence of counts and the six parts in order', () => {
  const spec = specFor(expense);
  const lines = spec.split('\n');
  assert.equal(lines[0], '# Expense approval');
  assert.equal(lines[2], 'It has 3 people in 1 organisation, 4 steps and 6 cases.');
  assert.deepEqual(
    lines.filter(l => l.startsWith('## ')),
    ['## People', '## Steps', '## Paths', '## Messages', '## Rules', '## Cases'],
  );
  assert.ok(!spec.includes('<'), 'nothing in it is HTML');
  assert.ok(specFor(clearance).includes('It has 9 people in 4 organisations, 11 steps and 5 cases.'));
});

await c.check('the people table says who each is, where they work and what they may do', () => {
  const spec = specFor(clearance);
  assert.deepEqual(rowOf(spec, 'People', 'Morgan'), [
    'Morgan',
    'Project security',
    'Defence',
    'Grant interim access; Brief cleared staff',
  ]);
  assert.deepEqual(rowOf(spec, 'People', 'Ravi'), ['Ravi', 'Candidate', 'Contractor', '']);
});

await c.check('a step row has who does it, how long it takes, which days, what it needs and what it sets', () => {
  const spec = specFor(expense);
  assert.deepEqual(rowOf(spec, 'Steps', 'Pay'), ['Pay', 'Jo', '2 days (a guess)', 'Any day', 'Release payments', '']);
  assert.deepEqual(rowOf(spec, 'Steps', 'Finance checks'), [
    'Finance checks',
    'Jo',
    '1 day 1 h (a guess)',
    'Mon to Fri',
    'Approve over £1,000',
    '',
  ]);
  const timed: Flow = {
    ...expense,
    steps: expense.steps.map(s => (s.id === 'pay' ? { ...s, takesSaid: { cards: ['pay-time'] } } : s)),
  };
  assert.equal(rowOf(specFor(timed), 'Steps', 'Pay')[2], '2 days', 'a time a card gave is no guess');
  const sets = rowOf(specFor(clearance), 'Steps', 'Agency opens the case');
  assert.equal(sets[5], 'Status is in progress');
  assert.deepEqual(
    under(specFor(expense), 'Steps')
      .slice(2)
      .map(l => cells(l)[0]),
    ['Submit expense', 'Manager approves', 'Finance checks', 'Pay'],
    'in the flow’s order',
  );
});

await c.check('a step that joins its branches says so, and a few separate days are listed', () => {
  assert.equal(
    rowOf(specFor(clearance), 'Steps', 'Adjudicator decides (waits for every branch)')[1],
    'Kim',
    'the row is there under its joined name',
  );
  const spec = specFor(
    read({
      v: 1,
      name: 'Tiny',
      people: [{ id: 'p', name: 'P' }],
      steps: [
        { id: 'a', name: 'A', by: 'p', takes: 1, days: ['wed', 'mon'] },
        { id: 'b', name: 'B', by: 'p', takes: 1, days: ['sat', 'sun'] },
      ],
    }),
  );
  assert.equal(rowOf(spec, 'Steps', 'A')[3], 'Mon, Wed');
  assert.equal(rowOf(spec, 'Steps', 'B')[3], 'Sat, Sun');
});

await c.check(
  'after Manager approves, each way on reads with its choice and its condition, and £1,001 is £1,001',
  () => {
    const paths = under(specFor(expense), 'Paths');
    assert.ok(paths.includes('- After Manager approves: Approve and Amount is £1,001 or less → Pay'), paths.join('\n'));
    assert.ok(paths.includes('- After Manager approves: Approve and Amount is over £1,000 → Finance checks'));
    assert.ok(paths.includes('- After Manager approves: Reject → Rejected'));
    assert.ok(paths.includes('- After Submit expense: Amount is under £100 → Pay'));
    assert.ok(!paths.some(l => l.startsWith('- After Pay')), 'a step with one plain way on has no line');
  },
);

await c.check('a fork names every step it starts, and a way with nothing on it is always or otherwise', () => {
  const paths = under(specFor(clearance), 'Paths');
  assert.ok(
    paths.includes(
      '- After Security officer checks it is complete: Complete → Agency opens the case and Project security grants interim access',
    ),
    paths.join('\n'),
  );
  const tiny = {
    v: 1,
    name: 'Tiny',
    people: [{ id: 'p', name: 'P' }],
    steps: ['a', 'b', 'c', 'd'].map(id => ({ id, name: id.toUpperCase(), by: 'p', takes: 1 })),
    moves: [
      { id: 'm1', from: 'a', to: ['b', 'c', 'd'] },
      { id: 'm2', from: 'a', to: 'b' },
    ],
  };
  assert.deepEqual(under(specFor(read(tiny)), 'Paths'), ['- After A: always → B, C and D', '- After A: otherwise → B']);
  assert.deepEqual(under(specFor(read({ ...tiny, moves: [] })), 'Paths'), ['Every step leads straight on.']);
});

await c.check(
  'a message row says when it goes out, a reminder with its timing, and writes slots with the field’s label',
  () => {
    const spec = specFor(clearance);
    assert.deepEqual(rowOf(spec, 'Messages', 'Referee 2').slice(1), [
      'letter',
      'On entering Referee 2 replies',
      'Reference request',
    ]);
    const reminders = under(spec, 'Messages').filter(l => cells(l)[3] === 'Reminder: reference request');
    assert.equal(cells(reminders[0] ?? '')[2], 'Reminder 7 days into Referee 2 replies, then every 7 days');
    const once = under(spec, 'Messages').find(l => cells(l)[3] === 'Your questionnaire is waiting');
    assert.equal(cells(once ?? '')[2], 'Reminder 7 days into Candidate fills in the questionnaire');
    const slots = under(spec, 'Messages').find(l => cells(l)[3]?.startsWith('Clearance requested'));
    assert.equal(cells(slots ?? '')[3], 'Clearance requested for {Candidate}', 'the label, not the id `name`');
    const ends = under(specFor(expense), 'Messages').map(l => cells(l)[2]);
    assert.ok(ends.includes('When the case ends Rejected') && ends.includes('When the case ends Paid'));
  },
);

await c.check('a rule says which cases break it, and that it held in every other case', () => {
  const rules = under(specFor(expense), 'Rules');
  const at = rules.indexOf('- Over £1,000 is paid only after finance approves.');
  assert.ok(at >= 0, rules.join('\n'));
  assert.equal(rules[at + 1], '  Broken by: Taxi and hotel');
  const held = rules.indexOf('- Under £100 is paid without approval.');
  assert.equal(rules[held + 1], '  Held in every case');
  const slip = under(specFor(clearance), 'Rules');
  assert.equal(
    slip[1],
    '  Broken by: Ravi, SC; Ravi, SC, one referee slow; Questionnaire sent back once; Refused',
    'cases are told apart by a semicolon, since their names hold commas',
  );
  assert.equal(
    under(specOf(expense, []), 'Rules')[1],
    '  No case has tried it',
    'with no run, nothing was held either',
  );
});

await c.check('a case row has its path, where it ended, how long it took and the rules it broke', () => {
  const spec = specFor(expense);
  assert.deepEqual(rowOf(spec, 'Cases', 'Team lunch'), [
    'Team lunch',
    'Submit expense → Pay',
    'Paid',
    '2 days 6 min',
    'None',
  ]);
  assert.deepEqual(rowOf(spec, 'Cases', 'Taxi and hotel'), [
    'Taxi and hotel',
    'Submit expense → Manager approves → Pay',
    'Paid',
    '3 days 6 min',
    'Over £1,000 is paid only after finance approves.',
  ]);
  assert.equal(rowOf(specFor(clearance), 'Cases', 'Not eligible')[2], 'Not eligible');
});

await c.check('a case that goes round for ever, or ends nowhere, says so in place of an end', () => {
  const rounds = {
    v: 1,
    name: 'Rounds',
    people: [{ id: 'p', name: 'P' }],
    steps: [{ id: 'a', name: 'Check', by: 'p', takes: 1 }],
    moves: [{ id: 'm', from: 'a', to: 'a' }],
    cases: [{ id: 'k', name: 'Forever' }],
  };
  assert.equal(rowOf(specFor(read(rounds)), 'Cases', 'Forever')[2], 'Cut off: Check was reached more than 50 times');
  assert.equal(rowOf(specFor(read({ ...rounds, moves: [] })), 'Cases', 'Forever')[2], 'No end reached');
});

await c.check('what a name holds cannot break a table, run two lines together or open a tag', () => {
  const evil = read({
    v: 1,
    name: 'Flow <i>one</i>\nline two',
    people: [{ id: 'p', name: 'Pat | P\n<b>x</b> a\\|b', role: 'C:\\', authority: ['Sign | seal'] }],
    steps: [{ id: 'a', name: 'Step | one', by: 'p', takes: 1 }],
    cases: [{ id: 'k', name: 'Case | 1\nof 2' }],
  });
  const spec = specFor(evil);
  assert.equal(spec.split('\n')[0], '# Flow \\<i>one\\</i> line two');
  assert.ok(!/(^|[^\\])</.test(spec), 'every < is escaped, so no tag opens');
  assert.deepEqual(rowOf(spec, 'People', 'Pat | P <b>x</b> a\\|b'), [
    'Pat | P <b>x</b> a\\|b',
    'C:\\',
    '',
    'Sign | seal',
  ]);
  for (const heading of ['People', 'Steps', 'Cases']) {
    const table = under(spec, heading);
    const columns = cells(table[0] ?? '').length;
    for (const row of table) assert.equal(cells(row).length, columns, `${heading}: ${row}`);
  }
  for (const flow of [expense, clearance])
    for (const heading of ['People', 'Steps', 'Messages', 'Cases']) {
      const table = under(specFor(flow), heading);
      for (const row of table) assert.equal(cells(row).length, cells(table[0] ?? '').length, `${flow.name}: ${row}`);
    }
});

await c.check('a field condition reads as a comparison in words, with the label and the money written out', () => {
  say(
    expense,
    [amount('>', 1000), 'Amount is over £1,000'],
    [amount('>=', 100), 'Amount is £100 or more'],
    [amount('<', 100), 'Amount is under £100'],
    [amount('<=', 1001), 'Amount is £1,001 or less'],
    [amount('=', 100), 'Amount is £100'],
    [amount('!=', 100), 'Amount is not £100'],
    [amount('>=', 1000.5), 'Amount is £1,000.50 or more'],
    [field('reason', 'set'), 'Reason for rejecting is filled in'],
    [field('receipt', '=', true), 'Receipt is yes'],
    [field('purpose', '!=', 'Train'), 'Purpose is not Train'],
  );
  say(clearance, [field('level', '=', 'SC'), 'Level is SC'], [field('eligible', '=', false), 'Eligible is no']);
  say({ ...expense, currency: '€' }, [amount('>', 1000), 'Amount is over €1,000']);
  const counted = read({
    v: 1,
    name: 'Count',
    people: [{ id: 'p', name: 'P' }],
    fields: [{ id: 'n', label: 'Items', type: 'number' }],
    steps: [{ id: 'a', name: 'A', by: 'p', takes: 1 }],
  });
  say(counted, [field('n', '>', 1000), 'Items is over 1000'], [field('n', '<=', 2.5), 'Items is 2.5 or less']);
});

await c.check('a step, an end and what a person knows are named, not numbered', () => {
  say(
    expense,
    [finance, 'Finance checks has happened'],
    [paid, 'the case ended Paid'],
    [{ kind: 'knows', person: 'priya', field: 'amount' }, 'Priya knows Amount'],
  );
  say(clearance, [{ kind: 'knows', person: 'ref2', field: 'project' }, 'Referee 2 knows Project']);
});

await c.check('all, any and not read in the fewest words that keep their meaning', () => {
  const big = amount('>', 1000);
  const small = amount('<', 100);
  const not = (of: Cond): Cond => ({ kind: 'not', of });
  const all = (...of: Cond[]): Cond => ({ kind: 'all', of });
  const any = (...of: Cond[]): Cond => ({ kind: 'any', of });
  say(
    expense,
    [all(big, paid), 'Amount is over £1,000 and the case ended Paid'],
    [any(big, small), 'Amount is over £1,000 or Amount is under £100'],
    [not(big), 'Amount is not over £1,000'],
    [not(amount('>=', 100)), 'Amount is not £100 or more'],
    [not(amount('!=', 5)), 'Amount is £5'],
    [not(amount('=', 5)), 'Amount is not £5'],
    [not(field('reason', 'set')), 'Reason for rejecting is not filled in'],
    [not(finance), 'Finance checks has not happened'],
    [not(paid), 'the case did not end Paid'],
    [not({ kind: 'knows', person: 'jo', field: 'receipt' }), 'Jo does not know Receipt'],
    [not(not(big)), 'Amount is over £1,000'],
    [not(all(big, paid)), 'it is not the case that Amount is over £1,000 and the case ended Paid'],
    [
      all(big, not(any(finance, paid))),
      'Amount is over £1,000 and (it is not the case that Finance checks has happened or the case ended Paid)',
    ],
    [any(all(big, paid), small), '(Amount is over £1,000 and the case ended Paid) or Amount is under £100'],
    [all(any(big, small), paid), '(Amount is over £1,000 or Amount is under £100) and the case ended Paid'],
    [all(big, all(small, paid)), 'Amount is over £1,000 and Amount is under £100 and the case ended Paid'],
    [any(any(big, small), paid), 'Amount is over £1,000 or Amount is under £100 or the case ended Paid'],
    [all(big), 'Amount is over £1,000'],
    [all(), 'always'],
    [any(), 'never'],
  );
});

c.done();

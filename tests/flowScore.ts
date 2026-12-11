// How a process scores on its cases, and how one version compares with another on the same cases, with no app: scoreOf on
// the expense approval flow's six runs (the typical time, handovers, how long Sam hears nothing, rule breaks), what the
// tries of flowTries.ts do to each number, and compareRuns saying for each case whether its check holds, still breaks,
// now breaks or no longer breaks, with newBreaks naming the rules a change puts a case against.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { type Outcome, runCase } from '../src/kit/process/engine/run.ts';
import { type CaseChange, compareRuns, newBreaks, scoreOf } from '../src/kit/process/engine/score.ts';
import { applyTries, type Try } from '../src/kit/process/engine/tries.ts';
import { checks } from './support/checks.ts';

const read = (raw: unknown): Flow => {
  const p = parseFlow(raw);
  if (p.kind === 'bad') assert.fail(`the flow doesn't read:\n  ${p.errors.join('\n  ')}`);
  return p.flow;
};
const expense = read(JSON.parse(fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8')));
const runs = (flow: Flow) => flow.cases.map(k => runCase(flow, k));
const tried = (...tries: Try[]) => {
  const { flow, ignored } = applyTries(expense, tries);
  assert.deepEqual(ignored, [], 'every try applies');
  return flow;
};
const compared = (flow: Flow) => compareRuns({ flow: expense, runs: runs(expense) }, { flow, runs: runs(flow) });
const checkOf = (changes: CaseChange[], id: string) => {
  const change = changes.find(x => x.kase === id);
  if (!change) assert.fail(`no ${id}`);
  return change;
};
const caseOf = (id: string) => {
  const k = expense.cases.find(x => x.id === id);
  if (!k) assert.fail(`no case ${id}`);
  return k;
};
const outcome = (broken: string[]): Outcome => ({ events: [], path: [], hours: 0, broken });

const c = checks();

await c.check('a process is scored by its typical time, handovers, silence and breaks', () => {
  // Hours the six cases took: Team lunch 48.1 (0.1 to submit, 48 to pay), Train, Laptop and Taxi 72.1 (0.1 + 24 + 48),
  // Conference 49.1 (0.1 + 24, then 25 in Finance, which rejects it), Hotel 144.1 (0.1 + 96 with Priya away + 48). In order
  // 48.1 49.1 72.1 72.1 72.1 144.1, the middle two are both 72.1.
  // Handovers: Team lunch 1 (Sam to Jo), Train, Laptop, Taxi and Hotel 2 each (Sam to Priya, Priya to Jo), Conference 2
  // (Sam to Priya, Priya to Jo, and its move to the end Rejected is none): 11 over 6 cases.
  // Sam is told "with Priya" at 0.1, and the result at the end, so his longest wait is Hotel's: 0.1 to 144.1, 144 hours.
  // Taxi breaks "Over £1,000 is paid only after finance approves", and nothing else breaks anything.
  assert.deepEqual(scoreOf(expense, runs(expense)), {
    typical: 72.1,
    handovers: 11 / 6,
    silence: { person: 'sam', hours: 144 },
    breaks: 1,
  });
});

await c.check('the typical time is the middle of the cases that ended, and 0 when none did', () => {
  const all = runs(expense);
  assert.equal(scoreOf(expense, all.slice(0, 3)).typical, 72.1, 'the middle of 48.1, 72.1 and 72.1');
  assert.equal(scoreOf(expense, all.slice(0, 2)).typical, 60.1, 'between the middle two of 48.1 and 72.1');
  const stopped = tried({ kind: 'off', move: 'w-under' });
  assert.equal(runs(stopped)[0]?.end, undefined, 'Team lunch has nowhere to go');
  assert.equal(scoreOf(stopped, runs(stopped)).typical, 72.1, 'so it is not among the five that ended');
  assert.deepEqual(scoreOf(expense, []), { typical: 0, handovers: 0, silence: { person: 'sam', hours: 0 }, breaks: 0 });
});

await c.check('giving Pay to Priya takes a handover off each case that went to Pay after her', () => {
  // Team lunch 1, Train, Laptop, Taxi and Hotel 1 each (Sam to Priya, then Priya to Priya is none), Conference 2: 7 of 6
  const given = tried({ kind: 'give', step: 'pay', person: 'priya' });
  assert.equal(scoreOf(given, runs(given)).handovers, 7 / 6);
});

await c.check('telling Sam when Priya is reminded shortens the time he hears nothing', () => {
  const flow = tried({ kind: 'tell', message: 'reminder', person: 'sam' });
  // Hotel now tells him at 72.1, between the 0.1 and the 144.1, so 72 is the longest, and Train's 0.1 to 72.1 is the same
  assert.deepEqual(scoreOf(flow, runs(flow)).silence, { person: 'sam', hours: 72 });
  assert.equal(scoreOf(expense, runs(expense)).silence.hours, 144);
});

await c.check('a reminder after 48 hours reaches Priya sooner, and nothing else about the cases changes', () => {
  const flow = tried({ kind: 'number', part: 'reminders', id: 'chase', field: 'after', value: 48 });
  const changes = compared(flow);
  const hotel = checkOf(changes, 'away');
  const firstReminder = (o: Outcome) => o.events.find(e => e.kind === 'reminder')?.at;
  assert.equal(firstReminder(hotel.before), 72.1);
  assert.equal(firstReminder(hotel.after), 48.1);
  assert.deepEqual(
    changes.map(x => [x.kase, x.check]),
    [
      ['lunch', 'holds'],
      ['train', 'holds'],
      ['laptop', 'holds'],
      ['taxi', 'still-breaks'],
      ['conference', 'holds'],
      ['away', 'holds'],
    ],
  );
  assert.deepEqual(newBreaks(changes), []);
});

await c.check('a change that leaves a case with no way on says it stops, not that it holds', () => {
  const flow = tried({ kind: 'off', move: 'w-under' });
  const lunch = checkOf(compared(flow), 'lunch');
  assert.equal(lunch.before.end, 'paid');
  assert.equal(lunch.after.end, undefined);
  assert.equal(lunch.check, 'stops');
  assert.deepEqual(lunch.rules, []);
});

await c.check('Finance checking over £5,000 and a reminder at 48 hours: Taxi still breaks, Conference now does', () => {
  const flow = tried(
    { kind: 'number', part: 'moves', id: 'w-small', field: 'value', value: 5000 },
    { kind: 'number', part: 'moves', id: 'w-big', field: 'value', value: 5000 },
    { kind: 'number', part: 'reminders', id: 'chase', field: 'after', value: 48 },
  );
  const changes = compared(flow);
  assert.deepEqual(
    changes.map(x => [x.kase, x.check, x.rules]),
    [
      ['lunch', 'holds', []],
      ['train', 'holds', []],
      ['laptop', 'holds', []],
      ['taxi', 'still-breaks', ['finance-first']],
      ['conference', 'now-breaks', ['finance-first']],
      ['away', 'holds', []],
    ],
  );
  const conference = checkOf(changes, 'conference');
  assert.equal(conference.before.end, 'rejected');
  assert.equal(conference.after.end, 'paid');
  assert.deepEqual(newBreaks(changes), ['finance-first']);
  assert.equal(
    checkOf(changes, 'away').after.events.find(e => e.kind === 'reminder')?.at,
    48.1,
    'Hotel waited less before Priya was reminded',
  );
  assert.equal(scoreOf(flow, runs(flow)).breaks, 2, 'one rule break became two');
  assert.deepEqual(scoreOf(expense, runs(expense)).breaks, 1);
});

await c.check('a case that stops is said to stop, and a rule a case already broke is not a new break', () => {
  const lower = tried({ kind: 'number', part: 'moves', id: 'w-small', field: 'value', value: 1000 });
  const changes = compared(lower);
  // Taxi now goes to Finance, and the case never says what Finance chooses: it stops there, which matters more than the
  // rule it no longer breaks
  assert.deepEqual(checkOf(changes, 'taxi').check, 'stops');
  assert.deepEqual(checkOf(changes, 'taxi').before.broken, ['finance-first']);
  assert.deepEqual(newBreaks(changes), []);
  assert.equal(scoreOf(lower, runs(lower)).breaks, 0);
  // Skipping Finance puts Conference against finance-first, which Taxi already broke: newBreaks still names it, for Conference
  const skipped = tried({ kind: 'skip', step: 'finance', as: 'Approve' });
  assert.deepEqual(newBreaks(compared(skipped)), ['finance-first']);
});

await c.check('each case is judged by the rules it broke before and after', () => {
  const table: [string[], string[], CaseChange['check'], string[]][] = [
    [[], [], 'holds', []],
    [['a'], ['a'], 'still-breaks', ['a']],
    [[], ['a'], 'now-breaks', ['a']],
    [['a'], [], 'no-longer-breaks', ['a']],
    [['a'], ['a', 'b'], 'now-breaks', ['b']],
    [['a', 'b'], ['b'], 'still-breaks', ['b']],
    [['a'], ['b'], 'now-breaks', ['b']],
    [['a', 'b'], [], 'no-longer-breaks', ['a', 'b']],
  ];
  const cases = table.map((_, i) => ({ ...caseOf('lunch'), id: `c${i}` }));
  const flow = { ...expense, cases };
  const changes = compareRuns(
    { flow, runs: table.map(([was]) => outcome(was)) },
    { flow, runs: table.map(([, now]) => outcome(now)) },
  );
  assert.deepEqual(
    changes.map(x => [x.check, x.rules]),
    table.map(([, , check, rules]) => [check, rules]),
  );
  assert.deepEqual(newBreaks(changes), ['a', 'b'], 'each once, in the order they came');
});

await c.check('cases are paired by id, in the later version’s order, and one only one side has is left out', () => {
  const after = {
    ...expense,
    cases: [caseOf('taxi'), caseOf('lunch'), { ...caseOf('lunch'), id: 'new' }],
  };
  const changes = compareRuns({ flow: expense, runs: runs(expense) }, { flow: after, runs: runs(after) });
  assert.deepEqual(
    changes.map(x => [x.kase, x.check]),
    [
      ['taxi', 'still-breaks'],
      ['lunch', 'holds'],
    ],
    'Conference and the others are in the earlier one only, and New in the later one only',
  );
  assert.deepEqual(
    compareRuns({ flow: expense, runs: runs(expense) }, { flow: { ...expense, cases: [] }, runs: [] }),
    [],
  );
});

c.done();

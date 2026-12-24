// The engine that runs one case of a flow over time, with no app: each case of the expense approval flow takes its path
// and ends where it should (and the taxi breaks the rule it is there to break), reminders are sent once and never as a
// step finishes, a step that runs on certain days waits for one, a person acting and the clock moving give new states and
// leave the old ones as they were. How conditions and slots read is in flowCond.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import { holds } from '../src/kit/process/engine/cond.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import {
  act,
  advance,
  type Event,
  nextAt,
  type Outcome,
  runCase,
  type State,
  start,
} from '../src/kit/process/engine/run.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';

const fixture = (name: string) => read(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
const expense = fixture('expense');
const caseOf = (flow: Flow, id: string) => {
  const k = flow.cases.find(x => x.id === id);
  if (!k) assert.fail(`no case ${id}`);
  return k;
};
const run = (id: string) => runCase(expense, caseOf(expense, id));
// a flow of one person, p, with what a test adds; its first case is k
const tiny = (more: Record<string, unknown>) =>
  read({
    v: 1,
    name: 'Tiny',
    people: [{ id: 'p', name: 'P', sees: ['amount'] }],
    fields: [{ id: 'amount', label: 'Amount', type: 'money' }],
    cases: [{ id: 'k', name: 'K', values: { amount: 50 } }],
    ...more,
  });
const messages = (events: Event[]) => events.flatMap(e => (e.kind === 'message' ? [e] : []));
const reminders = (events: Event[]) => events.flatMap(e => (e.kind === 'reminder' ? [e] : []));
const starts = (events: Event[]) => events.flatMap(e => (e.kind === 'start' ? [`${e.step}@${e.at}`] : []));
// the case run to its end by asking when the next thing happens and moving the clock there, as the views will
const finished = (flow: Flow, id: string): State => {
  let s = start(flow, caseOf(flow, id));
  for (let at = nextAt(s); at !== undefined; at = nextAt(s)) s = advance(s, at);
  return s;
};
const outcome = (o: Outcome, path: string[], end: string, broken: string[] = []) => {
  assert.deepEqual(o.path, path, 'path');
  assert.equal(o.end, end, 'end');
  assert.deepEqual(o.broken, broken, 'broken rules');
};

const c = checks();

await c.check('a small expense is paid with no approval, and Sam is told in pounds', () => {
  const o = run('lunch');
  outcome(o, ['submit', 'pay'], 'paid');
  assert.equal(o.hours, 48.1);
  assert.deepEqual(
    messages(o.events).map(m => [m.to, m.text]),
    [['sam', '£99 is on its way to your account.']],
  );
});

await c.check('a train and a laptop stand go through approval and are paid', () => {
  for (const id of ['train', 'laptop']) {
    const o = run(id);
    outcome(o, ['submit', 'approve', 'pay'], 'paid');
    assert.equal(o.hours, 72.1, id);
  }
});

await c.check('a taxi at £1,001 skips finance, and breaks the rule that says it must not', () => {
  const o = run('taxi');
  outcome(o, ['submit', 'approve', 'pay'], 'paid', ['finance-first']);
  const last = o.events.at(-1);
  assert.deepEqual(last, { kind: 'broke', at: o.hours, rule: 'finance-first' }, 'found as the case ends');
});

await c.check('a conference rejected by finance tells Sam why, and breaks nothing', () => {
  const o = run('conference');
  outcome(o, ['submit', 'approve', 'finance'], 'rejected');
  assert.equal(o.hours, 49.1);
  const toSam = messages(o.events).filter(m => m.to === 'sam' && m.subject === 'Your expense was rejected');
  assert.deepEqual(
    toSam.map(m => m.text),
    ['Your expense of £1,250 was rejected: No receipt'],
  );
});

await c.check('a manager who is away is chased once, at three days, and not as the step finishes', () => {
  const o = run('away');
  outcome(o, ['submit', 'approve', 'pay'], 'paid');
  assert.deepEqual(
    reminders(o.events).map(r => [r.reminder, r.at]),
    [['chase', 72.1]],
    'the second is due at 96.1, when the step finishes',
  );
  const chase = messages(o.events).filter(m => m.message === 'reminder');
  assert.deepEqual(
    chase.map(m => [m.to, m.at, m.text]),
    [['priya', 72.1, 'It has waited 3 days.']],
  );
  // Pay, 48 hours, begins on the Friday at 09:06 and a day of its work is done in Jo's hours, which end at 17:00, so it ends
  // on the Monday at 09:06 and not 48 hours on, on the Sunday
  assert.equal(o.hours, 168.1);
});

await c.check('reminders of one step go out in time order, the flow’s first at a tie', () => {
  const flow = tiny({
    steps: [{ id: 's', name: 'S', by: 'p', takes: 100 }],
    reminders: [
      { id: 'r1', at: 's', after: 10, every: 30, send: 'm' },
      { id: 'r2', at: 's', after: 40, send: 'm' },
    ],
    messages: [{ id: 'm', to: 'p', via: 'email', on: { reminder: 'r1' }, subject: 'Waiting', text: '{waited}' }],
  });
  const o = runCase(flow, caseOf(flow, 'k'));
  assert.deepEqual(
    reminders(o.events).map(r => `${r.reminder}@${r.at}`),
    ['r1@10', 'r1@40', 'r2@40', 'r1@70'],
  );
  assert.deepEqual(
    messages(o.events).map(m => m.text),
    ['10 h', '1 day 16 h', '1 day 16 h', '2 days 22 h'],
  );
});

await c.check('a step on certain days waits for one, and does nothing until it starts', () => {
  const flow = (days: string[]) =>
    tiny({
      steps: [
        { id: 'a', name: 'A', by: 'p', takes: 120 },
        { id: 'b', name: 'B', by: 'p', takes: 1, days },
      ],
      moves: [
        { id: 'm1', from: 'a', to: 'b' },
        { id: 'm2', from: 'b', to: 'done' },
      ],
      ends: [{ id: 'done', name: 'Done' }],
      messages: [{ id: 'hi', to: 'p', via: 'email', on: { enter: 'b' }, subject: 'Hi', text: 'Hi' }],
    });
  const monday = flow(['mon']);
  const o = runCase(monday, caseOf(monday, 'k'));
  assert.deepEqual(starts(o.events), ['a@0', 'b@168'], 'reached on a Saturday, starts on Monday at 09:00');
  assert.deepEqual(
    messages(o.events).map(m => m.at),
    [168],
  );
  assert.equal(o.hours, 169);

  const waiting = advance(start(monday, caseOf(monday, 'k')), 120);
  assert.deepEqual(
    waiting.active.map(a => [a.step, a.reached, a.starts, a.due]),
    [['b', 120, 168, 169]],
  );
  assert.equal(nextAt(waiting), 168);
  assert.equal(act(waiting, 'b'), waiting, 'a step that has not started cannot be acted on');

  const saturday = flow(['sat']);
  assert.deepEqual(
    starts(runCase(saturday, caseOf(saturday, 'k')).events),
    ['a@0', 'b@120'],
    'on its day it starts at once',
  );
  const sunday = flow(['sun']);
  assert.deepEqual(
    starts(runCase(sunday, caseOf(sunday, 'k')).events),
    ['a@0', 'b@144'],
    'the next day it is allowed on',
  );
});

await c.check('a move to several steps starts them all, and the case ends with the last of them', () => {
  const flow = tiny({
    steps: [
      { id: 'a', name: 'A', by: 'p', takes: 1 },
      { id: 'x', name: 'X', by: 'p', takes: 2 },
      { id: 'y', name: 'Y', by: 'p', takes: 5 },
    ],
    moves: [
      { id: 'fork', from: 'a', to: ['x', 'y'] },
      { id: 'mx', from: 'x', to: 'done' },
      { id: 'my', from: 'y', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
  });
  const s = finished(flow, 'k');
  assert.deepEqual(starts(s.events), ['a@0', 'x@1', 'y@1']);
  assert.deepEqual([s.ended, s.at, s.done], [['done', 'done'], 6, true]);
});

await c.check('a waiting step starts at its hour even when another step finishes at that hour', () => {
  const flow = tiny({
    steps: [
      { id: 'a', name: 'A', by: 'p', takes: 0 },
      { id: 'x', name: 'X', by: 'p', takes: 24 },
      { id: 'y', name: 'Y', by: 'p', takes: 1, days: ['tue'] },
    ],
    moves: [
      { id: 'fork', from: 'a', to: ['x', 'y'] },
      { id: 'mx', from: 'x', to: 'done' },
      { id: 'my', from: 'y', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    messages: [{ id: 'hi', to: 'p', via: 'email', on: { enter: 'y' }, subject: 'Hi', text: 'Hi' }],
  });
  for (const s of [finished(flow, 'k'), start(flow, caseOf(flow, 'k'))]) {
    const done = s.done ? s : advance(s, 100);
    assert.deepEqual(starts(done.events), ['a@0', 'x@0', 'y@24'], 'Y waits for Tuesday, when X finishes');
    assert.deepEqual(
      messages(done.events).map(m => m.at),
      [24],
      'Y’s enter message goes out as it starts',
    );
  }
});

await c.check('a step with no move that applies stops its branch, quietly', () => {
  const flow = tiny({
    steps: [{ id: 'a', name: 'A', by: 'p', takes: 1 }],
    moves: [
      {
        id: 'big',
        from: 'a',
        to: 'done',
        if: { field: 'amount', op: '>', value: 100 },
      },
    ],
    ends: [{ id: 'done', name: 'Done' }],
  });
  const o = runCase(flow, caseOf(flow, 'k'));
  assert.deepEqual(
    o.events.map(e => e.kind),
    ['start', 'finish', 'stopped'],
  );
  assert.equal('end' in o, false, 'no end was reached');
  assert.equal(o.hours, 1);
});

await c.check('each visit to a step takes its own choice, and the last one is used again', () => {
  const flow = (choices: string[], to: string[]) =>
    tiny({
      steps: [
        { id: 'work', name: 'Work', by: 'p', takes: 1 },
        { id: 'check', name: 'Check', by: 'p', takes: 1 },
      ],
      moves: [
        { id: 'go', from: 'work', to },
        { id: 'back', from: 'check', to: 'work', choice: 'Back' },
        { id: 'pass', from: 'check', to: 'done', choice: 'Pass' },
      ],
      ends: [{ id: 'done', name: 'Done' }],
      cases: [{ id: 'k', name: 'K', choices: { check: choices } }],
    });
  const looped = flow(['Back', 'Back', 'Pass'], ['check']);
  const o = runCase(looped, caseOf(looped, 'k'));
  assert.deepEqual(o.path, ['work', 'check', 'work', 'check', 'work', 'check']);
  assert.deepEqual(
    o.events.flatMap(e => (e.kind === 'finish' && e.step === 'check' ? [e.choice] : [])),
    ['Back', 'Back', 'Pass'],
  );
  const twice = flow(['Pass'], ['check', 'check']);
  const t = runCase(twice, caseOf(twice, 'k'));
  assert.deepEqual(
    t.events.flatMap(e => (e.kind === 'finish' && e.step === 'check' ? [e.choice] : [])),
    ['Pass', 'Pass'],
    'the second visit finds the list used up',
  );
});

await c.check('what a person knows: what their step shows them, and what a message names', () => {
  const lunch = finished(expense, 'lunch');
  assert.deepEqual(lunch.known, { sam: ['amount', 'purpose', 'receipt'], priya: [], jo: ['amount', 'purpose'] });
  assert.equal(holds({ kind: 'knows', person: 'jo', field: 'amount' }, lunch), true);
  assert.equal(holds({ kind: 'knows', person: 'jo', field: 'receipt' }, lunch), false);

  const flow = tiny({
    people: [
      { id: 'p', name: 'P' },
      { id: 'q', name: 'Q' },
    ],
    fields: [
      { id: 'amount', label: 'Amount', type: 'money' },
      { id: 'note', label: 'Note', type: 'text' },
    ],
    steps: [{ id: 'a', name: 'A', by: 'p', takes: 1 }],
    moves: [{ id: 'm', from: 'a', to: 'done' }],
    ends: [{ id: 'done', name: 'Done' }],
    messages: [
      { id: 'told', to: 'q', via: 'email', on: { end: 'done' }, subject: 'Done', text: 'Total {amount}, {note}.' },
    ],
  });
  const s = finished(flow, 'k');
  assert.deepEqual(s.known, { p: [], q: ['amount'] });
});

await c.check('a person acting finishes the step now, with their choice and not the case’s', () => {
  const s = advance(start(expense, caseOf(expense, 'train')), 1);
  assert.deepEqual(
    s.active.map(a => a.step),
    ['approve'],
  );
  const rejected = act(s, 'approve', 'Reject');
  assert.equal(rejected.done, true);
  assert.deepEqual(rejected.ended, ['rejected']);
  assert.deepEqual(
    rejected.events.slice(-5).map(e => e.kind),
    ['finish', 'move', 'end', 'message', 'broke'],
  );
  assert.deepEqual(
    rejected.events.at(-1),
    { kind: 'broke', at: 1, rule: 'say-why' },
    'the train has no reason to give',
  );
  assert.equal(
    rejected.events.find(e => e.kind === 'finish' && e.step === 'approve')?.at,
    1,
    'when they acted, not when it was due',
  );
  assert.equal(nextAt(rejected), undefined);

  const approved = act(s, 'approve');
  assert.deepEqual(approved.ended, [], 'with no choice given the case’s own is used');
  assert.deepEqual(
    approved.active.map(a => [a.step, a.starts, a.due]),
    [['pay', 1, 49]],
  );
  assert.equal(act(s, 'pay'), s, 'a step that is not running cannot be acted on');
});

await c.check('the clock moving to a later hour changes nothing but the hour, and never goes back', () => {
  const s = start(expense, caseOf(expense, 'lunch'));
  assert.equal(nextAt(s), 0.1);
  const later = advance(s, 0.05);
  assert.deepEqual(later, { ...s, at: 0.05 });
  assert.equal(advance(later, 0.01).at, 0.05);
  const over = advance(s, 1000);
  assert.deepEqual([over.done, over.at], [true, 48.1], 'the clock stops where the case ended');
  assert.equal(nextAt(over), undefined);
});

await c.check('advancing in pieces comes to the same case as running it straight through', () => {
  for (const id of ['conference', 'away']) {
    let s = start(expense, caseOf(expense, id));
    for (let at = 7; at < 200; at += 7) s = advance(s, at);
    assert.deepEqual(s.events, run(id).events, id);
    assert.deepEqual(finished(expense, id).events, run(id).events, id);
  }
});

await c.check('the state given to advance or act is left as it was', () => {
  const s = advance(start(expense, caseOf(expense, 'conference')), 30);
  const before = structuredClone(s);
  const later = advance(s, 1000);
  assert.deepEqual(s, before, 'after advance');
  assert.notEqual(later, s);
  const acted = act(s, 'finance', 'Approve');
  assert.deepEqual(s, before, 'after act');
  assert.notEqual(acted, s);
  assert.equal(s.done, false);
  assert.equal(s.active.length, 1);
});

await c.check('every case of both reference flows runs to an end, forks and sent-back loops included', () => {
  for (const flow of [expense, fixture('clearance')])
    for (const k of flow.cases) {
      const o = runCase(flow, k);
      assert.ok(o.end !== undefined && o.hours > 0, `${flow.name}: ${k.id} ends`);
      assert.equal(o.events.at(-1)?.at, o.hours, `${flow.name}: ${k.id}'s last event is when it ended`);
    }
});

c.done();

// The engine for processes where several people work at once, with no app: a step that joins its branches waits for every
// one that can still reach it (and lets go when a branch stops quietly), rules that must always hold are reported the
// first time they break, a case that goes round for ever is stopped, and what each person knows is read at any hour. The
// clearance flow's cases run through all of it; how a case runs one step at a time is in flowEngine.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { heldFor } from '../src/kit/process/engine/reach.ts';
import {
  act,
  advance,
  type Event,
  knowsAt,
  nextAt,
  runCase,
  type State,
  start,
} from '../src/kit/process/engine/run.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';

const clearance = read(JSON.parse(fs.readFileSync('tests/fixtures/flow/clearance.flow.json', 'utf8')));
const caseOf = (flow: Flow, id: string) => {
  const k = flow.cases.find(x => x.id === id);
  if (!k) assert.fail(`no case ${id}`);
  return k;
};
const run = (id: string) => runCase(clearance, caseOf(clearance, id));
const begin = (id: string) => start(clearance, caseOf(clearance, id));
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
const step = (id: string, takes: number, more: Record<string, unknown> = {}) => ({
  id,
  name: id,
  by: 'p',
  takes,
  ...more,
});
const system = [{ id: 'p', name: 'P', sees: ['amount'], system: true }]; // every hour: no nights between 50 visits
type Sent = Extract<Event, { kind: 'message' }>;
const sent = (events: Event[], message: string) =>
  events.find((e): e is Sent => e.kind === 'message' && e.message === message);
// the hours at which a step started or finished
const hours = (events: Event[], kind: 'start' | 'finish', id: string) =>
  events.flatMap(e => ((e.kind === 'start' || e.kind === 'finish') && e.kind === kind && e.step === id ? [e.at] : []));
const person = (k: ReturnType<typeof knowsAt>, id: string) => {
  const p = k[id];
  if (!p) assert.fail(`no person ${id}`);
  return p;
};
const broke = (events: Event[]) => events.flatMap(e => (e.kind === 'broke' ? [`${e.rule}@${e.at}`] : []));
const starts = (events: Event[]) => events.flatMap(e => (e.kind === 'start' ? [`${e.step}@${e.at}`] : []));
const finished = (s: State): State => {
  for (let at = nextAt(s); at !== undefined; at = nextAt(s)) s = advance(s, at);
  return s;
};

const c = checks();

await c.check('the adjudicator starts once, when the slowest of the three checks comes in, and not before', () => {
  const o = run('smooth');
  assert.equal(o.end, 'cleared');
  const slowest = Math.max(
    ...['records-check', 'reference-1', 'reference-2'].flatMap(id => hours(o.events, 'finish', id)),
  );
  assert.equal(slowest, hours(o.events, 'finish', 'records-check')[0], 'the records check is the slowest');
  assert.deepEqual(hours(o.events, 'start', 'adjudicate'), [slowest]);
  assert.equal(slowest, 912);
  assert.equal(finished(begin('smooth')).visits.adjudicate, 1, 'three branches reached it, and it is one visit');
  assert.deepEqual(
    o.events.filter(e => e.kind === 'finish' && e.step === 'adjudicate').map(e => e.at),
    [960],
    'takes its 48 hours from then',
  );
});

await c.check(
  'a joining step that is held cannot be acted on, and waits for the checks with nothing due of its own',
  () => {
    const mid = advance(begin('smooth'), 400);
    assert.deepEqual(
      mid.active.map(a => [a.step, a.held, a.started]),
      [
        ['records-check', false, true],
        ['adjudicate', true, false],
      ],
      'both referees are back, the records check is not',
    );
    assert.equal(nextAt(mid), 912, 'the next thing is the records check finishing');
    assert.equal(act(mid, 'adjudicate'), mid, 'the held step cannot be finished');
    const before = structuredClone(mid);
    assert.equal(advance(mid, 911).active.find(a => a.step === 'adjudicate')?.held, true);
    assert.deepEqual(mid, before, 'and the state given is left as it was');
    const released = advance(mid, 912);
    assert.deepEqual(
      released.active.map(a => [a.step, a.held, a.started, a.starts, a.due]),
      [['adjudicate', false, true, 912, 960]],
    );
  },
);

await c.check('a held step is held for the active steps that can still reach it, and for none once it goes', () => {
  const held = (s: State) => heldFor(s, 'adjudicate');
  // Referee 1 is back, and Records checks and Referee 2 are not
  const open = advance(begin('smooth'), 340);
  assert.deepEqual(held(open), ['records-check', 'reference-2'], 'in the order they were reached');
  const mid = advance(open, 400);
  assert.deepEqual(held(mid), ['records-check']);
  const released = advance(mid, 912);
  assert.equal(released.active.find(a => a.step === 'adjudicate')?.held, false);
  assert.deepEqual(held(released), [], 'nothing can reach it once it goes, and it does not hold itself');
  // interim access runs beside the agency opening the case but leads nowhere near the adjudicator
  const both = advance(begin('smooth'), 200);
  assert.ok(both.active.some(a => a.step === 'interim'));
  assert.deepEqual(held(both), ['open'], 'a branch that can’t reach it is not one it waits for');
});

await c.check('access is interim once interim access is granted and full once the candidate is briefed', () => {
  const s = begin('smooth');
  assert.equal(advance(s, 215).values.access, 'none');
  assert.equal(advance(s, 216).values.access, 'interim');
  assert.equal(advance(s, 959).values.access, 'interim');
  const last = finished(s);
  assert.deepEqual([last.values.access, last.values.status], ['full', 'granted']);
});

await c.check(
  'the referees’ rule breaks once, as the second referee’s request goes out, and nothing else breaks',
  () => {
    const o = run('smooth');
    const request = sent(o.events, 'ref2-request');
    assert.ok(request, 'the request went out');
    assert.deepEqual(broke(o.events), [`referees-blind@${request.at}`]);
    assert.equal(request.at, 240);
    assert.deepEqual(
      o.broken,
      ['referees-blind'],
      'once, though the second referee knows the project for the rest of it',
    );
    assert.ok(o.events.findIndex(e => e.kind === 'broke') > o.events.indexOf(request), 'found after the message');
  },
);

await c.check(
  'a slow second referee is reminded once, 168 hours in, and the adjudicator still waits for the records',
  () => {
    const o = run('slow-referee');
    const [began] = hours(o.events, 'start', 'reference-2');
    assert.deepEqual(
      o.events.flatMap(e => (e.kind === 'reminder' ? [[e.reminder, e.at - (began ?? 0)]] : [])),
      [['chase-ref2', 168]],
    );
    assert.deepEqual(hours(o.events, 'finish', 'reference-2'), [456]);
    assert.deepEqual(hours(o.events, 'start', 'adjudicate'), hours(o.events, 'finish', 'records-check'));
    assert.equal(o.end, 'cleared');
  },
);

await c.check('a questionnaire sent back is filled in again, and the case clears', () => {
  const o = run('sent-back');
  assert.equal(o.end, 'cleared');
  assert.equal(finished(begin('sent-back')).visits.questionnaire, 2);
  assert.deepEqual(
    o.events.flatMap(e => (e.kind === 'finish' && e.step === 'complete' ? [e.choice] : [])),
    ['Send back', 'Complete'],
  );
  assert.equal(hours(o.events, 'start', 'adjudicate').length, 1);
  assert.deepEqual(o.broken, ['referees-blind']);
});

await c.check('a refusal gives Ravi the reason and tells the sponsor only the name', () => {
  const o = run('refused');
  assert.equal(o.end, 'refused');
  assert.ok(sent(o.events, 'refused-ravi')?.text.includes('Undeclared debts'), 'Ravi is told why');
  assert.deepEqual(o.broken, ['referees-blind'], 'the sponsor-blind rule holds');
  const alex = person(knowsAt(finished(begin('refused'))), 'alex');
  assert.deepEqual(alex.knows, ['level', 'name'], 'not the findings or the reason');
  assert.deepEqual(
    [alex.told?.message, alex.told?.text],
    ['refused-alex', 'Ravi has not been granted clearance.'],
    'told only the name',
  );
});

await c.check('a candidate who is not eligible stops the case at once, and nothing after eligibility starts', () => {
  const o = run('not-eligible');
  assert.equal(o.end, 'ineligible');
  assert.deepEqual(o.path, ['request', 'eligibility']);
  assert.deepEqual(o.broken, []);
});

await c.check('asking for more sends it round again and the adjudicator holds for the checks each time', () => {
  const smooth = caseOf(clearance, 'smooth');
  const again = { ...smooth, choices: { ...smooth.choices, adjudicate: ['Ask for more', 'Grant'] } };
  const o = runCase(clearance, again);
  assert.equal(o.end, 'cleared');
  const begun = hours(o.events, 'start', 'adjudicate');
  assert.equal(begun.length, 2);
  const slowest = (after: number, before: number) =>
    Math.max(
      ...['records-check', 'reference-1', 'reference-2'].flatMap(id =>
        hours(o.events, 'finish', id).filter(h => h > after && h <= before),
      ),
    );
  assert.deepEqual(begun, [slowest(0, begun[0] ?? 0), slowest(begun[0] ?? 0, begun[1] ?? 0)], 'each round');
  assert.deepEqual(o.broken, ['referees-blind']);
});

await c.check('a fork where one branch stops quietly still lets the join start, as that branch stops', () => {
  const flow = tiny({
    steps: [step('a', 1), step('x', 2), step('y', 5), step('j', 1, { join: 'all' })],
    moves: [
      { id: 'fork', from: 'a', to: ['x', 'y'] },
      { id: 'mx', from: 'x', to: 'j' },
      { id: 'my', from: 'y', to: 'j', if: { field: 'amount', op: '>', value: 100 } },
      { id: 'mj', from: 'j', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
  });
  const o = runCase(flow, caseOf(flow, 'k'));
  assert.deepEqual(
    starts(o.events),
    ['a@0', 'x@1', 'y@1', 'j@6'],
    'y can reach j along its move, whatever its condition',
  );
  assert.deepEqual(
    o.events.find(e => e.kind === 'stopped'),
    { kind: 'stopped', at: 6, step: 'y' },
  );
  assert.equal(o.end, 'done');
  assert.equal(o.hours, 7);
});

await c.check('a move to several steps holds its joining step whatever the order it names them in', () => {
  const flow = (to: string[]) =>
    tiny({
      steps: [step('a', 1), step('x', 3), step('j', 1, { join: 'all' })],
      moves: [
        { id: 'fork', from: 'a', to },
        { id: 'mx', from: 'x', to: 'j' },
        { id: 'mj', from: 'j', to: 'done' },
      ],
      ends: [{ id: 'done', name: 'Done' }],
    });
  for (const to of [
    ['j', 'x'],
    ['x', 'j'],
  ]) {
    const f = flow(to);
    assert.deepEqual(starts(runCase(f, caseOf(f, 'k')).events), ['a@0', 'x@1', 'j@4'], to.join());
  }
});

await c.check('a joining step waits for its days from the hour it is let go', () => {
  const flow = tiny({
    steps: [step('a', 1), step('x', 2), step('y', 130), step('j', 1, { join: 'all', days: ['mon'] })],
    moves: [
      { id: 'fork', from: 'a', to: ['x', 'y'] },
      { id: 'mx', from: 'x', to: 'j' },
      { id: 'my', from: 'y', to: 'j' },
      { id: 'mj', from: 'j', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
  });
  const o = runCase(flow, caseOf(flow, 'k'));
  assert.deepEqual(starts(o.events), ['a@0', 'x@1', 'y@1', 'j@168'], 'let go on a Saturday, starts on the Monday');
  assert.equal(o.hours, 169);
});

await c.check('steps held for each other do not stall the case', () => {
  const flow = tiny({
    steps: [step('a', 1), step('x', 1), step('y', 2), step('j1', 1, { join: 'all' }), step('j2', 1, { join: 'all' })],
    moves: [
      { id: 'fork', from: 'a', to: ['x', 'y'] },
      { id: 'mx', from: 'x', to: 'j1' },
      { id: 'my', from: 'y', to: 'j2' },
      { id: 'm1', from: 'j1', to: 'j2' },
      { id: 'again', from: 'j2', to: 'j1', choice: 'Again' },
      { id: 'stop', from: 'j2', to: 'done', choice: 'Stop' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K', choices: { j2: 'Stop' } }],
  });
  const o = runCase(flow, caseOf(flow, 'k'));
  assert.deepEqual(starts(o.events), ['a@0', 'x@1', 'y@1', 'j1@3', 'j2@4'], 'each can reach the other: the first goes');
  assert.equal(o.end, 'done');
});

await c.check('a case that goes round more than 50 times stops at the 51st, with no end rule checked', () => {
  const rounds = (again: number) =>
    tiny({
      people: system,
      steps: [step('s', 1)],
      moves: [
        { id: 'back', from: 's', to: 's', choice: 'Again' },
        { id: 'out', from: 's', to: 'done', choice: 'Stop' },
      ],
      ends: [{ id: 'done', name: 'Done' }],
      rules: [{ id: 'big', text: 'Big', must: { field: 'amount', op: '>', value: 100 } }],
      cases: [{ id: 'k', name: 'K', values: { amount: 50 }, choices: { s: [...Array(again).fill('Again'), 'Stop'] } }],
    });

  const fifty = rounds(49);
  const ok = runCase(fifty, caseOf(fifty, 'k'));
  assert.equal(ok.path.length, 50, 'the 50th visit is allowed');
  assert.deepEqual([ok.end, ok.loop, ok.broken], ['done', undefined, ['big']], 'and its end rule is checked');

  const forever = rounds(50);
  const o = runCase(forever, caseOf(forever, 'k'));
  assert.equal(o.path.length, 50, 'the 51st does not start');
  assert.equal(o.loop, 's');
  assert.deepEqual(o.events.at(-1), { kind: 'loop', at: 50, step: 's' });
  assert.deepEqual([o.end, o.broken, o.hours], [undefined, [], 50], 'it ended nowhere, and checked no end rule');
  const s = finished(start(forever, caseOf(forever, 'k')));
  assert.deepEqual([s.done, s.active, s.visits.s, nextAt(s)], [true, [], 51, undefined]);
});

await c.check('a loop stops the case even from a move to several steps, and holds nothing back', () => {
  const flow = tiny({
    people: system,
    steps: [step('s', 1), step('t', 1), step('j', 1, { join: 'all' })],
    moves: [{ id: 'm', from: 's', to: ['t', 's', 'j'] }],
  });
  const o = runCase(flow, caseOf(flow, 'k'));
  assert.equal(o.loop, 's');
  const s = advance(start(flow, caseOf(flow, 'k')), 50);
  assert.deepEqual(
    [s.done, s.active, s.events.at(-1)?.kind],
    [true, [], 'loop'],
    'the join the move went on to is not reached',
  );
});

await c.check('rules that always hold are reported at the event that breaks them, and once', () => {
  const flow = tiny({
    steps: [step('a', 1), step('b', 1), step('c', 1)],
    moves: [
      { id: 'm1', from: 'a', to: 'b' },
      { id: 'm2', from: 'b', to: 'c' },
    ],
    rules: [
      { id: 'no-c', text: 'Never reaches c', when: 'always', must: { not: { visited: 'c' } } },
      {
        id: 'if-c',
        text: 'Big once at c',
        when: 'always',
        if: { visited: 'c' },
        must: { field: 'amount', op: '>', value: 100 },
      },
      { id: 'fine', text: 'Fine', when: 'always', must: { visited: 'a' } },
    ],
  });
  const o = runCase(flow, caseOf(flow, 'k'));
  assert.deepEqual(broke(o.events), ['no-c@2', 'if-c@2'], 'as c is reached, in the flow’s order, each once');
});

await c.check(
  'what each person knows is read at any hour: what they know, the last thing sent them, and what they are doing',
  () => {
    const s = begin('smooth');
    const everyone = clearance.people.map(p => p.id);
    const before = knowsAt(advance(s, 239));
    assert.deepEqual(Object.keys(before), everyone, 'every person in the flow');
    assert.deepEqual(person(before, 'ref2'), { knows: [], doing: [] });

    const now = knowsAt(advance(s, 240));
    assert.deepEqual(person(now, 'ref2').knows, ['name', 'project'], 'their request names the project');
    assert.equal(person(now, 'ref2').told?.message, 'ref2-request');
    assert.deepEqual(person(now, 'ref1').knows, ['name'], 'the first referee’s does not');
    assert.deepEqual(
      Object.entries(now).flatMap(([id, k]) => (k.doing.length > 0 ? [[id, ...k.doing]] : [])),
      [
        ['records', 'records-check'],
        ['ref1', 'reference-1'],
        ['ref2', 'reference-2'],
      ],
      'the steps that have started and not finished',
    );
    assert.equal('told' in person(now, 'kim'), false, 'nothing has been sent to the adjudicator');

    assert.deepEqual(person(knowsAt(advance(s, 911)), 'kim'), { knows: [], doing: [] }, 'held, so not yet doing it');
    const decides = person(knowsAt(advance(s, 912)), 'kim');
    assert.deepEqual(decides.doing, ['adjudicate']);
    assert.deepEqual(decides.knows, ['name', 'level', 'answers', 'project']);

    const slow = person(knowsAt(advance(begin('slow-referee'), 410)), 'ref2');
    assert.deepEqual([slow.told?.message, slow.told?.at], ['ref2-reminder', 408], 'the last of what was sent to them');
  },
);

c.done();

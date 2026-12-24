// What a process gets wrong before any case runs, and what each role carries, with no app: authority nobody holds, a step
// that uses what its person can't see, a step no case reaches, a person with nothing to do, and for each person the
// steps they do and decide, their hours and messages over the runs of the cases, and what they hand to another
// organisation. The expense and clearance flows are read as they are, then taken apart where a test needs a fault.
import assert from 'node:assert';
import fs from 'node:fs';
import { type Finding, findings, type RoleStat, roleStats } from '../src/kit/process/engine/checks.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { type Outcome, runCase } from '../src/kit/process/engine/run.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';

const fixture = (name: string) => read(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
const expense = fixture('expense');
const clearance = fixture('clearance');
const runAll = (flow: Flow): Outcome[] => flow.cases.map(k => runCase(flow, k));
const runOf = (flow: Flow, id: string): Outcome => {
  const k = flow.cases.find(x => x.id === id);
  if (!k) assert.fail(`no case ${id}`);
  return runCase(flow, k);
};
const stat = (stats: RoleStat[], id: string): RoleStat => {
  const s = stats.find(x => x.person === id);
  if (!s) assert.fail(`no person ${id}`);
  return s;
};
// hours are kept to the millionth
const tick = (h: number) => Math.round(h * 1e6) / 1e6;
const edited = (flow: Flow, change: (f: Flow) => void): Flow => {
  const f = structuredClone(flow);
  change(f);
  return f;
};
const person = (flow: Flow, id: string) => {
  const p = flow.people.find(x => x.id === id);
  if (!p) assert.fail(`no person ${id}`);
  return p;
};
const move = (flow: Flow, id: string) => {
  const m = flow.moves.find(x => x.id === id);
  if (!m) assert.fail(`no move ${id}`);
  return m;
};
// a flow with the parts a test gives it; each step is by a person and takes the hours given
const flowOf = (more: Record<string, unknown>): Flow => read({ v: 1, name: 'Test', ...more });
const who = (id: string, more: Record<string, unknown> = {}) => ({ id, name: id, ...more });
const step = (id: string, by: string, more: Record<string, unknown> = {}) => ({ id, name: id, by, takes: 1, ...more });

const c = checks();

await c.check(
  'expense: Pay needs what nobody holds and Finance checks uses what Jo cannot see, and nothing else',
  () => {
    // in the flow's order, so Finance checks (unseen receipt) comes before Pay (nobody holds "Release payments")
    const expected: Finding[] = [
      { kind: 'unseen', step: 'finance', person: 'jo', field: 'receipt' },
      { kind: 'no-authority', step: 'pay', person: 'jo', needs: 'Release payments', holders: [] },
    ];
    assert.deepEqual(findings(expense), expected);
  },
);

await c.check('clearance: nothing is wrong with it, and taking it apart finds each fault where it is made', () => {
  // Every step with a `needs` is done by someone who holds it (Alex, Dana, Morgan, Casey, Kim), every field a step uses is
  // one its person sees (Dana: name, answers; Kim: answers, findings), all eleven steps are reached from the request along
  // its moves (the forks included) and everyone does a step, so the list is empty.
  assert.deepEqual(findings(clearance), []);
  assert.ok(
    clearance.steps.some(s => s.needs) && clearance.steps.some(s => s.uses.length),
    'there was something to find',
  );

  const broken = edited(clearance, f => {
    person(f, 'dana').authority = []; // Dana can no longer check eligibility, and Alex now can
    person(f, 'alex').authority.push('Check eligibility');
    move(f, 'w-complete').to = ['open']; // nothing leads to the interim access any more
    person(f, 'kim').sees = ['name', 'level', 'answers', 'project']; // Kim no longer sees the findings
  });
  const expected: Finding[] = [
    { kind: 'no-authority', step: 'eligibility', person: 'dana', needs: 'Check eligibility', holders: ['alex'] },
    { kind: 'unreachable', step: 'interim' },
    { kind: 'unseen', step: 'adjudicate', person: 'kim', field: 'findings' },
  ];
  assert.deepEqual(findings(broken), expected);
});

await c.check(
  'a step asks for authority its person lacks: the holders are everyone who has it, in the flow order',
  () => {
    const flow = flowOf({
      people: [who('a', { authority: ['Sign'] }), who('b'), who('c', { authority: ['Sign'] })],
      steps: [step('s1', 'a', { needs: 'Sign' }), step('s2', 'b', { needs: 'Sign' }), step('s3', 'c')],
      moves: [
        { id: 'm1', from: 's1', to: 's2' },
        { id: 'm2', from: 's2', to: 's3' },
      ],
    });
    const expected: Finding[] = [{ kind: 'no-authority', step: 's2', person: 'b', needs: 'Sign', holders: ['a', 'c'] }];
    assert.deepEqual(findings(flow), expected, 'a and c hold it and do not need telling; b is the one without it');
  },
);

await c.check(
  'a step that uses fields its person cannot see is reported once for each, in the order it uses them',
  () => {
    const flow = flowOf({
      people: [who('a', { sees: ['purpose'] }), who('b')],
      fields: [
        { id: 'amount', label: 'Amount', type: 'money' },
        { id: 'purpose', label: 'Purpose', type: 'text' },
        { id: 'receipt', label: 'Receipt', type: 'yesno' },
      ],
      steps: [step('s1', 'a', { uses: ['receipt', 'purpose', 'amount'] }), step('s2', 'b')],
      moves: [{ id: 'm1', from: 's1', to: 's2' }],
    });
    const expected: Finding[] = [
      { kind: 'unseen', step: 's1', person: 'a', field: 'receipt' },
      { kind: 'unseen', step: 's1', person: 'a', field: 'amount' },
    ];
    assert.deepEqual(findings(flow), expected, 'purpose is seen; s2 uses nothing, so b needs to see nothing');
  },
);

await c.check(
  'a step no path of moves from the first step leads to is unreachable, and so is one only it leads to',
  () => {
    const flow = flowOf({
      people: [who('a')],
      ends: [{ id: 'done', name: 'Done' }],
      steps: [
        step('s1', 'a'),
        step('s2', 'a'),
        step('s3', 'a'),
        step('s4', 'a'),
        step('s5', 'a'),
        step('s6', 'a'),
        step('s7', 'a'),
      ],
      moves: [
        { id: 'm1', from: 's1', to: ['s2', 's6'] }, // a fork reaches both
        { id: 'm2', from: 's2', to: 's1', choice: 'Again' }, // a loop back to the first step
        { id: 'm3', from: 's2', to: 'done', choice: 'Stop' },
        { id: 'm4', from: 's3', to: 's4' }, // s3 leads on, but nothing leads to s3
        { id: 'm5', from: 's6', to: 's7' },
      ],
    });
    const expected: Finding[] = [
      { kind: 'unreachable', step: 's3' },
      { kind: 'unreachable', step: 's4' },
      { kind: 'unreachable', step: 's5' },
    ];
    assert.deepEqual(findings(flow), expected, 's1 is the start though nothing leads to it; s7 is reached through s6');
  },
);

await c.check('a person who does no step and is sent no message is idle, after every step finding', () => {
  const flow = flowOf({
    people: [who('a'), who('b'), who('c'), who('d')],
    steps: [step('s1', 'a', { needs: 'Approve' })],
    messages: [{ id: 'told', to: 'b', via: 'email', on: { enter: 's1' }, subject: 'Hello', text: 'A step began.' }],
  });
  const expected: Finding[] = [
    { kind: 'no-authority', step: 's1', person: 'a', needs: 'Approve', holders: [] },
    { kind: 'idle', person: 'c' },
    { kind: 'idle', person: 'd' },
  ];
  assert.deepEqual(findings(flow), expected, 'a does a step and b is only told; c and d are asked for nothing');
});

await c.check(
  'expense roles over its six cases: Priya decides at approve, Jo carries finance and pay, no one hands off',
  () => {
    const stats = roleStats(expense, runAll(expense));
    assert.deepEqual(
      stats.map(s => s.person),
      ['sam', 'priya', 'jo'],
    );
    // Approve is reached in train, laptop, taxi, conference and away. It takes 24 hours in four of them and 96 in away
    // (that case's own time), so 4 x 24 + 96 = 192 hours, over six runs. Its message to Priya goes in those five, and
    // away's reminder at 72 hours is the sixth (the one due at 96 loses to the finish), so 6 messages over six runs.
    assert.deepEqual(stat(stats, 'priya'), {
      person: 'priya',
      steps: ['approve'],
      decides: ['approve'],
      hours: 192 / 6,
      told: 6 / 6,
      handsOff: 0,
    });
    // Finance checks runs once, in conference (taxi, at 1001, is under the "1001 or less" move and goes to Pay), for 25
    // hours. Pay runs in lunch, train, laptop and taxi for 48 each, and in away for 72: it begins on a Friday, and a day of
    // its work, which has to be done in Jo's hours, ends on the Monday after, so 25 + 4 x 48 + 72 = 289 hours, over six
    // runs. Jo is told once, when finance begins in conference.
    assert.deepEqual(stat(stats, 'jo'), {
      person: 'jo',
      steps: ['finance', 'pay'],
      decides: ['finance'],
      hours: tick(289 / 6),
      told: 1 / 6,
      handsOff: 0,
    });
    // Sam submits in six runs at 0.1 hours each; is told "with Priya" in five, rejected in one and paid in five
    assert.deepEqual(stat(stats, 'sam'), {
      person: 'sam',
      steps: ['submit'],
      decides: [],
      hours: 0.1,
      told: 11 / 6,
      handsOff: 0,
    });
    assert.ok(
      stats.every(s => s.handsOff === 0),
      'the company is the only organisation',
    );
  },
);

await c.check('hours and messages are averaged over the runs given, and none given is none', () => {
  const away = runOf(expense, 'away'); // approve takes 96 here, and the reminder at 72 hours goes out
  const priya = stat(roleStats(expense, [away]), 'priya');
  assert.equal(priya.hours, 96, 'one run: all of its 96 hours');
  assert.equal(priya.told, 2, 'one run: told of the expense and reminded');
  const twice = stat(roleStats(expense, [away, runOf(expense, 'lunch')]), 'priya');
  assert.equal(twice.hours, 48, 'lunch never reaches her, so 96 over two runs');
  assert.equal(twice.told, 1);

  const none = roleStats(expense, []);
  assert.deepEqual(
    none.map(s => [s.hours, s.told]),
    [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
  );
  assert.deepEqual(stat(none, 'jo').steps, ['finance', 'pay'], 'what a person does does not depend on a run');
});

await c.check('clearance roles: Dana decides two steps and hands off twice, and hours leave out waiting', () => {
  const runs = runAll(clearance);
  const stats = roleStats(clearance, runs);
  // Eligibility runs in all five cases for 24 hours (120). Complete runs once in four of them and twice in sent-back,
  // five times in all, for 24 hours each (120). Over five runs that is 240 / 5 = 48. Dana is told once in each run, of
  // the request to check eligibility. In the smooth case Complete is reached at hour 146, a Sunday, and starts on the
  // Monday at 168: the 22 hours between are waiting, and are not hers.
  const smooth = runOf(clearance, 'smooth').events;
  assert.deepEqual(
    smooth.filter(e => e.kind === 'start' && e.step === 'complete').map(e => e.at),
    [168],
  );
  assert.deepEqual(stat(stats, 'dana'), {
    person: 'dana',
    steps: ['eligibility', 'complete'],
    decides: ['eligibility', 'complete'],
    hours: 48,
    told: 5 / 5,
    handsOff: 2, // Complete moves to Casey's open and to Morgan's interim access; Eligibility and the send-back stay with Ravi
  });
  // Moves out of each person's steps to a step in another organisation (Defence, Contractor, Vetting agency, Referees):
  // Alex's request goes to Dana (1). Dana's complete goes to Casey and to Morgan (2). Casey's open forks to the records
  // check, which is the agency's own, and to the two referees (2). Kim's adjudicate goes to Morgan's brief and, to ask for
  // more, to Ravi's questionnaire; the refusal is an end (2). Each referee's reply goes to Kim (1 each). Morgan's steps
  // lead nowhere or to the end, Ravi's questionnaire to Dana, who is in his own organisation, and the records check to Kim
  // in its own.
  assert.deepEqual(
    stats.map(s => [s.person, s.handsOff]),
    [
      ['alex', 1],
      ['morgan', 0],
      ['ravi', 0],
      ['dana', 2],
      ['casey', 2],
      ['records', 0],
      ['kim', 2],
      ['ref1', 1],
      ['ref2', 1],
    ],
  );
  // Adjudicate is held until the slowest check is in, and then takes 48 hours in the four cases that reach it (smooth,
  // slow-referee, sent-back, refused): 4 x 48 / 5 = 38.4. The hours it is held are not Kim's.
  assert.equal(stat(stats, 'kim').hours, tick((4 * 48) / 5));
  assert.deepEqual(stat(stats, 'kim').decides, ['adjudicate']);
  assert.deepEqual(stat(stats, 'ravi').decides, [], 'filling in a questionnaire is not a choice');
});

await c.check('a move to two steps of another organisation hands off two, and nothing else counts', () => {
  const flow = flowOf({
    orgs: [
      { id: 'x', name: 'X' },
      { id: 'y', name: 'Y' },
    ],
    people: [who('a', { org: 'x' }), who('b', { org: 'x' }), who('c', { org: 'y' }), who('d', { org: 'y' }), who('e')],
    ends: [{ id: 'done', name: 'Done' }],
    steps: [step('s1', 'a'), step('s2', 'c'), step('s3', 'd'), step('s4', 'b'), step('s5', 'e'), step('s6', 'c')],
    moves: [
      { id: 'm1', from: 's1', to: ['s2', 's3'] }, // two steps in Y: 2
      { id: 'm2', from: 's1', to: 's4', choice: 'Back' }, // b is in a's own organisation: 0
      { id: 'm3', from: 's1', to: 'done', choice: 'Stop' }, // an end is no one's step: 0
      { id: 'm4', from: 's1', to: 's5', choice: 'Ask' }, // e belongs to no organisation: 0
      { id: 'm5', from: 's5', to: 's6' }, // e hands nothing off, having no organisation
      { id: 'm6', from: 's2', to: 's6' }, // c to c: 0
    ],
  });
  const stats = roleStats(flow, []);
  assert.deepEqual(
    stats.map(s => [s.person, s.handsOff]),
    [
      ['a', 2],
      ['b', 0],
      ['c', 0],
      ['d', 0],
      ['e', 0],
    ],
  );
  assert.deepEqual(stat(stats, 'a').decides, ['s1'], 'some of its moves are a choice');
  assert.deepEqual(stat(stats, 'c').decides, [], 'none of s2 and s6 are');
});

await c.check('a step that waits for its days counts the hours it took, not the wait', () => {
  const flow = flowOf({
    people: [who('p'), who('q')],
    steps: [step('s1', 'p', { takes: 120 }), step('s2', 'q', { takes: 10, days: ['mon'] })],
    moves: [{ id: 'm1', from: 's1', to: 's2' }],
    cases: [{ id: 'k', name: 'K' }],
  });
  const run = runCase(flow, flow.cases[0] ?? assert.fail('no case'));
  // s1 ends at hour 120, a Saturday; s2 may only be done on a Monday, so it starts at 168 and ends at 178
  assert.deepEqual(
    run.events.filter(e => e.kind === 'start' || e.kind === 'finish').map(e => `${e.kind}:${e.step}@${e.at}`),
    ['start:s1@0', 'finish:s1@120', 'start:s2@168', 'finish:s2@178'],
  );
  const stats = roleStats(flow, [run]);
  assert.equal(stat(stats, 'p').hours, 120);
  assert.equal(stat(stats, 'q').hours, 10, 'ten hours of work, not the 58 since it was reached');
});

await c.check('a step still running when a looping case is stopped counts nothing', () => {
  const flow = flowOf({
    // systems work every hour, so the fifty one-hour visits run back to back, not across the nights between a person's days
    people: [who('p', { system: true }), who('q', { system: true })],
    steps: [step('s1', 'p', { takes: 1 }), step('s2', 'q', { takes: 100 })],
    moves: [{ id: 'm1', from: 's1', to: ['s2', 's1'] }],
    cases: [{ id: 'k', name: 'K' }],
  });
  const run = runCase(flow, flow.cases[0] ?? assert.fail('no case'));
  assert.equal(run.loop, 's1', 's1 is reached over and over, and the case is stopped');
  assert.equal(run.path.filter(s => s === 's2').length, 50, 'and s2 was started each time, finishing none of them');
  const stats = roleStats(flow, [run]);
  assert.equal(stat(stats, 'p').hours, 50, 'fifty one-hour visits finished');
  assert.equal(stat(stats, 'q').hours, 0);
});

c.done();

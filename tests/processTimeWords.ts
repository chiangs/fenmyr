// What the Time view says of a case, with no app: the headline made from the case's largest hold-up (sent back, a step that
// could start sooner, a step that took longer than usual, or none, and a case that stops short of an end), its steps as
// rows of bars with the words each carries, the table of what would save the most, the total with what it was before
// changes were tried, and the axis the timeline is drawn on. On the client onboarding, expense and clearance flows.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Case, Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { applyTries } from '../src/kit/process/engine/tries.ts';
import { percent, scaleOf } from '../src/kit/process/views/timeScale.ts';
import { type CaseTime, caseTime, longestCase, type Saving } from '../src/kit/process/views/timeWords.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';
import { first, move, step, tiny } from './support/tinyFlow.ts';

const load = (name: string) => read(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
const onboarding = load('onboarding');
const clearance = load('clearance');
const expense = load('expense');

const caseOf = (flow: Flow, name: string): Case => {
  const k = flow.cases.find(x => x.name === name);
  if (!k) assert.fail(`no case ${name}`);
  return k;
};
const timeOf = (flow: Flow, name: string, was?: { flow: Flow; name: string }): CaseTime => {
  const k = caseOf(flow, name);
  return caseTime(flow, k, runCase(flow, k), was && runCase(was.flow, caseOf(was.flow, was.name)));
};
const runs = (flow: Flow) => flow.cases.map(k => runCase(flow, k));
const stale = timeOf(onboarding, 'With stale docs');
// the onboarding flow with the order for the hardware started with the request, so that the stale case's send-backs save the
// most
const hardwareSooner = applyTries(onboarding, [{ kind: 'sooner', step: 'hardware', after: 'request' }]).flow;
// the same process with everyone working every hour, where six steps could start sooner or were sent back
const allDay: Flow = { ...onboarding, people: onboarding.people.map(p => ({ ...p, system: true })) };
// a row's words, which the button beside them (fix) doesn't change
const words = ({ what, happened, saves }: Saving) => ({ what, happened, saves });

const c = checks();

await c.check('a case sent back is headed by what being sent back cost of the whole', () => {
  // the order started with the request saves a day, more than any send-back, which saves 20 hours
  assert.equal(stale.headline, 'Order hardware waits for steps it may not need');
  assert.equal(stale.took, 'Took 15.2 days');
  assert.equal(
    timeOf(hardwareSooner, 'With stale docs').headline,
    'Being sent back to Create account cost 4 of the 14.2 days',
  );
  assert.equal(
    timeOf(allDay, 'With stale docs').headline,
    'Being sent back to Create account cost 3.8 of the 11.6 days',
  );
  // it is sent back to the step the move's far end leads to, which is the move's own end for the questionnaire
  assert.equal(
    timeOf(clearance, 'Questionnaire sent back once').headline,
    'Being sent back to Candidate fills in the questionnaire cost 7 of the 50 days',
  );
});

await c.check('a step that could start sooner is headed as a question the app cannot answer', () => {
  // four steps could start with the request, and each would save 3 days: the first is told
  assert.equal(timeOf(onboarding, 'As documented').headline, 'Send training list waits for steps it may not need');
  assert.equal(stale.headline, 'Order hardware waits for steps it may not need');
});

await c.check('a step that took longer than usual says how long, and its usual', () => {
  assert.equal(timeOf(expense, 'Hotel, Priya away').headline, 'Manager approves took 4 days, not its usual 1 day');
});

await c.check('a case nothing held up says which step was longest', () => {
  assert.equal(
    timeOf(expense, 'Conference, no receipt').headline,
    'Nothing held this case up. Its longest step is Finance checks, 1 day 1 h',
  );
  assert.equal(timeOf(expense, 'Team lunch').headline, 'Nothing held this case up. Its longest step is Pay, 2 days');
  assert.deepEqual(timeOf(expense, 'Team lunch').savings, []);
});

await c.check('the hold-ups are a table of at most five: what, what happened and the days saved', () => {
  assert.deepEqual(stale.savings.map(words), [
    {
      what: 'Order hardware waits for steps it may not need',
      happened:
        'Order hardware starts after 11.2 days. If it doesn’t need what comes before it, it could start right after Request onboarding.',
      saves: '−1 day',
    },
    {
      what: 'Being sent back to Create account',
      happened: 'At Create account, “Details missing” sent the case to Answer missing details.',
      saves: '−0.8 days',
    },
    {
      what: 'Send training list waits for steps it may not need',
      happened:
        'Send training list starts after 3.2 days. If it doesn’t need what comes before it, it could start right after Request onboarding.',
      saves: '−0.8 days',
    },
    {
      what: 'Being sent back to Training on portal A',
      happened: 'At Training on portal A, “Link is stale” sent the case to Find the right training link.',
      saves: '−0.8 days',
    },
    {
      what: 'Create account for portal B waits for steps it may not need',
      happened:
        'Create account for portal B starts after 9.2 days. If it doesn’t need what comes before it, it could start right after Request onboarding. These are the same 0.8 days that starting Send training list sooner saves.',
      saves: '−0.8 days',
    },
  ]);
  const round = timeOf(allDay, 'With stale docs');
  assert.deepEqual(round.savings.slice(0, 3).map(words), [
    {
      what: 'Being sent back to Create account',
      happened: 'At Create account, “Details missing” sent the case to Answer missing details.',
      saves: '−3.8 days',
    },
    {
      what: 'Order hardware waits for steps it may not need',
      happened:
        'Order hardware starts after 8.3 days. If it doesn’t need what comes before it, it could start right after Request onboarding.',
      saves: '−3 days',
    },
    {
      what: 'Being sent back to Training on portal A',
      happened: 'At Training on portal A, “Link is stale” sent the case to Find the right training link.',
      saves: '−1.3 days',
    },
  ]);
  assert.equal(round.savings.length, 5, 'the sixth is left out');
  assert.deepEqual(timeOf(expense, 'Hotel, Priya away').savings.map(words), [
    {
      what: 'Manager approves took longer than usual',
      happened: 'Priya took 4 days, not the usual 1 day.',
      saves: '−4 days',
    },
  ]);
});

await c.check(
  'the steps are rows in the order first reached, with a bar for each visit and the going round marked',
  () => {
    const rows = stale.lanes.map(l => [
      l.name,
      l.who,
      l.bars.map(b => `${b.start}-${b.end}${b.again ? ' again' : ''}`),
    ]);
    assert.deepEqual(rows[0], ['Request onboarding', 'Host manager', ['0-4']]);
    assert.deepEqual(rows[1], ['Create account', 'IT service desk', ['4-28', '52-76 again']]);
    assert.deepEqual(rows[2], ['Answer missing details', 'Host manager', ['28-52 again']]);
    assert.equal(rows.length, 10);
    assert.equal(stale.hours, 364);
  },
);

await c.check('each bar says its step, who, which time, and when it starts and finishes and how long it takes', () => {
  assert.deepEqual(
    stale.lanes[1]?.bars.map(b => b.words),
    [
      'Create account, IT service desk, first time: starts 4 h in, finishes 1 day 4 h in, takes 1 day',
      'Create account, IT service desk, going round again: starts 2 days 4 h in, finishes 3 days 4 h in, takes 1 day',
    ],
  );
  assert.match(stale.lanes[0]?.bars[0]?.words ?? '', /starts at the start, finishes 4 h in, takes 4 h$/);
});

await c.check('the table has the same facts, a row for each visit in the order they started', () => {
  assert.equal(stale.facts.length, 12);
  assert.deepEqual(stale.facts.slice(2, 4), [
    {
      name: 'Answer missing details',
      who: 'Host manager',
      time: 'Going round again',
      starts: '1 day 4 h',
      finishes: '2 days 4 h',
      took: '1 day',
      work: 'Not said',
    },
    {
      name: 'Create account',
      who: 'IT service desk',
      time: 'Going round again',
      starts: '2 days 4 h',
      finishes: '3 days 4 h',
      took: '1 day',
      work: 'Not said',
    },
  ]);
});

await c.check('a case that stops short of an end says where, and has a timeline and no list', () => {
  const { flow } = applyTries(expense, [{ kind: 'off', move: 'w-under' }]);
  const lunch = timeOf(flow, 'Team lunch');
  assert.equal(lunch.headline, 'Stops short of an end: nothing leads on from Submit expense');
  assert.deepEqual(lunch.savings, []);
  assert.deepEqual(
    lunch.lanes.map(l => l.name),
    ['Submit expense'],
  );
  // a case cut off for going round too often says where, and the cap
  const loops = tiny({ steps: [step('a', 1), step('b', 1000)], moves: [move('a', ['a', 'b'])] });
  assert.equal(timeOf(loops, 'K').headline, 'Stops short of an end: a was reached more than 50 times');
  assert.deepEqual(timeOf(loops, 'K').savings, []);
});

await c.check('a case under two days is told in hours', () => {
  const t = timeOf(clearance, 'Not eligible');
  assert.equal(t.took, 'Took 26 hours');
  assert.equal(
    t.headline,
    'Nothing held this case up. Its longest step is Contractor security officer checks eligibility, 1 day',
  );
});

await c.check('with changes tried the total says what it was, and what did not change says so', () => {
  const { flow } = applyTries(onboarding, [
    { kind: 'sooner', step: 'hardware', after: 'request' },
    { kind: 'off', move: 'account-details' },
  ]);
  assert.equal(
    timeOf(flow, 'With stale docs', { flow: onboarding, name: 'With stale docs' }).took,
    'Took 10.2 days, was 15.2 days',
  );
  assert.equal(
    timeOf(flow, 'As documented', { flow: onboarding, name: 'As documented' }).took,
    'Took 8.2 days, was 11.2 days',
  );
  assert.equal(
    timeOf(onboarding, 'As documented', { flow: onboarding, name: 'As documented' }).took,
    'Took 11.2 days, as before',
  );
});

await c.check('a case a change leaves short of an end says when it stopped, not that it took less', () => {
  const { flow: cut } = applyTries(onboarding, [{ kind: 'off', move: 'request-account' }]);
  const name = 'With stale docs';
  assert.equal(timeOf(cut, name).took, 'Stopped after 4 h');
  assert.equal(
    timeOf(cut, name, { flow: onboarding, name }).took,
    'Stopped after 4 h, reached an end in 15.2 days before',
  );
  assert.equal(timeOf(onboarding, name, { flow: cut, name }).took, 'Took 15.2 days, stopped short before');
  assert.equal(timeOf(cut, name, { flow: cut, name }).took, 'Stopped after 4 h, as before');
});

await c.check('the case that takes longest comes first, the earliest on a tie', () => {
  assert.equal(longestCase(onboarding, runs(onboarding)), 'stale');
  assert.equal(longestCase(expense, runs(expense)), 'away');
  assert.equal(longestCase(clearance, runs(clearance)), 'sent-back');
  const tie = tiny({
    steps: [step('a', 5)],
    moves: [],
    cases: [
      { id: 'k', name: 'K' },
      { id: 'l', name: 'L' },
    ],
  });
  assert.equal(longestCase(tie, runs(tie)), 'k');
  assert.equal(longestCase({ ...tie, cases: [] }, []), undefined);
  assert.equal(first(tie).id, 'k');
});

await c.check('the axis has a tick for each week, or day under two weeks, or hour under two days', () => {
  const weeks = scaleOf(344);
  assert.deepEqual(
    weeks.ticks.map(t => [t.at, t.label]),
    [
      [0, 'Day 0'],
      [168, 'Day 7'],
      [336, 'Day 14'],
    ],
  );
  assert.deepEqual(
    scaleOf(200).ticks.map(t => t.label),
    ['Day 0', 'Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7', 'Day 8'],
  );
  assert.deepEqual(
    scaleOf(5).ticks.map(t => t.label),
    ['0 h', '1 h', '2 h', '3 h', '4 h', '5 h'],
  );
});

await c.check('no more than six ticks carry a label, so they fit a phone', () => {
  for (const hours of [5, 30, 200, 344, 1150, 9000]) {
    const labelled = scaleOf(hours).ticks.filter(t => t.labelled);
    assert.ok(labelled.length > 0 && labelled.length <= 6, `${hours} h has ${labelled.length} labels`);
    assert.equal(labelled[0]?.at, 0, 'the first is always labelled');
  }
});

await c.check(
  'the weekends are Saturday and Sunday of the clock that starts on Monday at 09:00, cut off where the case ends',
  () => {
    assert.deepEqual(scaleOf(344).weekends, [
      { from: 111, to: 159 },
      { from: 279, to: 327 },
    ]);
    assert.deepEqual(scaleOf(144.1).weekends, [{ from: 111, to: 144.1 }]);
    assert.deepEqual(scaleOf(100).weekends, []);
  },
);

await c.check('an hour is a percent of the way along, and a case of no time still has an axis', () => {
  assert.equal(percent(172, 344), 50);
  assert.equal(percent(1, 3), 33.33);
  assert.equal(scaleOf(0).total, 1);
});

c.done();
console.log('PROCESS TIME WORDS OK');

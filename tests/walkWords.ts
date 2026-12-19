// What the Walk view says as a case is walked, with no app: the clock in the first week and in the fifth, who the case is
// waiting on with one wait and with several, what a person is doing (the adjudicator held for three checks names the steps
// that can still reach it), what reached each person and what they did in order, which rule broke and what broke it, and
// how a case ends, including one cut off for going round too often, as Cases says it too.
// How it is drawn is in processWalk.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import { hoursText } from '../src/kit/process/engine/cond.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { advance, knowsAt, nextAt, runCase, type State, start } from '../src/kit/process/engine/run.ts';
import { outcomeText } from '../src/kit/process/views/caseWords.ts';
import { brokenRules } from '../src/kit/process/views/walkBroke.ts';
import { feedOf } from '../src/kit/process/views/walkFeed.ts';
import {
  clockText,
  doingOf,
  endText,
  groupsOf,
  nowText,
  runningOf,
  toldText,
  waitingLine,
} from '../src/kit/process/views/walkWords.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';
import { sim } from './support/simFlow.ts';

const fixture = (name: string) => read(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
const expense = fixture('expense');
const clearance = fixture('clearance');
const begin = (flow: Flow, id: string): State => {
  const k = flow.cases.find(x => x.id === id);
  if (!k) assert.fail(`no case ${id}`);
  return start(flow, k);
};
// the case moved on, one event at a time, until `done` says it is where the test wants it
const until = (s: State, done: (s: State) => boolean): State => {
  for (let at = nextAt(s); at !== undefined && !done(s); at = nextAt(s)) s = advance(s, at);
  return s;
};
const finished = (s: State) => until(s, () => false);

const c = checks();

await c.check('the clock reads a weekday and time in the first week and the week too after it', () => {
  assert.equal(clockText(0), 'Mon 09:00');
  assert.equal(clockText(0.1), 'Mon 09:06');
  assert.equal(clockText(15), 'Tue 00:00');
  assert.equal(clockText(48), 'Wed 09:00');
  assert.equal(clockText(158), 'Sun 23:00', 'the last hour of the first week');
  assert.equal(clockText(159), 'Week 2 · Mon 00:00', 'and the next');
  assert.equal(clockText(697), 'Week 5 · Tue 10:00');
});

await c.check('the waiting line names one person and for how long, or says how many at once and who', () => {
  const away = begin(expense, 'away');
  assert.equal(waitingLine(away), 'Day 1 · waiting on Sam', 'no time yet, so none said');
  assert.equal(waitingLine(advance(away, 0.1)), 'Day 1 · waiting on Priya');
  assert.equal(clockText(48.1), 'Wed 09:06');
  assert.equal(waitingLine(advance(away, 48.1)), 'Day 3 · waiting on Priya for 2 days');

  const open = until(begin(clearance, 'smooth'), s => s.active.length === 3);
  assert.equal(waitingLine(open), 'Day 11 · waiting on 3 at once: Records checks, Referee 1 and Referee 2');
  const two = until(open, s => s.active.filter(a => !a.held).length === 2);
  assert.equal(
    waitingLine(two),
    `Day ${Math.floor((two.at + 9) / 24) + 1} · waiting on 2 at once: Records checks and Referee 2`,
  );
  // the adjudicator held for them is not a wait of its own
  assert.ok(
    two.active.some(a => a.held),
    'the adjudicator is held',
  );
  assert.equal(waitingLine(finished(away)), 'Day 7 · finished');
});

await c.check('what steps have set is told as Now, and only once they have', () => {
  const s = begin(clearance, 'smooth');
  assert.equal(nowText(s), undefined);
  assert.equal(nowText(advance(s, 2)), 'Now: Status requested, Access none');
  assert.equal(nowText(begin(expense, 'taxi')), undefined, 'a flow whose steps set nothing says nothing');
});

await c.check('a person held for three checks says which steps can still reach theirs, and which are back', () => {
  const held = until(begin(clearance, 'smooth'), s => s.active.some(a => a.held));
  assert.deepEqual(doingOf(held, 'kim'), [
    {
      text: 'Adjudicator decides, held until Records checks and Referee 2 replies can no longer reach it',
      checks: [
        { who: 'Records checks', done: false },
        { who: 'Referee 1', done: true },
        { who: 'Referee 2', done: false },
      ],
    },
  ]);
  assert.deepEqual(runningOf(held, 'kim'), [], 'nothing to choose until it starts');
  const last = until(held, s => s.active.length === 2);
  assert.equal(
    doingOf(last, 'kim')[0]?.text,
    'Adjudicator decides, held until Records checks can no longer reach it',
    'one step left, named alone',
  );
  const decides = finished(held);
  assert.equal(decides.done, true);
  const ready = until(held, s => s.active.every(a => !a.held));
  assert.deepEqual(
    runningOf(ready, 'kim').map(r => r.options.map(o => `${o.choice}${o.own ? '*' : ''}`)),
    [['Grant*', 'Refuse', 'Ask for more']],
    'its choices, the case’s own marked',
  );
});

await c.check(
  'a person with a step running says how long they have had it, and when one held for a weekday starts',
  () => {
    const taxi = advance(begin(expense, 'away'), 0.1);
    assert.deepEqual(doingOf(taxi, 'priya'), [{ text: 'Manager approves, just started', checks: [] }]);
    assert.deepEqual(doingOf(advance(taxi, 24.1), 'priya'), [{ text: 'Manager approves, 1 day so far', checks: [] }]);
    // the security officer works weekdays: the questionnaire comes back on a Sunday and she starts on the Monday
    const sunday = until(begin(clearance, 'smooth'), s => s.at >= 146);
    assert.equal(clockText(sunday.at), 'Sun 11:00');
    assert.deepEqual(doingOf(sunday, 'dana'), [
      { text: 'Security officer checks it is complete, starts Week 2 · Mon 09:00', checks: [] },
    ]);
    assert.deepEqual(doingOf(taxi, 'sam'), []);
  },
);

await c.check('what a person knows, and was last told and when, is as the engine says', () => {
  const taxi = advance(begin(expense, 'taxi'), 0.1);
  const k = knowsAt(taxi);
  assert.equal(toldText(k.sam?.told), 'Last told Mon 09:06, “Your expense is with Priya”');
  assert.equal(toldText(k.jo?.told), 'Last told nothing');
});

await c.check('a person’s feed has their messages and their own steps in the order they happened', () => {
  const o = finished(begin(expense, 'taxi'));
  assert.deepEqual(
    feedOf(o, 'sam').map(f => (f.kind === 'note' ? f.text : `${f.how}: ${f.subject}`)),
    ['Started Submit expense', 'Finished Submit expense', 'Email: Your expense is with Priya', 'Email: Paid'],
  );
  assert.deepEqual(
    feedOf(o, 'priya').map(f => (f.kind === 'note' ? f.text : `${f.how}: ${f.subject}`)),
    ['Started Manager approves', 'Email: New expense to approve', 'Finished Manager approves and chose Approve'],
  );
  assert.deepEqual(feedOf(begin(expense, 'taxi'), 'jo'), [], 'nothing has reached Jo');
  assert.deepEqual(
    feedOf(finished(begin(expense, 'away')), 'priya').flatMap(f => (f.kind === 'message' ? [f.how] : [])),
    ['Email', 'Reminder'],
    'a reminder is told as one',
  );
});

await c.check('a rule that breaks says when and what at that hour broke it', () => {
  const smooth = begin(clearance, 'smooth');
  assert.deepEqual(brokenRules(smooth), []);
  const out = until(smooth, s => brokenRules(s).length > 0);
  const [b, ...more] = brokenRules(out);
  assert.equal(more.length, 0);
  assert.equal(b?.rule, 'Referees are never told which project the candidate is joining.');
  assert.equal(b?.cause, 'The letter “Reference request” to Referee 2 went out.');
  assert.equal(b?.when, clockText(out.at));
  assert.equal(brokenRules(finished(smooth)).length, 1, 'it is told once, and the others hold');

  const taxi = finished(begin(expense, 'taxi'));
  assert.deepEqual(
    brokenRules(taxi).map(x => [x.rule, x.cause]),
    [['Over £1,000 is paid only after finance approves.', 'The case ended Paid.']],
    'a rule about how the case ended is broken by the end',
  );
  assert.deepEqual(brokenRules(finished(begin(expense, 'conference'))), [], 'a case that keeps the rules breaks none');
});

await c.check('a case that has ended says how and how long', () => {
  const taxi = begin(expense, 'taxi');
  assert.equal(endText(taxi), undefined);
  assert.deepEqual(endText(finished(taxi)), { outcome: 'Paid', took: 'Took 3 days 6 min' });
  assert.equal(hoursText(72.1), '3 days 6 min');
  assert.equal(endText(finished(begin(clearance, 'not-eligible')))?.outcome, 'Not eligible');
});

await c.check('a case with nowhere to go says where it stopped, not that it finished', () => {
  // Finance checking only over £5,000 leaves Conference, at £1,250, with no way on after Priya approves
  const raised: Flow = {
    ...expense,
    moves: expense.moves.map(m =>
      m.id === 'w-big' && m.if?.kind === 'field' ? { ...m, if: { ...m.if, value: 5000 } } : m,
    ),
  };
  const stuck = finished(begin(raised, 'conference'));
  assert.equal(endText(stuck)?.outcome, 'Stopped at Manager approves: no way on');
  assert.match(waitingLine(stuck), / · stopped$/);
});

await c.check('a case sent round for ever is cut off, and Walk through and Cases say where and at what cap', () => {
  const loops = read(sim({ cases: [{ id: 'k', name: 'Back again', choices: { review: ['Send back'] } }] }));
  const ended = finished(begin(loops, 'k'));
  assert.deepEqual(endText(ended)?.outcome, 'Cut off: Check was reached more than 50 times');
  assert.match(waitingLine(ended), / · stopped$/);
  const kase = loops.cases[0] ?? assert.fail('no case');
  assert.equal(outcomeText(loops, runCase(loops, kase)), 'Cut off: Check was reached more than 50 times');
});

await c.check('people are grouped under their organisation, and not at all when the flow has none', () => {
  assert.deepEqual(
    groupsOf(expense).map(g => [g.heading, g.people.map(p => p.name)]),
    [['Company · internal', ['Sam', 'Priya', 'Jo']]],
  );
  assert.deepEqual(
    groupsOf(clearance).map(g => g.heading),
    ['Defence · internal', 'Contractor · external', 'Vetting agency · external', 'Referees · external'],
  );
  assert.deepEqual(
    groupsOf(fixture('leave')).map(g => [g.heading, g.people.length]),
    [[undefined, 3]],
    'one group and no heading',
  );
});

c.done();
console.log('WALK WORDS OK');

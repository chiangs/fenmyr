// When cases come in in the flows the guess panel tries, with no app: every way of trying a guess keeps them coming in at the
// hours of the flow it is tried from, whoever it makes the first person on the main path and whatever hours it gives someone, so
// that what is tried is the guess and nothing else. The one guess that changes when they come in, the one of when they come in,
// is the exception, and a person's own control, which changes the flow itself, is followed. What a run does with the hours is
// tests/arriveHours.ts.
import assert from 'node:assert';
import { arrivalClock, arrivesWith } from '../src/kit/process/engine/arriveHours.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf, withGuess } from '../src/kit/process/engine/guesses.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { matterLine } from '../src/kit/process/views/guessWords.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { person, small, step } from './support/arriveFlows.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';

const c = checks();
const must = <T>(x: T | undefined | null): T => x ?? assert.fail('nothing worked out');
const ONE = { count: 1, cards: ['p'] };
const WORK = { work: 4, workSaid: { cards: ['w'] } };

// the hours of the day of each case that comes in, in the first three runs, and the hour of the day an hour of the clock is
const comingIn = (flow: Flow, run: number) => madeCases(flow, run).flatMap(m => (m.going ? [] : [m.at]));
const hourOfDay = (at: number) => (at + 9) % 24;
const ways = (flow: Flow) =>
  guessesOf(flow).flatMap(t =>
    (['lower', 'higher'] as const).flatMap(dir => {
      const side = t[dir];
      return side ? [{ key: `${t.key} ${dir}`, side }] : [];
    }),
  );

// Portal takes each claim and sends 60% to Ann, who works 06:00 to 22:00, and the rest to Bob, who works 09:00 to 17:00: how
// often it goes to Ann is a guess that changes who the first person on the main path is
const routed = (): Flow =>
  readFlow({
    ...small(
      [
        person('portal', { system: true }),
        person('ann', { people: ONE, hours: { from: 6, to: 22, cards: ['h'] } }),
        person('bob', { people: ONE, hours: { from: 9, to: 17, cards: ['h'] } }),
      ],
      [
        step('submit', 'portal', { takes: 0, work: 0 }),
        step('a', 'ann', { takes: 4, ...WORK }),
        step('b', 'bob', { takes: 4, ...WORK }),
      ],
      { perWeek: 12 },
    ),
    moves: [
      { id: 'ma', from: 'submit', to: 'a', choice: 'to Ann', share: { of: 0.6, cards: [] } },
      { id: 'mb', from: 'submit', to: 'b', choice: 'to Bob' },
      { id: 'ea', from: 'a', to: 'done' },
      { id: 'eb', from: 'b', to: 'done' },
    ],
  });

// a clerk with no hours of their own, whose hours are tried, so that moves the hours a guess about someone with no hours
// of their own has them work in
const office = (more: Raw = {}): Flow =>
  readFlow(
    small([person('clerk', { people: ONE })], [step('do', 'clerk', { ...WORK, work: 1 })], { perWeek: 30, ...more }),
  );

await c.check('a guess that changes who the first person is leaves the hours cases come in in as they were', () => {
  const flow = routed();
  assert.equal(arrivesWith(flow), 'ann');
  const own = { days: [0, 1, 2, 3, 4], from: 6, to: 22 };
  assert.deepEqual(arrivalClock(flow), own);
  const [lower] = ways(flow).filter(w => w.key === 'choice:submit:to Ann lower');
  assert.equal(
    arrivesWith(must(lower).side.flow),
    'bob',
    'Bob is first on the main path when it goes to Ann 30% of the time',
  );
  for (const { key, side } of ways(flow).filter(w => !w.key.startsWith('arrive'))) {
    assert.deepEqual(arrivalClock(side.flow), own, key);
    for (const run of [0, 1, 2]) assert.deepEqual(comingIn(side.flow, run), comingIn(flow, run), `${key}, run ${run}`);
  }
  const hours = comingIn(must(lower).side.flow, 0).map(hourOfDay);
  assert.ok(hours.every(h => h >= 6 && h < 22) && hours.some(h => h < 9), 'in Ann’s hours, not Bob’s');
  assert.equal(
    matterLine(flow, must(guessAll(must(doneAll(flow))))),
    'If “submit” led to “to Ann” 30% of the time and not 60%, a typical case would take 2.1 days longer.',
  );
});

await c.check('the hours of someone with none, tried, leave the office day cases come in in as it was', () => {
  const flow = office();
  const tried = ways(flow).filter(w => w.key.startsWith('hours:'));
  assert.deepEqual(
    tried.map(w => [w.key, w.side.value, w.side.flow.people[0]?.hours?.from, w.side.flow.people[0]?.hours?.to]),
    [
      ['hours: lower', 6, 10, 16],
      ['hours: higher', 10, 8, 18],
    ],
    'the clerk works other hours in each',
  );
  for (const { key, side } of tried) {
    const hours = comingIn(side.flow, 0).map(hourOfDay);
    assert.ok(hours.length > 0 && hours.every(h => h >= 9 && h < 17), `${key}: from 09:00 to 17:00`);
  }
  // the figures are those the office day gave before cases followed anyone's hours: what the panel found of the hours, alone and
  // together with the guesses beside them
  const guessed = must(guessAll(must(doneAll(flow))));
  assert.deepEqual(
    guessed.effects.find(e => e.key === 'hours:')?.tried.map(w => [w.dir, w.value, w.tried.saved, w.tried.was]),
    [
      ['lower', 6, -336.115515, 3.452771],
      ['higher', 10, 3.676488, 5.785189],
    ],
  );
  assert.deepEqual(
    guessed.together.map(j => [j.side, j.ways.map(w => `${w.guess.kind} ${w.dir}`), j.tried.saved, j.tried.was]),
    [
      ['slower', ['spread higher', 'hours lower', 'arrive higher'], -1490.102832, 3.951781],
      ['quicker', ['spread lower', 'hours higher'], 4.141874, 5.785189],
    ],
  );
});

await c.check('guesses tried one after another, as the panel tries them together, keep the hours too', () => {
  const flow = routed();
  const guesses = guessesOf(flow);
  const share = must(guesses.find(t => t.key === 'choice:submit:to Ann'));
  const spread = must(guesses.find(t => t.key === 'spread:b'));
  const first = must(withGuess(flow, share.guess, 'lower')).flow;
  const second = must(withGuess(first, spread.guess, 'higher')).flow;
  assert.equal(arrivesWith(second), 'bob');
  assert.deepEqual(comingIn(second, 0), comingIn(flow, 0));
});

await c.check('the guess of when cases come in is the one that changes it, and a control is followed', () => {
  const flow = routed();
  const arrive = must(ways(flow).find(w => w.key === 'arrive higher'));
  assert.equal(arrive.side.flow.arriving, undefined, 'it holds nothing');
  assert.ok(
    comingIn(arrive.side.flow, 0).some(at => hourOfDay(at) >= 22 || hourOfDay(at) < 6),
    'but comes in at night',
  );
  // a person who sets Ann's hours changes the flow itself, and the cases come in in them
  const { flow: set } = withTweaks(flow, { 'flow.people.ann.hours.from': 10, 'flow.people.ann.hours.to': 14 });
  assert.deepEqual(arrivalClock(set), { days: [0, 1, 2, 3, 4], from: 10, to: 14 });
  // and nothing a flow.json says holds them: it never has the field
  const written: Raw = {
    ...small([person('clerk', { people: ONE })], [step('do', 'clerk')]),
    arriving: arrivalClock(set),
  };
  assert.equal(readFlow(written).arriving, undefined);
});

c.done();
console.log('ARRIVE TRIED OK');

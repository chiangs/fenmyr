// A way of trying a guess stops before all of the result's runs only when the runs still to come could not make it change the
// result (guessStop.ts), with no app. Each way of each guess is made on all the runs once here, and the rule is asked after
// every one of them: wherever it would stop, all the runs say the way makes no clear difference and moves no line. That is on
// the pilots, expense and repairs flows on 100 runs, and the clearance flow, whose 37 guesses make it the slowest, on its
// first 20. So Simulate says what all the runs say of every guess that could change the result, with fewer runs, and a way on
// the edge still uses all of them. The expense flow's 15 guesses are more than the 12 that are tried on all the runs, so only
// the 12 that move the result most in the first 20 runs are.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { type SimResult, simulate } from '../src/kit/process/engine/simulate.ts';
import {
  changes,
  type Dir,
  type Effect,
  effectOf,
  type Guessed,
  jointWays,
  ranked,
  type Tried,
  triedOf,
} from '../src/kit/process/views/guessMoves.ts';
import { guessAll, planOf } from '../src/kit/process/views/guessRuns.ts';
import { couldChange, marksOf } from '../src/kit/process/views/guessStop.ts';
import { capLine, effectLine } from '../src/kit/process/views/guessWords.ts';
import { guessLine } from '../src/kit/process/views/simAssume.ts';
import { type Done, doneAll, doneOf } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();
const need = <T>(x: T | undefined): T => x ?? assert.fail('nothing worked out');
const fixture = (name: string): Flow => {
  const raw = JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'));
  raw.volume ??= { perWeek: 5, weeks: 26, cards: ['x'] };
  return readFlow(raw);
};

// each way of each guess made on all `count` runs: what all of them say, and the fewest the rule would have stopped at
type Way = { key: string; dir: Dir; value: number; all: Tried; stops: number };

function waysOf(done: Done, count: number): { ways: Way[]; effects: Effect[] } {
  const plan = need(planOf(done, 0, count));
  const ways = plan.jobs.map(job => {
    const results: SimResult[] = Array.from({ length: count }, (_, n) => simulate(job.side.flow, n));
    const all = need(doneOf(job.side.flow, results));
    const marks = results.map(r => marksOf(r, plan.base.end));
    let stops = count;
    for (let k = 1; k < count && stops === count; k++) if (!couldChange(plan.seen, marks.slice(0, k), count)) stops = k;
    return {
      key: need(plan.tryable[job.at]).key,
      dir: job.dir,
      value: job.side.value,
      all: triedOf(plan.base, all),
      stops,
    };
  });
  const effects = ranked(
    plan.tryable.map(t =>
      effectOf(
        t.key,
        t.guess,
        ways.flatMap(w => (w.key === t.key ? [{ dir: w.dir, value: w.value, tried: w.all }] : [])),
      ),
    ),
  );
  return { ways, effects };
}

// what the page says of each guess that could change the result, in order, and which guesses it tries together
const said = (flow: Flow, effects: readonly Effect[]) => ({
  marked: effects.flatMap(e => (e.matters ? [`${e.key}: ${effectLine(flow, e)}`] : [])),
  together: (['slower', 'quicker'] as const).map(side => jointWays(effects, side).map(w => `${w.key} ${w.dir}`)),
});

const flows: [string, number][] = [
  ['pilots', 100],
  ['expense', 100],
  ['repairs', 100],
  ['clearance', 20],
];
const found = new Map<string, { done: Done; ways: Way[]; effects: Effect[] }>();

await c.check('wherever the rule would stop a way, all the runs say it changes nothing', () => {
  for (const [name, count] of flows) {
    const done = need(doneAll(fixture(name)));
    const { ways, effects } = waysOf(done, count);
    found.set(name, { done, ways, effects });
    for (const w of ways)
      if (w.stops < count)
        assert.equal(changes(w.all), false, `${name}, ${w.key} ${w.dir}: stopped at ${w.stops} of ${count} runs`);
    assert.ok(
      ways.some(w => w.stops < count),
      `${name}: some way stops early`,
    );
  }
});

await c.check('a way whose runs are the base’s own stops at 40, the fewest that rule out either side winning', () => {
  // with no pair faster or slower yet, the 61 to come after 39 could all go one way and win more than 6 in 10, as could the
  // lines; after 40, 60 can't
  const { done } = need(found.get('pilots'));
  const plan = need(planOf(done));
  assert.equal(couldChange(plan.seen, plan.seen.marks.slice(0, 39), 100), true, 'after 39');
  assert.equal(couldChange(plan.seen, plan.seen.marks.slice(0, 40), 100), false, 'after 40');
});

const tried = new Map<string, Guessed>();
const guessedOf = (name: string): Guessed => {
  const { done } = need(found.get(name));
  const got = tried.get(name) ?? need(guessAll(done));
  tried.set(name, got);
  return got;
};

await c.check(
  'so Simulate says what all the runs say of each guess that could change the result, with fewer runs',
  () => {
    for (const name of ['pilots', 'expense', 'repairs']) {
      const { done, ways, effects } = need(found.get(name));
      const g = guessedOf(name);
      assert.deepEqual(said(done.flow, g.effects), said(done.flow, effects), name);
      const made = g.effects.flatMap(e => e.tried.map(w => w.tried.runs)).reduce((a, b) => a + b, 0);
      assert.ok(made < ways.length * 100, `${name}: ${made} runs of ${ways.length * 100}`);
    }
  },
);

await c.check('a way on the edge of changing the result still uses all the runs', () => {
  // on the repairs flow with everyone at work round the clock, a visit to triage that varies more is slower in 66 pairs of
  // 100, more than 6 in 10, but the middle pair only about 2 hours slower, short of a clear difference, so until the last run
  // the runs to come could still tip it either way
  const raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8'));
  for (const p of raw.people) p.hours = { from: 0, to: 24, cards: ['h'] };
  const { ways } = waysOf(need(doneAll(readFlow(raw))), 100);
  const edge = need(ways.find(w => w.key === 'spread:triage' && w.dir === 'higher'));
  assert.deepEqual([changes(edge.all), edge.all.sure, edge.stops], [false, 'same', 100]);
});

await c.check(
  'a flow with more guesses than 12 tries only the 12 that move the result most in 20 runs on all of them',
  () => {
    const g = guessedOf('expense');
    assert.deepEqual(g.cap, { kept: 12, firstRuns: 20, allRuns: 100 });
    assert.equal(g.effects.filter(e => e.firstOnly).length, 3);
    assert.ok(
      g.effects.every(e => !e.firstOnly || (!e.matters && e.tried.every(w => w.tried.runs === 20))),
      'those left are made on the first 20 runs and never marked',
    );
    assert.equal(
      capLine(g),
      'Only the 12 guesses that moved the result most in the first 20 runs were tried on all 100.',
    );
    assert.equal(guessedOf('pilots').cap, undefined, 'the pilots flow, with 10 guesses, tries all of them');
  },
);

await c.check('the count of guesses names one that could change the result, once trying them says which', () => {
  const { done } = need(found.get('pilots'));
  assert.equal(
    guessLine(done.flow),
    'This rests on 10 guesses of 24 numbers, such as how much Triage the idea varies (1.1 to 3.7 hours). A different number could change it.',
  );
  assert.equal(
    guessLine(done.flow, guessedOf('pilots')),
    'This rests on 10 guesses of 24 numbers, such as how often Triage the idea leads to Decline (20%). A different number could change it.',
  );
});

c.done();
console.log('GUESS STOP OK');

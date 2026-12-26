// How Simulate tries its guesses, with no app. Each way of trying a guess is run on the very run numbers the result was made
// from, so run n of each differs only by the guess, and judged pair by pair as a tried change is (simPaired.ts): a typical
// case clearly faster or slower takes more than 6 in 10 pairs and CLEAR_SAVING in the middle pair, and a line starts or stops
// growing only when its people's load moves that way as clearly. On all 100 runs what it marks is the same for another 100
// runs of the same flow, where on the 20 it used to have it is not, and a line on the edge of growing is not said to stop for
// a nudge. That it never contradicts the headline is tests/guessHeadline.ts.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { simulate } from '../src/kit/process/engine/simulate.ts';
import { type Guessed, triedOf } from '../src/kit/process/views/guessMoves.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { queueOf } from '../src/kit/process/views/headQueue.ts';
import { type Done, doneAll, doneOf, RUNS } from '../src/kit/process/views/simDone.ts';
import { defaultEnd } from '../src/kit/process/views/simFigures.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { fixedTimes, part, pilotsRaw } from './support/simPilots.ts';

const c = checks();
const need = <T>(x: T | undefined): T => x ?? assert.fail('nothing worked out');
// the result of 100 runs numbered from `first`, as the page makes them from 0, or of `runs`
const block = (flow: Flow, first: number, runs = RUNS): Done =>
  need(
    doneOf(
      flow,
      Array.from({ length: runs }, (_, i) => simulate(flow, first + i)),
    ),
  );
// what a page would mark: each guess that could change the result, with the way that moves a queue and how, and the
// together tries that could
const marked = (g: Guessed): string[] => [
  ...g.effects.flatMap(e =>
    e.matters
      ? [
          [
            e.key,
            ...e.tried.flatMap(w =>
              w.tried.queueMoved ? [`${w.dir} stops ${w.tried.stopped} starts ${w.tried.started}`] : [],
            ),
          ].join(', '),
        ]
      : [],
  ),
  ...g.together.flatMap(j => (j.matters ? [`together, ${j.side}`] : [])),
];

// the pilots flow with each step taking one time, so its guesses are its two shares and a step's time
const pilots = readFlow(fixedTimes(pilotsRaw()));
const [first, second] = [block(pilots, 0), block(pilots, 100)];

await c.check('on the pilots flow, another 100 runs mark the same guesses, the same way', () => {
  const once = marked(need(guessAll(first, 0)));
  assert.deepEqual(once, [
    'choice:triage:Decline, higher stops legal,board starts ',
    'choice:assessment:Decline, higher stops legal starts ',
    'together, slower',
    'together, quicker',
  ]);
  assert.deepEqual(marked(need(guessAll(second, 100))), once, 'runs 100 to 199');
  // 20 runs from run 10 of each, as guesses were tried before
  const few = (d: Done, at: number): Guessed =>
    need(guessAll(need(doneOf(d.flow, d.results.slice(10, 30))), at + 10, 20));
  assert.notDeepEqual(
    marked(few(first, 0)),
    marked(few(second, 100)),
    'where on 20 runs each, as guesses were tried before, the two differ',
  );
});

await c.check('a nudge too small to judge stops no line, though the line is on the edge of growing', () => {
  const now = need(doneAll(readFlow(pilotsRaw())));
  const raw = pilotsRaw();
  part(raw, 'volume').perWeek = 5.8;
  const trial = need(doneAll(readFlow(raw)));
  assert.deepEqual(
    queueOf(trial.flow, trial.over),
    { kind: 'grows', people: ['board'] },
    'on its own runs, Legal’s line grows in fewer than 9 of 10 with a thirtieth fewer ideas',
  );
  const base = { end: defaultEnd(now), headline: queueOf(now.flow, now.over), runs: now };
  assert.deepEqual(base.headline, { kind: 'grows', people: ['legal', 'board'] });
  const t = triedOf(base, trial);
  assert.deepEqual(
    [t.started, t.stopped, t.queueMoved],
    [[], [], false],
    'but what reaches Legal falls by less than a twentieth, so the line is not said to stop',
  );
  part(raw, 'volume').perWeek = 5.6;
  assert.deepEqual(triedOf(base, need(doneAll(readFlow(raw)))).stopped, ['legal'], 'and with a fifteenth fewer it is');
});

await c.check(
  'runs whose own queue differs from the headline’s start and stop no line the headline doesn’t say',
  () => {
    // the 20 runs from run 10 on their own say only the board's line grows, where all 100 say Legal's does too
    const few = need(doneOf(pilots, first.results.slice(10, 30)));
    assert.deepEqual(queueOf(pilots, few.over), { kind: 'grows', people: ['board'] });
    const headline = queueOf(pilots, first.over);
    assert.deepEqual(headline, { kind: 'grows', people: ['legal', 'board'] });
    // fewer declined at triage, so more ideas reach Legal, whose line grows in these runs as in the headline
    const lower = need(guessesOf(pilots).find(t => t.key === 'choice:triage:Decline')?.lower);
    const trial = block(lower.flow, 10, 20);
    const t = triedOf({ end: defaultEnd(first), headline, runs: few }, trial);
    assert.deepEqual([t.started, t.stopped, t.queueMoved], [[], [], false], 'Legal’s line is not said to stop');
  },
);

c.done();
console.log('GUESS PAIRED OK');

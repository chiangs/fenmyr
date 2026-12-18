// What Simulate says of its guesses never contradicts its headline, with no app. Every way of trying a guess, alone or the
// biggest together, starts from the queue the headline is about: a line it stops is one the headline says grows, one it
// starts is not, and when it moves no line the queue is the headline's. So no line beside the headline says a line would stop
// that the headline doesn't have, as one could when the guesses were judged on runs of their own: on four flows, the pilots
// flow on runs whose own queue differs from the headline's.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { personName } from '../src/kit/process/engine/words.ts';
import type { Guessed, Tried } from '../src/kit/process/views/guessMoves.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine, jointLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import { queueOf } from '../src/kit/process/views/headQueue.ts';
import { type Done, doneAll, doneOf } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();
// how many of the runs each way is tried on: what it says agrees with the headline on any number, as it is on the page's 100,
// and fewer keep the test quick
const FEW = 40;
const need = <T>(x: T | undefined): T => x ?? assert.fail('nothing worked out');
const fixture = (name: string): Flow => {
  const raw = JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'));
  raw.volume ??= { perWeek: 5, weeks: 26, cards: ['x'] };
  return readFlow(raw);
};

// every way tried, and every line said, against the headline the page shows for `done`
function agrees(name: string, done: Done, g: Guessed) {
  const headline = queueOf(done.flow, done.over);
  assert.deepEqual(g.headline, headline, `${name}: the guesses start from the headline`);
  const grew = headline.kind === 'grows' ? headline.people : [];
  const all: [string, Tried][] = [
    ...g.effects.flatMap(e => e.tried.map((w): [string, Tried] => [`${e.key} ${w.dir}`, w.tried])),
    ...g.together.map((j): [string, Tried] => [`together, ${j.side}`, j.tried]),
  ];
  for (const [what, t] of all) {
    const at = `${name}, ${what}`;
    assert.ok(
      t.stopped.every(p => grew.includes(p)),
      `${at}: stops only a line the headline says grows`,
    );
    assert.ok(
      t.started.every(p => !grew.includes(p)),
      `${at}: starts only one it doesn't`,
    );
    if (!t.queueMoved) assert.deepEqual(t.queue, headline, `${at}: leaves the headline's queue as it is`);
  }
  const lines = [
    matterLine(done.flow, g),
    ...g.effects.map(e => effectLine(done.flow, e)),
    ...g.together.map(j => jointLine(done.flow, j)),
  ];
  const growing = grew.map(p => personName(done.flow, p));
  for (const line of lines.flatMap(l => (l ? [l] : []))) {
    const gone = /no longer pile up in front of (.+?)\./.exec(line)?.[1] ?? '';
    for (const p of done.flow.people) {
      const who = personName(done.flow, p.id);
      assert.ok(
        !gone.includes(who) || growing.includes(who),
        `${name}: “${line}” stops a line the headline doesn't have`,
      );
    }
  }
}

await c.check('on the pilots, expense and repairs flows, every way tried agrees with the headline', () => {
  for (const name of ['expense', 'repairs']) {
    const done = need(doneAll(fixture(name)));
    agrees(name, done, need(guessAll(done, 0, FEW)));
  }
  // the pilots flow's first 25 runs on their own say only the board's line grows, where all 100 say Legal's does too
  const pilots = need(doneAll(fixture('pilots')));
  assert.deepEqual(queueOf(pilots.flow, need(doneOf(pilots.flow, pilots.results.slice(0, 25))).over).people, ['board']);
  agrees('pilots', pilots, need(guessAll(pilots, 0, 25)));
});

await c.check('and on the clearance flow, which has 37 guesses and is tried on its first 10 runs here', () => {
  const done = need(doneAll(fixture('clearance')));
  agrees('clearance', done, need(guessAll(done, 0, 10)));
});

c.done();
console.log('GUESS HEADLINE OK');

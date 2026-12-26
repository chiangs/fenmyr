// The demo's booking flow runs as its board says, with no app: in the ripe weeks the cabin dinner's line grows while the walk's
// doesn't, the waits Simulate names are the guide's evenings and the cabin, a third take the dinner and a quarter go to the
// Office, and a second sitting stops the line growing with nobody over 80% busy. The board's numbers follow this test.
// The case the board of explaining follows is one of the flow's, and goes where that board says.
import assert from 'node:assert';
import fs from 'node:fs';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { guessLine } from '../src/kit/process/views/guessLine.ts';
import type { Done } from '../src/kit/process/views/simDone.ts';
import { splitOf } from '../src/kit/process/views/simSplit.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { demoBoards } from './support/demoBoards.ts';
import { readFlow } from './support/readFlow.ts';
import { bookingDone, secondSitting, shareThrough, waitsByWeek } from './support/simBooking.ts';

const c = checks();
const now = bookingDone();
const two = bookingDone(secondSitting);

const person = (done: Done, id: string) => {
  const p = done.over.people.find(x => x.person === id);
  if (!p) assert.fail(`${id} has no line`);
  return p;
};
const hours = (list: number[]) => list.map(h => Math.round(h)).join(', ');

await c.check(
  'the cabin dinner’s wait is the longest and grows across the three weeks, while the walk’s does not',
  () => {
    const cook = person(now, 'cook');
    const longest = now.over.people.toSorted((a, b) => (b.wait?.middle ?? 0) - (a.wait?.middle ?? 0))[0];
    assert.equal(longest?.person, 'cook', `the longest wait is for ${longest?.person}`);
    assert.ok(cook.growing, 'Simulate says the cook’s line keeps growing');
    assert.match(sayOf(now).headline, /^Requests pile up in front of Cabin cook$/);
    const [w1 = 0, w2 = 0, w3 = 0] = waitsByWeek(now, 'cook');
    assert.ok(w1 < w2 && w3 >= w2 * 1.15, `the cook’s wait by week, in hours: ${hours([w1, w2, w3])}`);
    const guide = person(now, 'guide');
    assert.ok(!guide.growing, 'the guide’s line doesn’t grow');
    const walk = waitsByWeek(now, 'guide');
    assert.ok(Math.max(...walk) <= Math.min(...walk) * 1.2, `the guide’s wait by week, in hours: ${hours(walk)}`);
  },
);

await c.check('the waits Simulate names are the guide’s evenings and the cabin, not when requests come in', () => {
  const rows = splitOf(now, null)?.rows ?? [];
  const waits = rows.toSorted((a, b) => b.line + b.day - (a.line + a.day));
  assert.deepEqual(
    waits.slice(0, 2).map(r => r.step),
    ['dinner', 'accept'],
    `the waits for someone: ${waits.map(r => `${r.name} ${Math.round(r.line + r.day)} h`).join(', ')}`,
  );
  const [dinner, accept] = waits;
  assert.ok(dinner && dinner.line > dinner.day, 'the dinner waits in the cook’s line');
  assert.ok(accept && accept.day > accept.line, 'the walk waits for the guide’s evening, not for the guide');
  const arrive = assumptions(now.flow).find(a => a.kind === 'arrive');
  assert.equal(arrive?.guess, false, 'when requests come in is said, not guessed');
  const line = guessLine(now.flow) ?? '';
  assert.doesNotMatch(line, /come in/, line);
});

await c.check('about a third of the requests confirmed take the cabin dinner', () => {
  const share = shareThrough(now, 'dinner', 'confirm');
  assert.ok(share >= 0.27 && share <= 0.4, `${share.toFixed(3)} take it`);
});

await c.check('about a quarter of the requests go to the Office for a second guide', () => {
  const share = shareThrough(now, 'second');
  assert.ok(share >= 0.2 && share <= 0.3, `${share.toFixed(3)} go`);
});

await c.check('with a second sitting the cabin’s wait stops growing and nobody is over 80% busy', () => {
  const cook = person(two, 'cook');
  assert.ok(!cook.growing, 'Simulate says the cook’s line doesn’t keep growing');
  assert.doesNotMatch(sayOf(two).headline, /pile up/, sayOf(two).headline);
  const [, w2 = 0, w3 = 0] = waitsByWeek(two, 'cook');
  assert.ok(w3 <= w2 * 1.05, `the cook’s wait in weeks 2 and 3, in hours: ${hours([w2, w3])}`);
  for (const p of two.over.people)
    assert.ok((p.busy?.middle ?? 0) <= 0.8, `${p.person} is ${Math.round((p.busy?.middle ?? 0) * 100)}% busy`);
});

await c.check(
  'the case How process prototypes work follows is one of the flow’s, and goes where the board says',
  () => {
    const flow = readFlow(JSON.parse(fs.readFileSync('tests/fixtures/flow/booking.flow.json', 'utf8')));
    const explainer = demoBoards().find(b => b.id === 'how-process');
    assert.ok(explainer, 'the demo has the board of explaining a process prototype');
    const said = explainer.words.split('\n').find(line => line.includes('A group of 11'));
    assert.ok(said, 'the board follows a group of 11');
    const kase = flow.cases.find(k => k.name === 'A group of 11');
    assert.ok(kase, 'the flow has a case called A group of 11, as the board calls it');
    const { path } = runCase(flow, kase);
    assert.ok(
      path.includes('second') && path.includes('pay'),
      `it goes through a second guide and the deposit: ${path}`,
    );
    assert.ok(!path.includes('dinner'), 'it never reaches the cabin dinner');
    const sentence = said.split(/(?<=\.) /).find(s => s.includes('A group of 11')) ?? '';
    assert.doesNotMatch(sentence, /full day|cabin/i, `so the sentence names neither: ${sentence}`);
  },
);

c.done();

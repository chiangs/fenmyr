// What Simulate says first, with no app: the headline for each case (one person's line keeps growing, two in the order a case
// meets them, none but a person waited on for a tenth of the time, and nothing piles up), the line under it with the numbers,
// the count of cases and runs, the line about guesses, and what it says when there is no volume, a volume that makes no case
// and nobody has a limit. On the pilots flow, run 100 times, and a few changes of it.
import assert from 'node:assert';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import { guessLine } from '../src/kit/process/views/simAssume.ts';
import { emptyOf, sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { looseLimits, noLimits, part, personOf, pilots, pilotsDone, pilotsRaw } from './support/simPilots.ts';

const c = checks();
const COUNT = '156 made-up ideas over 26 weeks, run 100 times with different luck.';
const AGAIN = 'The longer ideas keep coming, the longer they wait, so these times are for 26 weeks of them.';

await c.check('two lines that keep growing are named in the order a case meets them, with how many reach each', () => {
  const say = sayOf(pilotsDone());
  assert.equal(say.headline, 'Ideas pile up in front of Legal, then Governance board');
  assert.equal(
    say.line,
    `About 3.7 ideas a week reach Legal, and it handles 3. About 2.9 ideas a week reach Governance board, and it handles 2.5. ${AGAIN}`,
  );
  assert.equal(say.count, COUNT);
});

await c.check('one line that keeps growing is the headline alone', () => {
  const say = sayOf(
    pilotsDone(raw => {
      const meets = personOf(raw, 'board').meets;
      assert.ok(typeof meets === 'object' && meets !== null);
      Object.assign(meets, { upTo: 20 });
    }),
  );
  assert.equal(say.headline, 'Ideas pile up in front of Legal');
  assert.equal(say.line, `About 3.4 ideas a week reach Legal, and it handles 3. ${AGAIN}`);
});

await c.check('with no line growing, the person waited for a tenth of the time or more is named with how long', () => {
  const say = sayOf(
    pilotsDone(raw => {
      Object.assign(part(personOf(raw, 'board'), 'meets'), { upTo: 20 });
      Object.assign(part(personOf(raw, 'legal'), 'handles'), { cases: 6 });
    }),
  );
  assert.equal(say.headline, 'Ideas wait longest for Governance board');
  assert.equal(
    say.line,
    'An idea that reaches Governance board waits 2.1 weeks on average before it starts, a tenth or more of what a typical idea takes.',
  );
});

await c.check('with limits that hold nothing up for a tenth of the time, nothing piles up', () => {
  const say = sayOf(pilotsDone(looseLimits));
  assert.equal(say.headline, 'Nothing piles up');
  assert.equal(say.line, 'No line keeps growing, and no one holds up a typical idea for a tenth of its time.');
});

await c.check('with nobody having a limit it says so and what to write on the board', () => {
  const say = sayOf(pilotsDone(noLimits));
  assert.equal(say.headline, 'Nothing piles up');
  assert.equal(
    say.line,
    'Nobody has a limit, so nothing waits. Say what each person can handle, such as Idea owner handles 3 a week.',
  );
});

await c.check('a case is told in the flow’s own words, and one case is not many', () => {
  const one = sayOf(pilotsDone(raw => Object.assign(part(raw, 'volume'), { perWeek: 0.04, weeks: 26 })));
  assert.equal(one.count, '1 made-up idea over 26 weeks, run 100 times with different luck.');
  const said = sayOf(pilotsDone(raw => Object.assign(part(raw, 'volume'), { one: 'claim', many: 'claims' })));
  assert.match(said.headline, /^Claims pile up in front of Legal/);
  assert.match(said.count, /^156 made-up claims over 26 weeks/);
});

await c.check('a flow with no volume says what is missing and what to write', () => {
  const raw = pilotsRaw();
  delete raw.volume;
  assert.deepEqual(emptyOf(readFlow(raw)), {
    headline: 'Simulate needs to know how many come in',
    line: 'Write it on a card, such as 6 cases a week, and build again.',
  });
  assert.equal(emptyOf(pilots()), undefined, 'a flow with a volume has none');
});

await c.check('a volume that makes no case says so, with the numbers it was given', () => {
  const raw = pilotsRaw();
  Object.assign(part(raw, 'volume'), { perWeek: 0.001, weeks: 1 });
  assert.deepEqual(emptyOf(readFlow(raw)), {
    headline: 'No ideas would come in',
    line: '0.001 ideas a week for 1 week makes none. Write a bigger number on a card, such as 6 ideas a week, and build again.',
  });
});

await c.check('the line about guesses counts them and names the first a case meets, and says nothing with none', () => {
  assert.equal(
    guessLine(pilots()),
    'This rests on 2 guesses, such as how often Triage the idea leads to Decline (20%). A different number could change it.',
  );
  const raw = pilotsRaw();
  const moves = raw.moves;
  assert.ok(Array.isArray(moves));
  for (const m of moves)
    if (m.id === 'triage-decline' || m.id === 'assess-decline') m.share = { of: m.share.of, cards: ['said'] };
  assert.equal(guessLine(readFlow(raw)), undefined);
  assert.equal(
    assumptions(readFlow(raw)).some(a => a.guess),
    false,
  );
});

await c.check('one guess says so as one and not as a number of them', () => {
  const raw = pilotsRaw();
  const moves = raw.moves;
  assert.ok(Array.isArray(moves));
  for (const m of moves) if (m.id === 'triage-decline') m.share = { of: m.share.of, cards: ['said'] };
  assert.equal(
    guessLine(readFlow(raw)),
    'This rests on a guess: how often Assess the pilot leads to Decline (15%). A different number could change it.',
  );
});

c.done();

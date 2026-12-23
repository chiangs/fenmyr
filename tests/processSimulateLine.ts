// The line beside a process preview's Simulate headline, as the page draws it before the guess panel has said which guess moves
// the result: on contracts where the owner prepares for 3 days, longer than Legal's review, but cases wait for Legal, it names
// a number on Legal's review, the step of the role they wait for, which How busy people are names, and not the longer step.
import assert from 'node:assert';
import { guessLine, waitingOn } from '../src/kit/process/views/guessLine.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw, work } from './support/simContracts.ts';
import { need, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { frame, tab, click, until } = w;
const c = checks();

// Legal's one person has 24 hours of work in each contract's review, so contracts pile up in front of them, and the owner
// prepares each for 72 hours after it
const prepare = { id: 'prepare', name: 'Prepare', by: 'owner', takes: 72 };
const raw = contractsRaw(1, work(24), [prepare]);
const flow = readFlow(raw);
const done = need(doneAll(flow));

try {
  await w.start();
  await w.open(raw, 'Contracts');
  await w.widthTo(WIDE);
  // what the line says each time it changes, from when it is first drawn, which is before the guesses are tried
  await frame.locator('body').evaluate((body: HTMLElement) => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const line = [...body.querySelectorAll('p')].find(p => p.textContent?.startsWith('This rests on'));
      const text = line?.textContent?.replace(/\s+/g, ' ').trim();
      if (text && seen.at(-1) !== text) seen.push(text);
    }).observe(body, { childList: true, subtree: true, characterData: true });
  });
  await click(tab('Simulate'));
  await until(
    async () => (await frame.locator('body').evaluate(() => Reflect.get(window, 'seen').length)) > 0,
    'the line is drawn',
  );

  await c.check(
    'the line before the guesses are tried names a number on the step of the role cases wait for',
    async () => {
      assert.equal(waitingOn(done), 'legal', 'cases wait for Legal');
      const line = guessLine(flow, undefined, 'legal');
      assert.notEqual(line, guessLine(flow), 'and not the step that takes longest');
      const first = await frame.locator('body').evaluate(() => Reflect.get(window, 'seen')[0]);
      assert.equal(first, `${line} See what it assumes`);
      assert.match(first, /, such as how much Legal review varies \(/);
    },
  );

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();

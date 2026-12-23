// Every chapter of /learn on a process prototype, walked from the list at the three window sizes the tour is tested at: each
// step rings a seen element, clear of the card, and Chapters goes back to the list. It is walked before a build, when the
// preview says there is nothing to run, and with a process in it, when the list drops "Best after a build" and the preview
// has the tabs and Try a change the cards name.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Page } from 'playwright';
import { PROCESS_CHAPTERS } from '../src/web/proto/learnProcess.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { LIST, learn, walkChapter } from './support/learn.ts';
import { buildFlow, freshRepo, openPrototype, waitForBlank } from './support/prototype.ts';
import { still } from './support/settled.ts';
import { size, using } from './support/tour.ts';

const c = checks();
const SIZES = [
  [1440, 900],
  [1280, 800],
  [1100, 720],
] as const;
const NOTE = 'Best after a build';
const AFTER_A_BUILD = ['The preview’s views', 'Simulate and changes'];
const TABS = ['Walk through', 'Cases', 'Time', 'Simulate', 'Roles', 'Spec'];

// the chapters the list puts the note beside
async function noted(page: Page) {
  await learn(page, '', LIST);
  const names = await page.evaluate(
    note =>
      [...document.querySelectorAll('#coachList button')]
        .filter(b => b.querySelector('small')?.textContent === note)
        .map(b => b.firstChild?.textContent ?? ''),
    NOTE,
  );
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));
  return names;
}

await using(await launch({ claude: true, settings: { ai: true } }), async (page, app) => {
  await size(app, page, 1440, 900);
  const { repo } = freshRepo('fenmyr-learn-');
  await openPrototype(page, repo, { kind: 'process' });
  await waitForBlank(page);
  const walkAll = async (when: string) => {
    for (const [w, h] of SIZES)
      for (const chapter of PROCESS_CHAPTERS)
        await c.check(`${chapter.name} at ${w}×${h}, ${when}`, async () => {
          await size(app, page, w, h);
          await still(page);
          await walkChapter(page, chapter);
        });
    await size(app, page, 1440, 900);
  };

  await c.check('with no build, the list marks the chapters that read best after one', async () => {
    assert.deepStrictEqual(await noted(page), AFTER_A_BUILD);
  });
  await walkAll('before a build');

  const dir = await page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return b.kind === 'prototype' ? b.proto.dir : '';
  });
  await buildFlow(page, repo, dir, fs.readFileSync('tests/fixtures/flow/expense.flow.json'), 'Expense approval');
  // Refresh shows the flow, and only a build of hers says there has been one
  await page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    if (b.kind === 'prototype') b.proto.build = 'b1';
  });

  await c.check('once built, the list marks none', async () => {
    assert.deepStrictEqual(await noted(page), []);
  });
  await c.check('the preview has the six tabs and Try a change under the names the cards use', async () => {
    const frame = page.frameLocator('#pr-preview iframe');
    assert.deepStrictEqual(await frame.getByRole('tab').allInnerTexts(), TABS);
    assert.strictEqual(await frame.getByRole('button', { name: 'Try a change', exact: true }).count(), 1);
  });
  await walkAll('with a process in the preview');
});
c.done();

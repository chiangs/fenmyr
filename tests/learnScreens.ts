// Every chapter of /learn on a screens prototype, walked from the list at the three window sizes the tour is tested at: each step
// rings a seen element, clear of the card, and Chapters goes back to the list. The list says which chapters read best after a
// build until there is one, a preview with controls has them ringed, and an HTML prototype, which can have none, leaves their
// steps out.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { SCREENS_CHAPTERS } from '../src/web/proto/learnScreens.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { LIST, learn, walkChapter } from './support/learn.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';
import { box, type Look, size, using } from './support/tour.ts';

const c = checks();
const SIZES = [
  [1440, 900],
  [1280, 800],
  [1100, 720],
] as const;
const preview = SCREENS_CHAPTERS.find(ch => ch.word === 'preview');
assert.ok(preview);
const CONTROLS = ['prev-controls', 'prev-states'];

const marked = async (page: Page) => {
  await learn(page, '', LIST);
  const names = await page.evaluate(() =>
    [...document.querySelectorAll('#coachList button')]
      .filter(b => b.querySelector('small')?.textContent === 'Best after a build')
      .map(b => b.firstChild?.textContent ?? ''),
  );
  await page.keyboard.press('Escape');
  return names;
};
// what the two control steps rang, against where `sel` is on the page
const rang = async (page: Page, seen: Look[], sel: string) => {
  const want = await box(page, sel);
  const rings = seen.filter(m => CONTROLS.includes(m.id));
  assert.deepStrictEqual(
    rings.map(m => m.id),
    CONTROLS,
  );
  for (const m of rings) assert.deepStrictEqual(m.target, want, `${m.id} rings ${sel}`);
};
// walkChapter picks a row by its text, so "Best after a build" under another row would match After a build too
const built = (page: Page) =>
  page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    if (b?.kind === 'prototype') b.proto.build = 'b1';
  });
const drawn = (page: Page) => page.frameLocator('#pr-preview iframe').locator('h1').waitFor({ timeout: 30000 });

await using(await launch({ claude: true, settings: { ai: true } }), async (page, app) => {
  await size(app, page, 1440, 900);
  const { repo } = freshRepo('fenmyr-learn-');
  await openPrototype(page, repo);
  await drawn(page);

  await c.check('the list says which chapters read best after a build, until there is one', async () => {
    const late = SCREENS_CHAPTERS.filter(ch => ch.built).map(ch => ch.name);
    assert.deepStrictEqual(late, ['The preview', 'After a build']);
    assert.deepStrictEqual(await marked(page), late);
    await built(page);
    assert.deepStrictEqual(await marked(page), []);
  });

  for (const [w, h] of SIZES)
    for (const chapter of SCREENS_CHAPTERS)
      await c.check(`${chapter.name} at ${w}×${h}`, async () => {
        await size(app, page, w, h);
        await still(page);
        const seen = await walkChapter(page, chapter);
        if (chapter === preview) await rang(page, seen, '#pr-preview .pv-bar');
      });

  await c.check('The preview at 1440×900 rings the controls of a preview that has them', async () => {
    await size(app, page, 1440, 900);
    const dir = await page.evaluate(() => {
      const b = window.__fenmyr.curBoard();
      return b?.kind === 'prototype' ? b.proto.dir : '';
    });
    const radius = { kind: 'number', label: 'Corner radius', min: 0, max: 40, step: 1, unit: 'px', value: 8 };
    fs.writeFileSync(path.join(repo, dir, 'src/tweaks.json'), JSON.stringify({ radius }));
    await page.click('[data-pv="refresh"]');
    await page.locator('#pr-preview .pv-knobs input').first().waitFor();
    await still(page);
    await rang(page, await walkChapter(page, preview), '#pr-preview .pv-knobs');
  });

  await openPrototype(page, freshRepo('fenmyr-learn-html-').repo, { id: 'plain', name: 'Plain', stack: 'html' });
  await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'plain');
  await drawn(page);
  await built(page);
  for (const chapter of SCREENS_CHAPTERS)
    await c.check(`${chapter.name} on an HTML prototype`, async () => {
      // an HTML prototype's preview can have no controls, so their two steps are left out
      const steps = chapter === preview ? ['prev-size', 'prev-point', 'prev-camera', 'prev-errors'] : undefined;
      await walkChapter(page, chapter, steps);
    });
});
c.done();

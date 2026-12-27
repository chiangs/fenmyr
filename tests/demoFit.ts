// Each board of the demo opens at the view its own Fit gives. A Big title's width is the width of its words, which the
// app corrects a frame after it draws the card, so a title kept in web/demo/ at another width had its board land fitted
// to cards that were about to change, and Fit then moved it (#1330). So each title is kept at the width it is drawn at.
// A board too big to fit at the farthest Fit zooms out opens on its top left corner, where Fit centres it: that is meant
// (tests/demoLand.ts), so such a board is held to keeping its zoom and is named as too big.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const DEMO = path.resolve(import.meta.dirname, '..', 'web', 'demo');
type Kept = { name: string; titles: { text: string; w: number }[] };
const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(DEMO, file), 'utf8'));
const kept: Kept[] = readJson('manifest.json').boards.map((id: string) => {
  const b = readJson(`boards/${id}.json`);
  return {
    name: b.name,
    titles: b.cards
      .filter((x: { type: string; fixedW?: boolean }) => x.type === 'bigTitle' && !x.fixedW)
      .map((x: { text: string; w: number }) => ({ text: x.text, w: x.w })),
  };
});

const c = checks();
const l = await launch();
const { page } = l;
// the feeling board's Spotify player is a page from Spotify, and what it logs would count as this page's
await l.app.context().route(/open\.spotify\.com/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
assert.ok(await page.evaluate(() => window.__fenmyr.addDemoProject()), 'the demo is added');
await quiet(page);

const view = () => page.evaluate(() => ({ ...window.__fenmyr.view }));
// the farthest Fit zooms out: at it, the cards may not fit, and Fit centres what the board opened on the corner of
const FARTHEST = 0.2;

for (const board of kept) {
  await page
    .locator('#boards .board-row', { hasText: new RegExp(`^${board.name}$`) })
    .first()
    .click();
  await quiet(page);
  await page.evaluate(() => document.fonts.ready);
  await quiet(page);

  await c.check(`${board.name}: each Big title is kept at the width it is drawn at`, async () => {
    const drawn = await page.evaluate(() =>
      window.__fenmyr
        .curBoard()
        .cards.flatMap(x => (x.type === 'bigTitle' && !x.fixedW ? [{ text: x.text ?? '', w: x.w }] : [])),
    );
    const off = board.titles.flatMap(t => {
      const w = drawn.find(d => d.text === t.text)?.w;
      return w !== undefined && Math.abs(w - t.w) <= 1 ? [] : [`"${t.text}" is kept ${t.w} wide and drawn ${w} wide`];
    });
    assert.deepStrictEqual(off, []);
  });

  const opened = await view();
  await page.keyboard.press('0');
  await quiet(page);
  const fitted = await view();
  if (fitted.z <= FARTHEST + 0.0001) {
    await c.check(`${board.name}: too big to fit, so it opened on its corner at the zoom Fit gives`, async () => {
      assert.ok(Math.abs(opened.z - fitted.z) < 0.001, `it opened at ${opened.z} and Fit zoomed to ${fitted.z}`);
    });
    continue;
  }
  await c.check(`${board.name}: Fit leaves the view where the board opened`, async () => {
    assert.ok(
      Math.abs(opened.x - fitted.x) < 1 && Math.abs(opened.y - fitted.y) < 1 && Math.abs(opened.z - fitted.z) < 0.001,
      `it opened at ${JSON.stringify(opened)} and Fit moved it to ${JSON.stringify(fitted)}`,
    );
  });
}

await l.close();
c.done();

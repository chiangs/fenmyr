// The panel of a stacked selection bar (src/web/selbar/panel.ts) is drawn again when what it is drawn from changes while the bar
// is up: the look (a theme, light or dark, Panels), a control that grows without the bar being drawn again (the Text size
// number), typing in a note, and the order the rows are shown in when the bar goes from above its card to below it. Each is
// held to the page as it then stands: the shadow's colours are the look's, and the outline ends where the rows do.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { outlineHolds } from './support/barOutlineKit.ts';
import { barRowsPage } from './support/barRowsKit.ts';
import { board } from './support/barSelections.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const THREE = ['note', 'myranote', 'dated'];

// The colours the panel's shadows are drawn in, and those the look says it has now: its box-shadow's, each outer shadow first or
// last as the panel draws them (the first of a box-shadow is the top one, which is drawn last)
const shadows = (page: Page) =>
  page.evaluate(() => {
    const bar = document.getElementById('selbar'),
      panel = bar?.querySelector(':scope > .sb-panel');
    if (!bar || !panel) throw new Error('no panel');
    const paths = (name: string) =>
      [...panel.querySelectorAll(`:scope > .sb-${name} path`)].map(p => (p instanceof SVGElement ? p.style.fill : ''));
    const layers = getComputedStyle(panel)
      .boxShadow.split(/,(?![^(]*\))/)
      .map(s => ({ colour: /^\s*(?:[a-z-]+\([^)]*\))/.exec(s)?.[0].trim() ?? '', inset: /inset/.test(s) }));
    const of = (inset: boolean) =>
      layers
        .filter(s => s.inset === inset)
        .map(s => s.colour)
        .reverse();
    return { drawn: { out: paths('out'), in: paths('in') }, look: { out: of(false), in: of(true) } };
  });

// a scheme of Caelestia's to follow, a light one on the light theme: it changes the colours of the look, and nothing about the room
// the bar has or the markup it is drawn from
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-bar-redraw-'));
fs.mkdirSync(path.join(state, 'caelestia'), { recursive: true });
fs.copyFileSync(
  path.join(import.meta.dirname, 'fixtures/caelestia/white.json'),
  path.join(state, 'caelestia', 'scheme.json'),
);

const c = checks();
const l = await launch({
  boards: [board],
  open: 'every',
  settings: { theme: 'light' },
  env: { XDG_STATE_HOME: state },
});
const { page, resize, select, view, layoutOf, frames } = barRowsPage(l);
try {
  const pick = (group: string, v: string) =>
    page.evaluate(([g, v]) => document.querySelector<HTMLElement>(`${g} [data-v="${v}"]`)?.click(), [group, v]);

  await resize(1100, 800);
  await view(300, 300);
  await select(THREE);
  await still(page);
  assert.ok((await layoutOf('three notes')).rows.length > 1, 'three notes stack');

  const held = async (what: string) => {
    await still(page);
    const got = await shadows(page);
    assert.deepStrictEqual(got.drawn, got.look, `${what}: the panel's shadows are the look's`);
    assert.ok(got.drawn.out.length > 0, `${what}: and there is a shadow to draw`);
    return JSON.stringify(got.drawn);
  };

  await c.check('the panel is drawn again when the bar goes from light to dark and back', async () => {
    const light = await held('light');
    await pick('[data-seg="theme"]', 'dark');
    const dark = await held('dark');
    assert.notStrictEqual(dark, light, 'the dark look has other shadows');
    await pick('[data-seg="theme"]', 'light');
    assert.strictEqual(await held('light again'), light, 'and the light look comes back as it was');
  });
  await c.check('the panel is drawn again when the theme changes', async () => {
    const before = await held('Default light');
    await pick('#themeLight', 'clear');
    assert.notStrictEqual(await held('Clear'), before, 'Clear has other shadows');
    await pick('#themeLight', 'default');
    assert.strictEqual(await held('Default again'), before, 'and Default comes back as it was');
  });
  await c.check('the panel is drawn again when the panels become Glass, and back', async () => {
    await pick('[data-seg="theme"]', 'dark');
    await pick('#themeDark', 'lantern');
    const lantern = await held('Lantern');
    await pick('[data-seg="panels"]', 'glass');
    await held('Lantern with Glass panels');
    await pick('[data-seg="panels"]', 'own');
    assert.strictEqual(await held('Lantern again'), lantern, 'Lantern comes back as it was');
    await pick('#themeDark', 'default');
    await pick('[data-seg="theme"]', 'light');
    await held('Default light again');
  });
  // Following Caelestia changes the look's colours and nothing the bar's rows are laid out by, so only the look says to draw again
  await c.check('the panel is drawn again when Caelestia is followed, and when it is not', async () => {
    const own = await held('its own colours');
    const follow = (on: boolean) =>
      page.evaluate(on => {
        const t = document.querySelector('[data-set="caelestia"]');
        if (!(t instanceof HTMLInputElement)) throw new Error('no Follow Caelestia switch');
        t.checked = on;
        t.onchange?.(new Event('change'));
      }, on);
    await follow(true);
    await page.waitForFunction(() => document.body.classList.contains('following-caelestia'));
    assert.notStrictEqual(await held('Caelestia'), own, 'the scheme has other shadows');
    await follow(false);
    await page.waitForFunction(() => !document.body.classList.contains('following-caelestia'));
    assert.strictEqual(await held('its own colours again'), own, 'and its own colours come back as they were');
  });
  await c.check('the outline still ends at each row in every look it was drawn in', async () => {
    await outlineHolds(page, 'after the looks');
  });

  // A control that grows without the bar being drawn again: the Text size says a longer number while its dropdown is open
  await c.check('the panel is drawn again when a Text size grows past its row', async () => {
    await resize(1100, 800);
    await view(0, 0);
    await select(['note']);
    await still(page);
    const before = await outlineHolds(page, 'the note');
    await page.click('#selbar [data-pop="size"]');
    await page.fill('#selbar [data-fsnum]', '400');
    await frames(4);
    await still(page);
    const after = await outlineHolds(page, 'the note with a size of 400');
    const ends = (b: typeof before.bar) => b.rows.map(r => Math.round(r.last - b.left));
    assert.notDeepStrictEqual(ends(after.bar), ends(before.bar), 'a row grew, so the outline moved');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#selbar .sb-popw.open'));
    await page.click('#selbar [data-pop="size"]');
    await page.fill('#selbar [data-fsnum]', '18');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#selbar .sb-popw.open'));
  });

  await c.check('the panel is drawn again when typing in a note starts and ends', async () => {
    await resize(1100, 800);
    await view(0, 0);
    await select(['note']);
    await still(page);
    const rows = (await layoutOf('the note')).rows.length;
    await outlineHolds(page, 'the note');
    await page.evaluate(() => window.__fenmyr.startEdit('note'));
    await page.waitForFunction(() => document.querySelector('#selbar.typing [data-fmt="bullets"]')?.checkVisibility());
    await quiet(page, { motion: false });
    await still(page);
    const typing = await outlineHolds(page, 'the note typed in');
    assert.ok(typing.rows >= 1 && rows >= 1, 'the bar has rows while it is typed in');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('selbar')?.classList.contains('typing'));
    await quiet(page, { motion: false });
    await still(page);
    await outlineHolds(page, 'the note again');
  });

  // the bar goes from above its card to below it as the card moves, and its rows are then shown the other way up: the rows keep
  // their sizes, so only the order they are in says that the panel is to be drawn again
  await c.check('the panel is drawn again when the rows are shown the other way up', async () => {
    await resize(1100, 800);
    await view(300, 450);
    await select(['note']);
    await still(page);
    const above = await layoutOf('a note above its card');
    assert.ok(above.rows.length > 1 && above.side === 'above', `the bar is two rows above the note: ${above.side}`);
    const first = await outlineHolds(page, 'above');
    await view(300, 100);
    await still(page);
    const below = await layoutOf('a note below its card');
    assert.strictEqual(below.side, 'below', 'the bar is below the note');
    const second = await outlineHolds(page, 'below');
    assert.ok(first.stepped || second.stepped, 'and the rows differ in width, or this checks nothing of their order');
  });
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
  fs.rmSync(state, { recursive: true, force: true });
}
c.done();
console.log('BAR PANEL REDRAW OK');

// Follow Caelestia and the raised look (#1041). A raised theme (every one but Clear and Lantern) draws its rows, wells, fields
// and buttons itself and takes the scheme's colours through its tokens, so under a scheme the board list, Layers, Unsorted and
// Settings are the same raised pieces as without one: the same radii, shadows and fills, taken from the same tokens. The rules that
// once tinted them for Caelestia are for Clear, Lantern and Glass panels, which have no raised pieces and keep that skin.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { everyOfflineCard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

// the ring the scheme's rule draws round the open board's row: a line 1.5 px wide, as the colour-less shadow reads
const RING = /0px 0px 0px 1\.5px/;

type Piece = { radius: string; shadow: string; gradient: boolean; fill: string; onPanel: boolean };

// The tokens a raised piece is filled with, so the fill is named and not compared as a colour that differs with the scheme. A fill that
// is no token, a wash or a mix, is told by its opacity
const FILLS = ['--raised-fill', '--blush', '--surface', '--surface-2', '--panel', '--ink'];
// The board has a second board for the list to hover, and the pieces the scenes below read
const second = { id: 'two', name: 'Second board', v: 1, cards: [], links: [], tray: [], view: { x: 0, y: 0, z: 1 } };

const read = (page: Page, selector: string): Promise<Piece> =>
  page.evaluate(
    ([sel, fills]) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`no ${sel}`);
      const css = getComputedStyle(el),
        body = getComputedStyle(document.body),
        bg = window.__paint(css.backgroundColor),
        same = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - (b[i] ?? 0)) <= 1),
        // a look doesn't define every token here, and one it leaves out is no fill's colour
        filledBy = (name: string) => {
          const value = body.getPropertyValue(name).trim();
          return value !== '' && same(bg, window.__paint(value));
        };
      return {
        radius: css.borderRadius,
        // the colours are the scheme's and differ; where the light falls and how far it spreads is the look's
        shadow: css.boxShadow.replace(/(?:rgba?|oklab|oklch|color)\([^)]*\)/g, 'C'),
        gradient: css.backgroundImage !== 'none',
        // a scheme's panel colour is also the surface's, so a fill named by its first token alone would not say which it is
        onPanel: filledBy('--panel'),
        fill: bg[3] === 0 ? 'none' : (fills.find(filledBy) ?? `a colour at ${bg[3]}`),
      };
    },
    [selector, FILLS] as const,
  );

// each piece the old rules reached, in the state they reached it, read in turn
async function pieces(page: Page) {
  const got: Record<string, Piece> = {};
  const take = async (name: string, selector: string, ready?: () => Promise<void>) => {
    await ready?.();
    await still(page);
    got[name] = await read(page, selector);
  };
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await take('All projects', '.home-row');
  await take('open board', '#boards .board-row.on');
  await take('Unsorted item', '.tray-item');
  await take('board hovered', '#boards .board-row:not(.on)', () => page.hover('#boards .board-row:not(.on)'));
  await page.mouse.move(700, 450);
  await take('selected layer', '.ly.on', () => page.evaluate(() => window.__fenmyr.selectOnly(['note'])));
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await take('template search', '.tplpick .tp-search', async () => {
    await page.click('#tools [data-add="tpl"]');
    // the picker gives its search the cursor 30 ms after it opens, which rings it: that is its own state, not the scheme's
    await page.waitForFunction(() => document.activeElement?.id === 'tpSearch');
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  });
  await page.keyboard.press('Escape');
  await page.click('#gearBtn');
  await take('Settings panel', '.set-panel');
  await take('Settings close', '#setClose');
  await take('Settings field', '#settings .set-input', () => page.click('#setTabs [data-tab="general"]'));
  await take('About card', '.set-start', () => page.click('#setTabs [data-tab="about"]'));
  await take('main button', '#redoTour');
  return got;
}

const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-cae-skin-'));
const open = async (scheme: string | null, settings: Record<string, unknown>) => {
  const dir = path.join(state, scheme ?? 'none');
  const env: Record<string, string> = {};
  if (scheme) {
    fs.mkdirSync(path.join(dir, 'caelestia'), { recursive: true });
    fs.copyFileSync(
      path.join(import.meta.dirname, 'fixtures/caelestia', `${scheme}.json`),
      path.join(dir, 'caelestia', 'scheme.json'),
    );
    env.XDG_STATE_HOME = dir;
  }
  const board = everyOfflineCard(),
    l = await launch({
      boards: [board, second],
      open: board.id,
      settings: { ...settings, ...(scheme ? { caelestia: true } : {}) },
      env,
    });
  await installPaint(l.page);
  await l.page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  if (scheme) await l.page.waitForFunction(() => document.body.classList.contains('following-caelestia'));
  return l;
};

const c = checks();

for (const [name, scheme, settings] of [
  ['Default light', 'light', { theme: 'light' }],
  ['Default dark', 'dark', { theme: 'dark' }],
] as const) {
  await c.check(`${name}: under a scheme the rows, wells, fields and buttons are the raised look's own`, async () => {
    const plain = await open(null, settings);
    let without: Record<string, Piece>;
    try {
      without = await pieces(plain.page);
      assert.deepStrictEqual(plain.errors, [], 'no page errors');
    } finally {
      await plain.close();
    }
    const cae = await open(scheme, settings);
    try {
      const { page } = cae;
      assert.strictEqual(
        await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--surface-kind').trim()),
        'raised',
        'the theme draws raised surfaces',
      );
      const got = await pieces(page);
      for (const [piece, want] of Object.entries(without)) {
        // whether a fill is the panel's is for the solid looks below: without a scheme a raised look has no panel colour to be
        const [mine, yours] = [got[piece], want].map(p => p && { ...p, onPanel: false });
        assert.deepStrictEqual(mine, yours, `${piece} is drawn as it is without a scheme`);
      }
      assert.ok(!RING.test(got['open board']?.shadow ?? ''), 'and the open board has no accent ring');
      assert.deepStrictEqual(cae.errors, [], 'no page errors');
    } finally {
      await cae.close();
    }
  });
}

for (const [name, scheme, settings] of [
  ['Clear', 'light', { theme: 'light', lightTheme: 'clear' }],
  ['Lantern', 'dark', { theme: 'dark', darkTheme: 'lantern' }],
] as const) {
  await c.check(
    `${name}: under a scheme it keeps the ring round the open board and the panel colour in Settings`,
    async () => {
      const plain = await open(null, settings),
        cae = await open(scheme, settings);
      try {
        const [without, got] = [await pieces(plain.page), await pieces(cae.page)];
        assert.ok(RING.test(got['open board']?.shadow ?? ''), 'the open board wears a ring');
        assert.ok(
          !without['open board']?.shadow.includes('inset 0px 0px 0px 1.5px'),
          'which it has not without a scheme',
        );
        assert.ok(got['Settings panel']?.onPanel, 'Settings takes the panel colour of the scheme');
        // Clear's own Settings is white, which the scheme's rule turns into the panel's colour
        if (name === 'Clear') assert.ok(!without['Settings panel']?.onPanel, 'which it is not without a scheme');
        assert.deepStrictEqual([plain.errors, cae.errors], [[], []], 'no page errors');
      } finally {
        await plain.close();
        await cae.close();
      }
    },
  );
}

fs.rmSync(state, { recursive: true, force: true });
c.done();
console.log('caelestiaSkin ok');

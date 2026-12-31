// A popup in a raised look opens on top of other raised surfaces, so it draws only a shade, with its fill one step lighter than the
// panel's, and throws no light over the panel or the card under it. Each of the zoom menu, a card's menu, Settings, the colour
// popover, the selection bar's popovers and Myra's chat window is opened in Default light, Polar Night and Fog dark, and its shadow must have no light
// (nothing offset up and to the left, nothing inset), a shade, and a fill lighter than the panel's. The toolbar, which rests on the
// board, keeps its light, and so does a small control inside Settings. Clear, Lantern and Glass draw their
// popups with the shadow they were written with, and only Glass in a light look has the lighter fill (tests/glassPopups.ts).
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

type Pixel = [number, number, number, number];
type Shadow = { x: number; y: number; blur: number; inset: boolean; alpha: number };

const card = (id: string, text: string, y: number) => ({
  id,
  type: 'note',
  x: 0,
  y,
  w: 220,
  h: 120,
  r: 0,
  color: 'butter',
  text,
});
const board: Board = {
  id: 'b',
  name: 'B',
  cards: [card('n1', 'A note', 0), card('n2', 'Another', 200)],
  links: [],
  tray: [],
  view: { x: 560, y: 240, z: 1 },
};

const RAISED: [name: string, settings: Record<string, unknown>][] = [
  ['Default light', { theme: 'light' }],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }],
  ['Fog dark', { theme: 'dark', darkTheme: 'fog' }],
];
const FLAT: [name: string, settings: Record<string, unknown>][] = [
  ['Clear', { theme: 'light', lightTheme: 'clear' }],
  ['Lantern', { theme: 'dark', darkTheme: 'lantern' }],
  ['Default with Glass panels', { theme: 'light', glassPanels: true }],
];

const luminance = ([r, g, b]: Pixel) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// what a popup paints: its shadows, one by one, and its fill as the pixel it paints
const read = (page: Page, selector: string) =>
  page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!(el instanceof HTMLElement)) throw new Error(`nothing matches ${sel}`);
    const style = getComputedStyle(el);
    const parts: string[] = [];
    let depth = 0,
      from = 0;
    [...style.boxShadow].forEach((ch, i) => {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        parts.push(style.boxShadow.slice(from, i).trim());
        from = i + 1;
      }
    });
    parts.push(style.boxShadow.slice(from).trim());
    const shadows = parts
      .filter(p => p !== 'none')
      .map(p => {
        const colour = /^\w+\([^)]*\)/.exec(p)?.[0] ?? '';
        const [x = 0, y = 0, blur = 0] = p
          .slice(colour.length)
          .trim()
          .split(/\s+/)
          .map(n => Number.parseFloat(n));
        return { x, y, blur, inset: p.endsWith('inset'), alpha: window.__paint(colour)[3] };
      });
    // the panel's own colour: what a raised column panel is filled with
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--raised-fill)';
    document.body.append(probe);
    const panel = window.__paint(getComputedStyle(probe).backgroundColor);
    probe.remove();
    // a surface drawn as glass (her chat window) paints its fill in a layer of its own, from --vitre-fill
    const inside = document.createElement('div');
    inside.style.backgroundColor = `var(--vitre-fill, ${style.backgroundColor})`;
    el.append(inside);
    const fill = el.classList.contains('vitre') ? window.__paint(getComputedStyle(inside).backgroundColor) : null;
    inside.remove();
    return { shadows, fill: fill ?? window.__paint(style.backgroundColor), panel };
  }, selector);

const light = (shadows: Shadow[]) => shadows.filter(s => s.inset || (s.x < 0 && s.y < 0));
const shade = (shadows: Shadow[]) => shadows.filter(s => !s.inset && s.x > 0 && s.y > 0 && s.alpha > 0);

// what puts the page back after each check, whether it passed or not, so one that fails does not leave a popup open for the next
let putBack = async () => {};
const c = checks({ after: () => putBack() });
for (const [look, settings] of RAISED) {
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, ...settings } });
  const { page } = l;
  try {
    await installPaint(page);
    // a colour read while it fades in would be somewhere between two
    await page.addStyleTag({
      content: '*, *::before, *::after { transition: none !important; animation: none !important; }',
    });
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await still(page);

    const floats = async (name: string, selector: string) => {
      await still(page);
      const { shadows, fill, panel } = await read(page, selector);
      assert.deepStrictEqual(
        light(shadows),
        [],
        `${look}: ${name} throws no light, which is a shadow up and to the left or inside`,
      );
      assert.ok(shade(shadows).length > 0, `${look}: ${name} draws a shade, down and to the right`);
      assert.ok(
        luminance(fill) > luminance(panel),
        `${look}: ${name} is filled lighter than the panel (${fill.join(',')} against ${panel.join(',')})`,
      );
    };
    // closed the way a person closes them, so the page is as it was for the next
    putBack = async () => {
      await page.keyboard.press('Escape');
      await still(page);
      if (await page.evaluate(() => !!document.querySelector('#cpop.on'))) await page.keyboard.press('Escape');
      if (await page.evaluate(() => !!document.querySelector('#settings.on'))) await page.click('#setClose');
      await page.waitForFunction(() => !document.querySelector('#settings.on, #cpop.on, #rowMenu, .sb-popw.open'));
      await still(page);
    };

    await c.check(`${look}: the toolbar, which rests on the board, keeps its light`, async () => {
      await still(page);
      const { shadows } = await read(page, '#tools');
      assert.ok(light(shadows).length > 0, 'the toolbar draws a light, so the others being without one says something');
    });
    await c.check(`${look}: the zoom menu draws a shade and no light`, async () => {
      await page.click('#zoom');
      await page.waitForSelector('#rowMenu');
      await floats('the zoom menu', '#rowMenu');
    });
    await c.check(`${look}: a card's menu draws a shade and no light`, async () => {
      await page.locator('.card', { hasText: 'Another' }).click({ button: 'right', position: { x: 100, y: 50 } });
      await page.waitForSelector('#rowMenu');
      await floats("a card's menu", '#rowMenu');
    });
    const openSettings = async () => {
      await page.click('#gearBtn');
      await page.waitForSelector('#settings.on .set-panel');
      await page.click('#setTabs [data-tab="appearance"]');
    };
    await c.check(`${look}: Settings draws a shade and no light`, async () => {
      await openSettings();
      await floats('Settings', '.set-panel');
    });
    await c.check(`${look}: the segmented control's pill inside Settings keeps its own small light`, async () => {
      await openSettings();
      const pill = await page.evaluate(() => {
        const seg = document.querySelector('.set-panel .seg');
        if (!seg) throw new Error('no segmented control in Settings');
        return getComputedStyle(seg, '::before').boxShadow;
      });
      assert.match(pill, /-\d+px -\d+px/, `the pill has a light up and to the left (${pill})`);
    });
    await c.check(`${look}: the colour popover over Settings draws a shade and no light`, async () => {
      await openSettings();
      await page.click('[data-col="bg"]');
      await page.waitForSelector('#cpop.on');
      await floats('the colour popover', '#cpop');
    });
    await c.check(`${look}: a selection bar popover draws a shade and no light`, async () => {
      await page.locator('.card', { hasText: 'A note' }).click({ position: { x: 100, y: 50 } });
      await page.waitForSelector('#selbar .sb-poptrig');
      await page.locator('#selbar .sb-poptrig').first().click();
      await page.waitForSelector('.sb-popw.open > .sb-pop');
      await floats("the selection bar's popover", '.sb-popw.open > .sb-pop');
    });
    await c.check(`${look}: Myra's chat window, once open, draws a shade and no light`, async () => {
      await page.click('#mPill');
      await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ opacityProperty: true }));
      await floats("Myra's chat window", '#mChat');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    putBack = async () => {};
    await l.close();
  }
}

for (const [look, settings] of FLAT) {
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, ...settings } });
  const { page } = l;
  try {
    await installPaint(page);
    await c.check(`${look}: draws a popup with its own shadow, and no floating shade set`, async () => {
      await still(page);
      const set = await page.evaluate(() => {
        const style = getComputedStyle(document.body);
        return {
          shade: style.getPropertyValue('--float-shadow').trim() !== '',
          fill: style.getPropertyValue('--float-fill').trim() !== '',
        };
      });
      assert.deepStrictEqual(set, { shade: false, fill: look === 'Default with Glass panels' }, 'the tokens set');
      await page.click('#zoom');
      await page.waitForSelector('#rowMenu');
      await still(page);
      const { shadows } = await read(page, '#rowMenu');
      assert.ok(
        shadows.some(s => s.x === 0 && s.y === 14 && s.blur === 36),
        `the menu keeps the shadow it was written with (${JSON.stringify(shadows)})`,
      );
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}
c.done();
console.log('FLOAT POPUPS OK');

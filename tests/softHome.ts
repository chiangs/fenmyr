// Home in a raised look (#1041): its page is the board's colour, so its tiles rise out of the same ground as the panels (in Default
// dark it was a near-black that made their light side a brown glow), and its two buttons are small raised pills in place of the
// 1 px outline. Clear, Lantern and a raised theme with Glass chosen for its panels draw Home as they did.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const board: Board = {
  id: 'b',
  name: 'B',
  cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' }],
  links: [],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
};

// what Home draws, as the page computes it: a colour as the pixel it paints
async function drawn(page: Page) {
  return page.evaluate(() => {
    const body = getComputedStyle(document.body),
      home = document.querySelector('.home');
    if (!home) throw new Error('no Home');
    const button = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`no ${selector}`);
      const s = getComputedStyle(el);
      return {
        bg: window.__paint(s.backgroundColor),
        ink: window.__paint(s.color),
        shadow: s.boxShadow,
        border: s.borderTopWidth,
      };
    };
    return {
      kind: body.getPropertyValue('--surface-kind').trim(),
      board: window.__paint(body.getPropertyValue('--board')),
      panel: window.__paint(body.getPropertyValue('--raised-fill') || body.getPropertyValue('--surface')),
      page: window.__paint(getComputedStyle(home).backgroundColor),
      back: button('#homeClose'),
      zip: button('#homeImport'),
    };
  });
}

const open = async (settings: Record<string, unknown>) => {
  const l = await launch({ boards: [board], open: 'b', settings });
  await installPaint(l.page);
  await l.page.click('#homeBtn');
  await l.page.waitForSelector('.home.on');
  await still(l.page);
  return l;
};

const c = checks();

// every raised theme, in the modes it has
for (const [name, settings] of [
  ['Default light', { theme: 'light' }],
  ['Default dark', { theme: 'dark' }],
  ['Midsummer', { theme: 'light', lightTheme: 'midsummer' }],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }],
  ['Fog light', { theme: 'light', lightTheme: 'fog' }],
  ['Fog dark', { theme: 'dark', darkTheme: 'fog' }],
] as const) {
  const l = await open(settings);
  try {
    const d = await drawn(l.page);
    await c.check(`${name}: Home's page is the board's colour`, () => {
      assert.strictEqual(d.kind, 'raised');
      assert.deepStrictEqual(d.page, d.board);
    });
    await c.check(`${name}: Home's two buttons are small raised pills in the panel's colour, with no outline`, () => {
      for (const b of [d.back, d.zip]) {
        assert.strictEqual(b.border, '0px');
        assert.deepStrictEqual(b.bg, d.panel);
        assert.match(b.shadow, /2px 2px 5px/, 'lit like the + Project pills');
        assert.strictEqual(
          b.shadow.split('inset').length - 1,
          1,
          'raised, with only the faint bevel inside, not pressed in',
        );
      }
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// the looks that are not raised: Home keeps its own page (a near-black in the dark ones) and its outlined buttons
for (const [name, settings, dark] of [
  ['Clear', { theme: 'light', lightTheme: 'clear' }, false],
  ['Lantern', { theme: 'dark', darkTheme: 'lantern' }, true],
  ['Default dark with Glass panels', { theme: 'dark', glassPanels: true }, true],
] as const) {
  const l = await open(settings);
  try {
    const d = await drawn(l.page);
    await c.check(`${name}: Home is drawn as it was`, () => {
      assert.notStrictEqual(d.kind, 'raised');
      if (dark) assert.notDeepStrictEqual(d.page, d.board, "its page is not the board's colour");
      for (const b of [d.back, d.zip]) {
        assert.notStrictEqual(b.border, '0px', 'outlined');
        assert.strictEqual(b.shadow, 'none', 'with no raised shadow');
      }
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

c.done();

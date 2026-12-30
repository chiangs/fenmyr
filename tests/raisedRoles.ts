// The colour roles in a raised look (#1041): a chosen control among quiet ones is a raised pill with its label in the accent's text
// colour, the tool in hand is sunk into the toolbar, a main action is filled with the accent's gradient and lifts on its colour,
// the small buttons in a panel's header are raised circles and the counts are the accent's. Clear, and Default with Glass chosen
// for its panels, draw every one of them as they did before, which is pinned here too.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { THEMES } from '../src/web/settings/themes.ts';
import { hexOf } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { wellLayers } from './support/patternKit.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  board: Board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const open = async (settings: Record<string, unknown>) => {
  const l = await launch({ boards: [board], open: 'b', settings });
  await installPaint(l.page);
  // drawing is where the Done button is; a field may hold focus at start and would take the P
  await l.page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await l.page.keyboard.press('p');
  await l.page.waitForSelector('.db-done');
  await still(l.page);
  return l;
};

// what each role draws, as the page computes it: colours as the pixel they paint, shadows and images as the text they are
async function drawn(page: Page) {
  return page.evaluate(() => {
    const css = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`no ${selector}`);
      return getComputedStyle(el);
    };
    const body = getComputedStyle(document.body),
      token = (name: string) => window.__paint(body.getPropertyValue(name)),
      of = (selector: string) => {
        const s = css(selector);
        return {
          bg: window.__paint(s.backgroundColor),
          image: s.backgroundImage,
          ink: window.__paint(s.color),
          shadow: s.boxShadow,
          weight: s.fontWeight,
          w: Number.parseFloat(s.width),
          h: Number.parseFloat(s.height),
          radius: s.borderRadius,
        };
      };
    return {
      kind: body.getPropertyValue('--surface-kind').trim(),
      panel: window.__paint(body.getPropertyValue('--raised-fill') || body.getPropertyValue('--surface')),
      accent: token('--pink-deep'),
      glow: token('--accent-glow'),
      onAccent: token('--on-accent'),
      accentText: token('--accent-text'),
      blush: token('--blush'),
      actionBg: token('--action-bg'),
      actionInk: token('--action-ink'),
      ink: token('--ink'),
      row: of('#boards .board-row.on'),
      tool: of('.tools button.on'),
      toolIcon: of('.tools button.on .ic'),
      done: of('.db-done'),
      mini: of('.mini'),
      count: of('#trayCount'),
      zoom: of('#zoom'),
      layers: of('.ly-count'),
    };
  });
}
type Drawn = Awaited<ReturnType<typeof drawn>>;

const hex = ([r = 0, g = 0, b = 0]: readonly number[]) => hexOf([r, g, b]);
const insets = (shadow: string) => shadow.split('inset').length - 1;
const THEME = (id: string) => {
  const t = THEMES.find(o => o.id === id);
  if (!t) throw new Error(`no theme ${id}`);
  return t.tokens;
};
// the two colours of a gradient, as rgb(), in the order they are written
const stops = (image: string) =>
  [...image.matchAll(/rgb\((\d+), (\d+), (\d+)\)/g)].map(m => hexOf([Number(m[1]), Number(m[2]), Number(m[3])]));

const c = checks();

for (const [name, settings, id] of [
  ['Default light', { theme: 'light' }, 'default-light'],
  ['Default dark', { theme: 'dark' }, 'default-dark'],
  ['Midsummer', { theme: 'light', lightTheme: 'midsummer' }, 'midsummer-light'],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }, 'polar-night-dark'],
] as const) {
  const l = await open({ ...settings, matte: false });
  try {
    const d: Drawn = await drawn(l.page),
      tokens = THEME(id),
      WELL = await wellLayers(l.page);
    await c.check(`${name}: the board you are on is a raised pill, its label the accent text at weight 700`, () => {
      assert.strictEqual(d.kind, 'raised');
      assert.strictEqual(insets(d.row.shadow), 1, 'lit outwards, with only the faint bevel inside');
      assert.match(d.row.shadow, /-2px -2px 3px/, 'with the small raised shadow');
      assert.match(d.row.shadow, /2px 2px 5px/);
      assert.strictEqual(hex(d.row.bg), hex(d.panel), "in the panel's colour");
      assert.strictEqual(hex(d.row.ink), tokens.accentText);
      assert.strictEqual(d.row.weight, '700');
    });
    await c.check(`${name}: the tool in hand is sunk into the toolbar, its icon the accent text`, () => {
      assert.strictEqual(insets(d.tool.shadow), WELL, 'the inset light and shade');
      assert.strictEqual(hex(d.tool.bg), hex(d.panel), "in the panel's colour");
      assert.strictEqual(hex(d.toolIcon.ink), tokens.accentText);
    });
    await c.check(`${name}: a main action is the accent's gradient with the label on it and a lift`, () => {
      assert.match(d.done.image, /^linear-gradient\(135deg/);
      assert.deepStrictEqual(stops(d.done.image), [tokens.accentGlow, tokens.accent], 'from the glow to the accent');
      assert.strictEqual(
        hex(d.done.bg),
        tokens.accent,
        'the accent behind it, which is what the label is read against',
      );
      assert.strictEqual(hex(d.done.ink), tokens.onAccent);
      assert.match(d.done.shadow, /-4px -4px 6px/, 'lit from the top left');
      assert.match(d.done.shadow, /3px 4px 9px/, 'and cast in the accent');
      assert.strictEqual(insets(d.done.shadow), 0);
    });
    await c.check(`${name}: a panel's small buttons are raised circles, and the counts are the accent's`, () => {
      assert.deepStrictEqual([d.mini.w, d.mini.h, d.mini.radius], [30, 30, '999px']);
      assert.match(d.mini.shadow, /-2px -2px 3px/);
      assert.strictEqual(hex(d.mini.bg), hex(d.panel));
      assert.strictEqual(d.count.h, 28, 'the Unsorted count is a badge 28 px high');
      assert.strictEqual(d.count.weight, '800');
      assert.match(d.count.image, /^linear-gradient\(135deg/);
      assert.strictEqual(hex(d.count.ink), tokens.onAccent);
      assert.strictEqual(hex(d.layers.ink), tokens.accentText, "the Layers count is the accent's text");
      assert.strictEqual(hex(d.zoom.ink), tokens.accentText, 'and the Zoom percentage');
      assert.strictEqual(d.zoom.weight, '700');
      assert.strictEqual(d.zoom.bg[3], 0, 'with no pill behind it');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// the matte finish draws what is filled with the accent's gradient in the plain accent, with the same lift and label
for (const [name, settings, id] of [
  ['Default light', { theme: 'light' }, 'default-light'],
  ['Default dark', { theme: 'dark' }, 'default-dark'],
] as const) {
  const l = await open({ ...settings, matte: true });
  try {
    const { done, count } = await drawn(l.page),
      tokens = THEME(id);
    await c.check(`${name}, matte: a main action and the Unsorted count are the plain accent`, () => {
      assert.deepStrictEqual([done.image, count.image], ['none', 'none'], 'no gradient');
      assert.deepStrictEqual([hex(done.bg), hex(count.bg)], [tokens.accent, tokens.accent]);
      assert.deepStrictEqual([hex(done.ink), hex(count.ink)], [tokens.onAccent, tokens.onAccent]);
      assert.match(done.shadow, /-4px -4px 6px/, 'lit from the top left');
      assert.match(done.shadow, /3px 4px 9px/, 'and cast in the accent');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// the looks that are not raised: Clear, and a raised theme whose panels Settings has set to Glass
for (const [name, settings] of [
  ['Clear', { theme: 'light', lightTheme: 'clear' }],
  ['Default with Glass panels', { theme: 'light', glassPanels: true }],
] as const) {
  const l = await open(settings);
  try {
    const d = await drawn(l.page);
    await c.check(`${name}: the roles are drawn as they were`, () => {
      assert.notStrictEqual(d.kind, 'raised');
      assert.strictEqual(d.row.shadow, 'none', 'the board you are on has no shadow');
      assert.strictEqual(hex(d.row.bg), hex(d.blush), 'and the blush for its fill');
      assert.strictEqual(hex(d.row.ink), hex(d.ink), 'and the ink for its label');
      assert.strictEqual(d.tool.shadow, 'none', 'the tool in hand is not sunk');
      assert.strictEqual(hex(d.tool.bg), hex(d.blush));
      assert.strictEqual(d.done.image, 'none', 'a main action is flat');
      assert.strictEqual(hex(d.done.bg), hex(d.actionBg));
      assert.strictEqual(hex(d.done.ink), hex(d.actionInk));
      assert.strictEqual(d.done.shadow, 'none');
      assert.strictEqual(d.mini.w, 24, 'a panel header button is its small square');
      assert.strictEqual(d.mini.shadow, 'none');
      assert.strictEqual(d.count.image, 'none', 'the Unsorted count is a pill');
      assert.notStrictEqual(d.count.weight, '800');
      assert.ok(d.zoom.bg[3] > 0, 'the Zoom percentage has its pill');
      assert.notStrictEqual(hex(d.layers.ink), hex(d.accentText), "and the Layers count is not the accent's");
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

c.done();

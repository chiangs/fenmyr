// A chosen option in a picker rises out of its well in the raised look (#1041, DESIGN.md's Raised patterns), as in the
// segmented control: the chips of Corners, Tilt's quick picks, a stroke's dashes, a line's style, Case, and a text's
// weight lie flat in a well sunk into the popover, and the chosen one is a raised piece of the popover's own
// colour with its words in the accent's text colour. No chosen chip is filled with the accent or the selection's colour
// (Corners' was blue with orange words, which could not be read). Clear keeps its chosen chips as they were. The bar's own
// on and off buttons, a note's Label among them, are tests/softToggles.ts's. Settings' theme lists and Grid shape are pickers
// too: their options lie in a well and the chosen one rises out of it, with no ring.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { quiet, still } from './support/settled.ts';

const LOOKS = [
  { name: 'Default light', settings: { theme: 'light' }, raised: true },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' }, raised: true },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, raised: false },
] as const;
const cards = [
  {
    id: 'n',
    type: 'note',
    x: 0,
    y: 0,
    w: 220,
    h: 120,
    r: 0,
    color: 'butter',
    text: 'A note',
    tcase: 'upper',
  },
  { id: 'bx', type: 'box', x: 400, y: 0, w: 160, h: 100, r: 0, sw: 2, sdash: 'dash', radius: 12 },
  { id: 'ln', type: 'shape', shape: 'line', x: 0, y: 340, w: 200, h: 20, r: 0, squig: 'wavy' },
  { id: 't', type: 'text', x: 400, y: 300, w: 220, h: 24, r: 0, text: 'Words', weight: 600 },
];
const board = { id: 'b', name: 'B', cards, links: [], wires: [], tray: [], view: { x: 350, y: 300, z: 1 } };

// [the picker, the card to select, how to open it, the well]
const PICKERS: [string, string, string, string][] = [
  ['Corners', 'bx', '#selbar [data-pop="corners"]', '.sb-pop-corners .sbc-chips'],
  ["a stroke's dashes", 'bx', '#selbar [data-pop="stroke"]', '.sb-skstyles'],
  ["a line's style", 'ln', '#selbar [data-pop="squig"]', '.sb-sqstyles'],
  ['Case', 'n', '#selbar [data-pop="spacing"]', '.sb-cases'],
  ["a text's weight", 't', '#selbar [data-pop="type"]', '.sb-weights'],
  ["Tilt's quick picks", 'n', '#selbar [data-sb="tiltpop"]', '#tiltPop > div:last-child'],
];

type Drawn = { well: string; chosen: { fill: string; shadow: string; ink: string } | null; rest: string[] };
const drawn = (page: Page, well: string) =>
  page.evaluate((sel): Drawn => {
    const w = document.querySelector(sel);
    if (!w || !w.checkVisibility()) throw new Error(`no ${sel} in view`);
    const buttons = [...w.querySelectorAll('button')],
      on = buttons.find(b => b.classList.contains('on')),
      css = (el: Element) => getComputedStyle(el);
    return {
      well: css(w).boxShadow,
      chosen: on
        ? {
            fill: window.__paint(css(on).backgroundColor).join(),
            shadow: css(on).boxShadow,
            ink: window.__paint(css(on).color).join(),
          }
        : null,
      rest: buttons.filter(b => b !== on).map(b => css(b).backgroundColor),
    };
  }, well);

// Settings' pickers: [the picker, its well, the chosen option, what draws it in its colour and which colour it is]
const SETTINGS: [string, string, string, [string, 'color' | 'backgroundColor']][] = [
  ['the light theme list', '#themeLight', '[aria-checked="true"]', ['.tp-name', 'color']],
  ['the dark theme list', '#themeDark', '[aria-checked="true"]', ['.tp-name', 'color']],
  ['Grid shape', '#gridShapes', '.on', ['i', 'backgroundColor']],
];
const inSettings = (page: Page, well: string, chosen: string, [part, prop]: [string, 'color' | 'backgroundColor']) =>
  page.evaluate(
    ({ well, chosen, part, prop }) => {
      const w = document.querySelector(well),
        on = w?.querySelector(chosen),
        drawn = on?.querySelector(part);
      if (!w || !(on instanceof HTMLElement) || !drawn) throw new Error(`no ${well} ${chosen} ${part}`);
      const css = getComputedStyle(on),
        edge = window.__paint(css.borderTopColor);
      return {
        well: getComputedStyle(w).boxShadow,
        fill: window.__paint(css.backgroundColor).join(),
        shadow: css.boxShadow,
        ringed: (Number.parseFloat(css.borderTopWidth) > 0 && edge[3] > 0) || css.outlineStyle !== 'none',
        ink: window.__paint(getComputedStyle(drawn)[prop]).join(),
        rest: [...w.children].filter(b => b !== on).map(b => getComputedStyle(b).backgroundColor),
      };
    },
    { well, chosen, part, prop },
  );

const tokens = (page: Page) =>
  page.evaluate(() => {
    const css = getComputedStyle(document.body),
      paint = (name: string) => window.__paint(css.getPropertyValue(name).trim()).join();
    return {
      select: paint('--select'),
      accent: paint('--accent'),
      accentText: paint('--accent-text'),
    };
  });

const c = checks();
for (const look of LOOKS) {
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, ...look.settings } });
  const { page } = l;
  await installPaint(page);
  const select = async (id: string) => {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
    await quiet(page);
  };
  try {
    const t = await tokens(page);
    for (const [name, id, opener, well] of PICKERS)
      await c.check(`${look.name}: ${name}`, async () => {
        await select(id);
        await page.click(opener);
        await still(page);
        const d = await drawn(page, well);
        assert.ok(d.chosen, 'one option is chosen');
        if (!look.raised) {
          assert.strictEqual(d.well, 'none', 'no well');
          assert.ok(!d.chosen.fill.endsWith(',0'), 'the chosen one keeps a fill of its own');
          return;
        }
        assert.notStrictEqual(d.well, 'none', 'the options lie in a well');
        assert.ok(
          ![t.select, t.accent].includes(d.chosen.fill),
          `the chosen one is not filled with the accent or the selection's colour (${d.chosen.fill})`,
        );
        assert.notStrictEqual(d.chosen.shadow, 'none', 'the chosen one is raised');
        assert.strictEqual(d.chosen.ink, t.accentText, "its words are the accent's text colour");
        assert.deepStrictEqual(
          [...new Set(d.rest)],
          ['rgba(0, 0, 0, 0)'],
          'the others lie flat in the well, with no fill of their own',
        );
      });
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="appearance"]');
    await still(page);
    for (const [name, well, chosen, ink] of SETTINGS)
      await c.check(`${look.name}: Settings, ${name}`, async () => {
        const d = await inSettings(page, well, chosen, ink);
        if (!look.raised) {
          assert.strictEqual(d.well, 'none', 'no well');
          return;
        }
        assert.notStrictEqual(d.well, 'none', 'the options lie in a well');
        assert.ok(!d.ringed, 'the chosen one has no ring');
        assert.ok(
          ![t.select, t.accent].includes(d.fill),
          `the chosen one is not filled with the accent or the selection's colour (${d.fill})`,
        );
        assert.notStrictEqual(d.shadow, 'none', 'the chosen one is raised');
        assert.strictEqual(d.ink, t.accentText, "it is drawn in the accent's text colour");
        assert.deepStrictEqual([...new Set(d.rest)], ['rgba(0, 0, 0, 0)'], 'the others lie flat in the well');
      });
  } finally {
    await l.close();
  }
}
c.done();

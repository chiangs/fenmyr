// A button on the selection bar that is on or off, in the raised look (#1041, DESIGN.md's Raised patterns): off it is flat and
// bare, on it is pressed in with its glyph or word in the accent's text colour and no accent fill, and pointed at, on or off,
// its fill changes. That is Dashed, a collection's Header and Count, a colour card's name and hex, B I U S on every bar that
// has them, a card's and a wire's Label, and the doc toolbar's styles. Prototype this and Name sketch, which act, are flat and
// bare as Delete is. Clear keeps its own look, with no on button pressed in.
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

const note = { type: 'note', w: 200, h: 100, r: 0, color: 'butter' };
const cards = [
  { ...note, id: 'n', x: 0, y: 0, text: 'Labelled', label: 'HR', bold: true },
  { ...note, id: 'm', x: 0, y: 200, text: 'Plain', italic: true },
  { id: 't', type: 'bigTitle', x: 300, y: 0, w: 260, h: 60, r: 0, text: 'Title', under: true },
  { id: 'k', type: 'checklist', x: 300, y: 200, w: 220, h: 140, r: 0, title: 'List', items: [], strike: true },
  { id: 'c1', type: 'collection', x: 700, y: 0, w: 260, h: 220, r: 0, color: 'sky', name: 'Box', kids: [], bold: true },
  {
    id: 'c2',
    type: 'collection',
    x: 700,
    y: 300,
    w: 260,
    h: 220,
    r: 0,
    color: 'sky',
    name: 'Box',
    kids: [],
    count: true,
  },
  { id: 's1', type: 'colour', x: 1100, y: 0, w: 120, h: 150, r: 0, hex: '#336699', name: 'Fjord', hideHex: true },
  { id: 's2', type: 'colour', x: 1100, y: 200, w: 120, h: 150, r: 0, hex: '#336699', name: 'Fjord', hideName: true },
  { ...note, id: 'wa', x: 0, y: 600, text: 'From' },
  { ...note, id: 'wb', x: 400, y: 600, text: 'To' },
  { ...note, id: 'wc', x: 0, y: 800, text: 'From' },
  { ...note, id: 'wd', x: 400, y: 800, text: 'To' },
  { id: 'S', type: 'screen', x: 1300, y: 600, w: 393, h: 600, r: 0, device: 'iPhone', radius: 44, name: 'Screen' },
  {
    id: 'dr',
    type: 'drawing',
    ...{ x: 800, y: 700, w: 200, h: 160, r: 0, ow: 200, oh: 160 },
    pts: [
      [0, 0, 0],
      [200, 160, 0],
    ],
  },
  { id: 'doc', type: 'doc', x: 1300, y: 300, w: 240, h: 52, r: 0, title: 'Plan', body: '<p>Words</p>' },
];
const wires = [
  { id: 'w1', a: 'wa', b: 'wb', dash: true, label: 'maybe' },
  { id: 'w2', a: 'wc', b: 'wd' },
];
const board = { id: 'b', name: 'B', cards, links: [], wires, tray: [], view: { x: 200, y: 100, z: 0.5 } };

// [what is selected, the button, whether it is on]
type Pick = string[] | { wire: string };
const TOGGLES: [string, Pick, string, boolean][] = [
  ["a note's Label", ['n'], '[data-sb="label"]', true],
  ["a note's Label, with none", ['m'], '[data-sb="label"]', false],
  ["a note's Bold", ['n'], '[data-ts="bold"]', true],
  ["a note's Italic", ['n'], '[data-ts="italic"]', false],
  ["a title's Underline", ['t'], '[data-ts="under"]', true],
  ["a checklist's Strikethrough", ['k'], '[data-ts="strike"]', true],
  ["a collection's Bold", ['c1'], '[data-ts="bold"]', true],
  ["several cards' Italic", ['n', 'm'], '[data-ts="italic"]', false],
  ["a collection's Header", ['c1'], '[data-sb="head"]', true],
  ["a collection's Count", ['c1'], '[data-sb="count"]', false],
  ["a collection's Count, shown", ['c2'], '[data-sb="count"]', true],
  ["a colour card's name", ['s1'], '[data-sb="hidename"]', true],
  ["a colour card's hex", ['s1'], '[data-sb="hidehex"]', false],
  ["a colour card's hex, shown", ['s2'], '[data-sb="hidehex"]', true],
  ["a wire's Dashed", { wire: 'w1' }, '[data-wb="dash"]', true],
  ["a wire's Dashed, off", { wire: 'w2' }, '[data-wb="dash"]', false],
  ["a wire's Label", { wire: 'w1' }, '[data-wb="label"]', true],
  ["a wire's Label, with none", { wire: 'w2' }, '[data-wb="label"]', false],
];
const ACTIONS: [string, Pick, string][] = [
  ['Prototype this', ['S'], '[data-sb="prototype"]'],
  ['Name sketch', ['dr'], '[data-sb="sketch"]'],
  ['Delete', ['n'], '[data-sb="del"]'],
];

type Look = { fill: string; image: string; shadow: string; ink: string; on: boolean };
const lookOf = (page: Page, sel: string) =>
  page.evaluate((sel): Look => {
    const b = document.querySelector(sel);
    if (!b?.checkVisibility()) throw new Error(`no ${sel} in view`);
    const s = getComputedStyle(b);
    return {
      fill: window.__paint(s.backgroundColor).join(),
      image: s.backgroundImage,
      shadow: s.boxShadow,
      ink: window.__paint(s.color).join(),
      on: b.classList.contains('on'),
    };
  }, sel);

// the tokens as the button's own place resolves them: a probe beside it, given each as its value
const tokensBy = (page: Page, sel: string) =>
  page.evaluate(sel => {
    const b = document.querySelector(sel);
    if (!b?.parentElement) throw new Error(`no ${sel}`);
    const probe = document.createElement('i');
    probe.style.boxShadow = 'var(--inset-shadow)';
    b.parentElement.append(probe);
    const inset = getComputedStyle(probe).boxShadow,
      css = getComputedStyle(probe),
      paint = (name: string) => window.__paint(css.getPropertyValue(name).trim()).join();
    const t = { inset, accentText: paint('--accent-text'), accent: paint('--pink-deep'), select: paint('--select') };
    probe.remove();
    return t;
  }, sel);

const c = checks();
for (const look of LOOKS) {
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, ...look.settings } });
  const { page } = l;
  // wide enough that nothing folds into ···
  await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(2200, 900));
  await page.waitForFunction(() => innerWidth === 2200);
  await installPaint(page);
  const select = async (pick: Pick) => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    if (Array.isArray(pick)) await page.evaluate(ids => window.__fenmyr.selectOnly(ids), pick);
    else await page.evaluate(id => window.__fenmyr.selectWire(id), pick.wire);
    await page.mouse.move(5, 5);
    await quiet(page);
  };
  const hovered = async (sel: string) => {
    await page.hover(sel);
    await still(page);
    const h = await lookOf(page, sel);
    await page.mouse.move(5, 5);
    await still(page);
    return h;
  };
  try {
    for (const [name, pick, button, on] of TOGGLES)
      await c.check(`${look.name}: ${name} is ${on ? 'on' : 'off'}`, async () => {
        await select(pick);
        const sel = `#selbar ${button}`,
          rest = await lookOf(page, sel),
          t = await tokensBy(page, sel);
        assert.strictEqual(rest.on, on, `it is ${on ? 'on' : 'off'}`);
        if (!look.raised) {
          assert.ok(!rest.shadow.includes('inset'), `it is not pressed in: Clear keeps its look (${rest.shadow})`);
          return;
        }
        if (on) {
          assert.strictEqual(rest.shadow, t.inset, 'it is pressed in');
          assert.strictEqual(rest.ink, t.accentText, "its glyph is the accent's text colour");
          assert.ok(
            ![t.accent, t.select].includes(rest.fill) && rest.image === 'none',
            `it is not filled with the accent (${rest.fill}, ${rest.image})`,
          );
        } else {
          assert.strictEqual(rest.shadow, 'none', 'it is flat');
          assert.ok(rest.fill.endsWith(',0'), `it has no fill of its own (${rest.fill})`);
        }
        const h = await hovered(sel);
        assert.notStrictEqual(h.fill, rest.fill, 'pointed at, its fill changes');
      });

    for (const [name, pick, button] of ACTIONS)
      await c.check(`${look.name}: ${name} acts, so it is flat`, async () => {
        await select(pick);
        const sel = `#selbar ${button}`,
          rest = await lookOf(page, sel);
        if (!look.raised) return;
        assert.strictEqual(rest.shadow, 'none', 'it has no shadow');
        assert.ok(rest.fill.endsWith(',0') && rest.image === 'none', `it has no fill (${rest.fill}, ${rest.image})`);
        const h = await hovered(sel);
        assert.notStrictEqual(h.fill, rest.fill, 'pointed at, its fill changes');
      });

    await c.check(`${look.name}: the doc toolbar's Bold, on`, async () => {
      await select([]);
      await page.locator('#cards [data-id="doc"]').dblclick({ position: { x: 12, y: 15 } });
      await page.waitForSelector('#docview.on .dv-prose p');
      // opening puts the caret at the end a moment later, which scrolls the doc: the words are chosen after that
      await page.waitForFunction(() => document.activeElement?.classList.contains('dv-prose') === true);
      await still(page);
      await page.click('#docview .dv-prose p');
      await page.keyboard.press('End');
      await page.keyboard.press('Shift+Home');
      await page.click('#dvTools [data-c="bold"]');
      await page.mouse.move(5, 5);
      await still(page);
      const sel = '#dvTools [data-c="bold"]',
        rest = await lookOf(page, sel),
        off = await lookOf(page, '#dvTools [data-c="italic"]'),
        t = await tokensBy(page, sel);
      assert.deepStrictEqual([rest.on, off.on], [true, false], 'Bold is on and Italic off');
      if (!look.raised) return;
      assert.strictEqual(rest.shadow, t.inset, 'Bold is pressed in');
      assert.strictEqual(rest.ink, t.accentText, "its letter is the accent's text colour");
      assert.strictEqual(off.shadow, 'none', 'Italic is flat');
      const h = await hovered(sel);
      assert.notStrictEqual(h.fill, rest.fill, 'pointed at, its fill changes');
    });
  } finally {
    await l.close();
  }
}
c.done();

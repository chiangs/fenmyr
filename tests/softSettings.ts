// Settings in the raised look (#1041, DESIGN.md's Raised patterns): a secondary button is a raised pill of the popup's colour
// with no ring, beside the main actions, which keep the accent's gradient, and an info box is a well of the popup's colour,
// as the board list is. Clear keeps every one of them as it was.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const LOOKS = [
  { name: 'Default light', settings: { theme: 'light' }, raised: true },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' }, raised: true },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, raised: false },
] as const;

// [the tab, the secondary buttons on it]
const SECONDARY: [string, string[]][] = [
  ['general', ['#revealBoards']],
  ['appearance', ['#defaultFontBtn']],
  ['layout', ['#tbReset', '#wgReset']],
  ['myra', ['#clearChats']],
  ['connections', ['#usReset']],
  ['about', ['#suCheck', '#redoSetup', '#addExample', '#copyDiagnostics']],
];
const MAIN = ['#usLimits', '#redoTour', '#sendFeedback'];
// [the tab, the info boxes on it], each a well in a raised look
const WELLS: [string, string[]][] = [
  ['connections', ['#usageCard']],
  [
    'about',
    ['#setUpdate', '.set-start:not(.set-feedback, .set-credit, .set-lic)', '.set-feedback', '.set-maker', '.set-lic'],
  ],
];

type Look = { fill: string; edge: string; edgeWidth: number; shadow: string; ink: string; radius: string };
const look = (page: Page, sel: string) =>
  page.evaluate((s): Look => {
    const el = document.querySelector(s);
    if (!el) throw new Error(`no ${s}`);
    const css = getComputedStyle(el);
    return {
      fill: window.__paint(css.backgroundColor).join(),
      edge: window.__paint(css.borderTopColor).join(),
      edgeWidth: Number.parseFloat(css.borderTopWidth),
      shadow: css.boxShadow,
      ink: window.__paint(css.color).join(),
      radius: css.borderTopLeftRadius,
    };
  }, sel);

const tab = async (page: Page, name: string) => {
  await page.click(`#setTabs [data-tab="${name}"]`);
  await still(page);
};

const c = checks();
for (const lk of LOOKS) {
  const l = await launch({ settings: { keys: false, ...lk.settings } });
  const { page } = l;
  await installPaint(page);
  try {
    await page.click('#gearBtn');
    await still(page);
    const panel = await page.evaluate(() => {
      const el = document.querySelector('#settings .set-panel');
      if (!el) throw new Error('no Settings');
      return window.__paint(getComputedStyle(el).backgroundColor).join();
    });

    await c.check(`${lk.name}: secondary buttons`, async () => {
      for (const [name, buttons] of SECONDARY) {
        await tab(page, name);
        for (const sel of buttons) {
          const b = await look(page, sel);
          const ringed = b.edgeWidth > 0 && !b.edge.endsWith(',0');
          if (!lk.raised) {
            assert.ok(ringed, `${sel} keeps its ring`);
            continue;
          }
          assert.ok(!ringed, `${sel} has no ring (${b.edge})`);
          assert.strictEqual(b.fill, panel, `${sel} is the popup's colour`);
          assert.notStrictEqual(b.shadow, 'none', `${sel} is raised`);
        }
      }
    });

    await c.check(`${lk.name}: main actions keep the accent`, async () => {
      for (const sel of MAIN) {
        await tab(page, sel === '#usLimits' ? 'connections' : 'about');
        const b = await page.evaluate(s => {
          const el = document.querySelector(s);
          if (!el) throw new Error(`no ${s}`);
          return getComputedStyle(el).backgroundImage;
        }, sel);
        if (lk.raised) assert.match(b, /gradient/, `${sel} is filled with the accent's gradient`);
      }
    });

    await c.check(`${lk.name}: info boxes are wells`, async () => {
      const wellR = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--well-r').trim());
      for (const [name, boxes] of WELLS) {
        await tab(page, name);
        for (const sel of boxes) {
          const b = await look(page, `#settings ${sel}`);
          if (!lk.raised) {
            assert.doesNotMatch(b.shadow, /inset/, `${sel} stays a tinted card`);
            continue;
          }
          assert.match(b.shadow, /inset/, `${sel} is pressed in`);
          assert.strictEqual(b.fill, panel, `${sel} is the popup's colour`);
          assert.strictEqual(b.radius, wellR, `${sel} has a well's corners`);
        }
      }
    });
  } finally {
    await l.close();
  }
}
c.done();

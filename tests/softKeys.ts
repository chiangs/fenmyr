// A key chip in a raised look is a small raised key (#1041, DESIGN.md's Raised patterns): the panel's colour with a chip's light
// and shade and no outline, its letters in the ink, holding 4.5:1 on the key in every raised look. Settings' tool list and
// shortcut list, Theme's and Card style's keys, and the hints at the bottom left. Clear keeps its outlined keys.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { contrast, hexOf } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const LOOKS = [
  { name: 'Default light', settings: { theme: 'light' }, raised: true },
  { name: 'Default dark', settings: { theme: 'dark' }, raised: true },
  { name: 'Midsummer', settings: { theme: 'light', lightTheme: 'midsummer' }, raised: true },
  { name: 'Fog light', settings: { theme: 'light', lightTheme: 'fog' }, raised: true },
  { name: 'Fog dark', settings: { theme: 'dark', darkTheme: 'fog' }, raised: true },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' }, raised: true },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, raised: false },
] as const;

// [the tab it is on, or none for the board's hints, and the key]; Card style is offered only where cards can stand out
const KEYS: [string | null, string][] = [
  ['appearance', '#themeKey'],
  ['appearance', '#cardStyleRow:not([hidden]) #cardStyleKey'],
  ['appearance', '#matteRow:not([hidden]) #matteKey'],
  ['layout', '#setTbList .keycap'],
  ['board', '#setKeys .keycap'],
  [null, '#keys kbd'],
];

type Key = { fill: [number, number, number]; ink: [number, number, number]; edge: boolean; shadow: string };
const keyOf = (page: Page, sel: string) =>
  page.evaluate((s): Key => {
    const el = [...document.querySelectorAll(s)].find(e => e.checkVisibility());
    if (!el) throw new Error(`no ${s} in view`);
    const css = getComputedStyle(el),
      rgb = (c: string): [number, number, number] => {
        const [r = 0, g = 0, b = 0] = window.__paint(c);
        return [r, g, b];
      };
    // a key's fill is the panel's where it is transparent, which is the fill of the nearest box that has one
    let fill = css.backgroundColor,
      up = el.parentElement;
    while (window.__paint(fill)[3] < 1 && up) {
      fill = getComputedStyle(up).backgroundColor;
      up = up.parentElement;
    }
    return {
      fill: rgb(fill),
      ink: rgb(css.color),
      edge: Number.parseFloat(css.borderTopWidth) > 0 && window.__paint(css.borderTopColor)[3] > 0,
      shadow: css.boxShadow,
    };
  }, sel);

const c = checks();
const read: string[] = [];
for (const lk of LOOKS) {
  const l = await launch({ settings: { keys: true, ...lk.settings } });
  const { page } = l;
  await installPaint(page);
  try {
    await still(page);
    await c.check(`${lk.name}: key chips`, async () => {
      let open = false;
      for (const [tab, sel] of KEYS) {
        if (tab && !open) {
          await page.click('#gearBtn');
          open = true;
        }
        if (tab) await page.click(`#setTabs [data-tab="${tab}"]`);
        if (!tab && open) {
          await page.keyboard.press('Escape');
          open = false;
        }
        await still(page);
        if (!lk.raised && !(await page.locator(sel).first().isVisible())) continue;
        const k = await keyOf(page, sel),
          ratio = contrast(hexOf(k.ink), hexOf(k.fill));
        read.push(`${lk.name} ${sel}: ${ratio.toFixed(2)}:1`);
        if (!lk.raised) {
          assert.ok(k.edge, `${sel} keeps its outline`);
          continue;
        }
        assert.ok(!k.edge, `${sel} has no outline`);
        assert.notStrictEqual(k.shadow, 'none', `${sel} is a raised key`);
        assert.ok(ratio >= 4.5, `${sel}: its letters are ${ratio.toFixed(2)}:1 on the key, under 4.5:1`);
      }
    });
  } finally {
    await l.close();
  }
}
console.log(read.join('\n'));
c.done();

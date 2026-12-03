// The main button of setup and the tour keeps readable words when the pointer is on it, in all six looks. In dark mode
// the button is light with dark words, and its hover once turned it dark grey, which left the words at about 1.3:1.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';
import { using } from './support/tour.ts';

const LOOKS = [
  { theme: 'light', lightTheme: 'default' },
  { theme: 'light', lightTheme: 'midsummer' },
  { theme: 'light', lightTheme: 'clear' },
  { theme: 'dark', darkTheme: 'default' },
  { theme: 'dark', darkTheme: 'polar-night' },
  { theme: 'dark', darkTheme: 'lantern' },
];

// the contrast of a button's words on its background, as painted
const contrast = (page: Page, id: string) =>
  page.evaluate(id => {
    const b = document.getElementById(id);
    if (!b) return 0;
    const s = getComputedStyle(b),
      lum = ([r = 0, g = 0, bl = 0]: number[]) => {
        const f = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
      },
      [hi, lo] = [lum(window.__paint(s.backgroundColor)), lum(window.__paint(s.color))].sort((x, y) => y - x);
    return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
  }, id);

const hovered = async (page: Page, id: string) => {
  await page.hover(`#${id}`);
  await still(page);
  return contrast(page, id);
};

const failed: string[] = [];
for (const look of LOOKS) {
  await using(await launch({ settings: look }), async page => {
    await installPaint(page);
    await page.evaluate(() => window.__fenmyr.startTour());
    await page.waitForFunction(() => document.getElementById('coach')?.classList.contains('on'));
    await still(page);
    const tour = await hovered(page, 'coachNext');
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__fenmyr.openSetup());
    await page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
    await still(page);
    const setup = await hovered(page, 'obNext');
    const read: [where: string, ratio: number][] = [
      ['the tour’s Continue', tour],
      ['setup’s Next', setup],
    ];
    for (const [where, ratio] of read)
      if (ratio < 4.5) failed.push(`${JSON.stringify(look)}: ${where} on hover is ${ratio.toFixed(2)}:1`);
  });
}
assert.deepStrictEqual(failed, [], 'the main button on hover, under 4.5:1');
console.log('PRIMARY HOVER OK');

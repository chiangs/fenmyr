// The update buttons stay readable under the pointer in every look (#625). Update now in the update bar used to turn
// Default's dark brown on hover, which in dark mode is the colour of its own label, so the words vanished. This hovers
// Yes, automatically and Update now in the bar and Update now in Settings → About, in all six looks, and holds each label
// to the look's target against the hovered fill. The two in the bar must also visibly change when hovered.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { contrast, hexOf, type Rgb } from '../src/web/ui/color.ts';
import { everyOfflineCard } from './fixtures/boards.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

type Look = { name: string; settings: Record<string, unknown>; target: number };
const LOOKS: Look[] = [
  { name: 'Default light', settings: { theme: 'light', lightTheme: 'default' }, target: 4.5 },
  { name: 'Default dark', settings: { theme: 'dark', darkTheme: 'default' }, target: 4.5 },
  { name: 'Midsummer', settings: { theme: 'light', lightTheme: 'midsummer' }, target: 4.5 },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' }, target: 4.5 },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, target: 7 },
  { name: 'Lantern', settings: { theme: 'dark', darkTheme: 'lantern' }, target: 7 },
];
// how far the hovered fill must be from the resting one, as a contrast ratio between the two, to read as a change
const CHANGE = 1.15;

// a preview build asks about automatic updates every time, which the tests' own autoUpdate: false would otherwise skip.
// The host sends a preview as a release, as src/host/update.ts check() does: only a release can be put in on quit.
const UPDATE = {
  release: true,
  behind: 1,
  since: '1.0.0',
  latest: 'v1.1.0',
  notes: [],
  preview: true,
};

type Colours = { fill: Rgb; ink: Rgb };
// the button's fill laid over the bar behind it, and its label's colour
const colours = (page: Page, selector: string) =>
  page.evaluate((s): { fill: Rgb; ink: Rgb } => {
    const el = document.querySelector(s);
    if (!el?.parentElement) throw new Error(`no ${s} on the page`);
    const [r = 0, g = 0, b = 0, a = 1] = window.__paint(getComputedStyle(el).backgroundColor);
    const [br = 0, bg = 0, bb = 0] = window.__paint(getComputedStyle(el.parentElement).backgroundColor);
    const [ir = 0, ig = 0, ib = 0] = window.__paint(getComputedStyle(el).color);
    const mix = (top: number, below: number) => top * a + below * (1 - a);
    return { fill: [mix(r, br), mix(g, bg), mix(b, bb)], ink: [ir, ig, ib] };
  }, selector);

const failed: string[] = [];
const seen: string[] = [];
const ratio = (a: Rgb, b: Rgb) => contrast(hexOf(a), hexOf(b));

for (const look of LOOKS) {
  const l = await launch({ settings: look.settings, boards: [everyOfflineCard()], open: 'every' });
  const { page } = l;
  try {
    await installPaint(page);
    await page.evaluate(update => {
      Reflect.set(Fenmyr, 'updateCheck', async () => update);
    }, UPDATE);

    const hovered = async (name: string, selector: string, mustChange: boolean) => {
      await page.mouse.move(0, 0);
      await still(page);
      const rest: Colours = await colours(page, selector);
      await page.hover(selector);
      await still(page);
      const hover: Colours = await colours(page, selector);
      const read = ratio(hover.ink, hover.fill);
      if (read < look.target)
        failed.push(
          `${look.name}, ${name} hovered: label ${hexOf(hover.ink)} on ${hexOf(hover.fill)} is ${read.toFixed(2)}:1, needs ${look.target}:1`,
        );
      const moved = ratio(rest.fill, hover.fill);
      seen.push(
        `${look.name.padEnd(14)} ${name.padEnd(32)} ${read.toFixed(2).padStart(6)} ${moved.toFixed(2).padStart(6)}`,
      );
      if (mustChange && moved < CHANGE)
        failed.push(
          `${look.name}, ${name}: the fill goes from ${hexOf(rest.fill)} to ${hexOf(hover.fill)} on hover (${moved.toFixed(2)}:1), too little to see`,
        );
    };

    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="about"]');
    await page.click('#suCheck');
    await page.waitForSelector('#suGo:not([hidden])');
    await hovered('Update now in Settings → About', '#suGo', false);
    await page.click('#setClose');
    await page.waitForSelector('#upBar:not([hidden]) #ubYes:not([hidden])');
    await hovered('Yes, automatically', '#ubYes', true);
    await page.click('#ubNo');
    await page.waitForSelector('#upBar:not([hidden]) #ubGo:not([hidden])');
    await hovered('Update now', '#ubGo', true);
    assert.deepStrictEqual(l.errors, [], `${look.name}: no page errors`);
  } finally {
    await l.close();
  }
}
console.log(
  `${'look'.padEnd(14)} ${'button'.padEnd(32)}  label change (hovered, as contrast ratios)\n${seen.join('\n')}`,
);
assert.deepStrictEqual(failed, [], `${failed.length} checks failed:\n${failed.join('\n')}`);
console.log('UPDATE HOVER OK');

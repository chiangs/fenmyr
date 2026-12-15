// Settings' main buttons change under the pointer, and stay readable, in every look (#629). A hot button (.set-btn.hot)
// used to ignore :hover (its own rule came later), and in dark mode and under Follow Caelestia the hover and resting
// fills matched. This hovers the hot buttons in Connections and About in the six looks and in dark with Follow
// Caelestia, and holds each label to the look's target against the hovered fill, which must differ from the resting one.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { contrast, hexOf, type Rgb } from '../src/web/ui/color.ts';
import { everyOfflineCard } from './fixtures/boards.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { quiet, still } from './support/settled.ts';

type Look = { name: string; settings: Record<string, unknown>; target: number; caelestia?: boolean };
const LOOKS: Look[] = [
  { name: 'Default light', settings: { theme: 'light', lightTheme: 'default' }, target: 4.5 },
  { name: 'Default dark', settings: { theme: 'dark', darkTheme: 'default' }, target: 4.5 },
  { name: 'Midsummer', settings: { theme: 'light', lightTheme: 'midsummer' }, target: 4.5 },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' }, target: 4.5 },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, target: 7 },
  { name: 'Lantern', settings: { theme: 'dark', darkTheme: 'lantern' }, target: 7 },
  { name: 'dark with Follow Caelestia', settings: { theme: 'dark', caelestia: true }, target: 4.5, caelestia: true },
];
// how far the hovered fill must be from the resting one, as a contrast ratio between the two, to read as a change
const CHANGE = 1.15;

// a Caelestia scheme on disk, where the host reads it (tests/fixtures/caelestia is the one tests/caelestia.ts reads)
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-hot-hover-'));
fs.mkdirSync(path.join(state, 'caelestia'));
fs.copyFileSync(
  path.join(import.meta.dirname, 'fixtures/caelestia/dark.json'),
  path.join(state, 'caelestia/scheme.json'),
);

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
// the button's fill laid over what is behind it, and its label's colour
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

try {
  for (const look of LOOKS) {
    const l = await launch({
      settings: look.settings,
      boards: [everyOfflineCard()],
      open: 'every',
      env: look.caelestia ? { XDG_STATE_HOME: state } : undefined,
    });
    const { page } = l;
    try {
      await installPaint(page);
      if (look.caelestia)
        assert.ok(
          await page.evaluate(() => document.body.classList.contains('following-caelestia')),
          `${look.name}: the app follows the scheme`,
        );
      await page.evaluate(update => {
        Reflect.set(Fenmyr, 'updateCheck', async () => update);
      }, UPDATE);

      const hovered = async (name: string, selector: string) => {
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
          `${look.name.padEnd(27)} ${name.padEnd(30)} ${read.toFixed(2).padStart(6)} ${moved.toFixed(2).padStart(6)}`,
        );
        if (moved < CHANGE)
          failed.push(
            `${look.name}, ${name}: the fill goes from ${hexOf(rest.fill)} to ${hexOf(hover.fill)} on hover (${moved.toFixed(2)}:1), too little to see`,
          );
      };

      await page.click('#gearBtn');
      await page.click('#setTabs [data-tab="connections"]');
      // the tab adds its rows as the host answers, which moves the button out from under the pointer
      await quiet(page);
      await hovered('Connect a vault', '#vaultAdd');
      if (await page.isVisible('#usLimits')) await hovered('See my plan limits', '#usLimits');

      await page.click('#setTabs [data-tab="about"]');
      await page.click('#suCheck');
      await page.waitForSelector('#suGo:not([hidden])');
      await hovered('Update now', '#suGo');
      await hovered('Take the tour', '#redoTour');
      await hovered('Send feedback', '#sendFeedback');
      await hovered('Fenmyr on GitHub', '.sm-links .set-btn.hot');
      assert.deepStrictEqual(l.errors, [], `${look.name}: no page errors`);
    } finally {
      await l.close();
    }
  }
} finally {
  fs.rmSync(state, { recursive: true, force: true });
}
console.log(
  `${'look'.padEnd(27)} ${'button'.padEnd(30)}  label, then change (hovered, as contrast ratios)\n${seen.join('\n')}`,
);
assert.deepStrictEqual(failed, [], `${failed.length} checks failed:\n${failed.join('\n')}`);
console.log('HOT BUTTON HOVER OK');

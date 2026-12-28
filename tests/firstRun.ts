// First-run setup (#87 part 2): five steps whose dots, counter and arrow keys agree, each fitting a 900×520 window with
// no scroll; a dialog named by its step's title, finished from the keyboard with focus never left on something hidden;
// the theme rows and choices Settings has, so Polar Night picked here is picked there; Esc as Skip setup keeping the
// name; Empty leaving nothing on the board or in Unsorted; and the settings setup no longer asks keeping their defaults.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ElectronApplication, Page } from 'playwright';
import { DEFAULTS } from '../src/web/settings/settings.ts';
import { type Launched, launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const STEPS = 5;
const W = 900,
  H = 520;

async function size(app: ElectronApplication, page: Page) {
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]?.setContentSize(s.W, s.H), { W, H });
  await page.waitForFunction(s => innerWidth === s.W && innerHeight === s.H, { W, H });
}

// what setup shows now, read the way a person or a screen reader meets it
const setupNow = (page: Page) =>
  page.evaluate(() => {
    const el = (id: string) => {
      const e = document.getElementById(id);
      if (!e) throw new Error(`no #${id}`);
      return e;
    };
    const panel = el('onboard').querySelector('.ob-panel');
    if (!(panel instanceof HTMLElement)) throw new Error('no panel');
    const on = [...document.querySelectorAll('.ob-step.on')].map(s => (s instanceof HTMLElement ? s.dataset.step : ''));
    const dots = [...el('obDots').children];
    const go = el('onboard').classList.contains('last') ? el('obTour') : el('obNext');
    const r = go.getBoundingClientRect(),
      p = panel.getBoundingClientRect();
    const at = document.activeElement;
    return {
      open: el('onboard').classList.contains('on'),
      steps: document.querySelectorAll('.ob-step').length,
      on,
      dots: dots.length,
      dotOn: dots.findIndex(d => d.classList.contains('on')),
      counter: el('obDots').getAttribute('aria-label'),
      role: el('onboard').getAttribute('role'),
      title: document.getElementById(el('onboard').getAttribute('aria-labelledby') ?? '')?.textContent ?? '',
      stepTitle: document.querySelector('.ob-step.on h2')?.textContent ?? '',
      scroll: panel.scrollHeight - panel.clientHeight,
      goInView: r.top >= p.top && r.bottom <= p.bottom && r.bottom <= innerHeight && r.width > 0,
      focus: at instanceof HTMLElement && at !== document.body ? at.id || at.textContent?.trim() || at.tagName : '',
      focusShown:
        at === document.body ||
        (at instanceof HTMLElement &&
          el('onboard').contains(at) &&
          at.checkVisibility({ visibilityProperty: true, opacityProperty: true })),
    };
  });

async function expectStep(page: Page, k: number) {
  await page.waitForFunction(n => document.querySelector(`.ob-step.on[data-step="${n}"]`), k);
  await still(page);
  const s = await setupNow(page);
  assert.deepStrictEqual(s.on, [String(k)], `step ${k + 1} alone shows`);
  assert.strictEqual(s.dotOn, k, `the dots mark step ${k + 1}`);
  assert.strictEqual(s.counter, `Step ${k + 1} of ${STEPS}`, 'and say so');
  assert.strictEqual(s.title, s.stepTitle, `the dialog is named by its step's title: ${s.stepTitle}`);
  assert.ok(s.scroll <= 0, `step ${k + 1} fits ${W}×${H}: ${s.scroll} px more than its panel`);
  assert.ok(s.goInView, `step ${k + 1}'s way on is in view`);
  assert.ok(s.focusShown, `focus is on something in sight, not ${s.focus}`);
  return s;
}

// the options a choice offers, by its setting
const optionsOf = (page: Page, where: string): Promise<Record<string, string[]>> =>
  page.evaluate(
    w =>
      Object.fromEntries(
        [...document.querySelectorAll(`${w} [data-seg]`)].map(g => [
          g.getAttribute('data-seg'),
          [...g.querySelectorAll('[data-v]')].map(
            b => `${b.getAttribute('data-v')}: ${b.getAttribute('aria-label') ?? b.textContent}`,
          ),
        ]),
      ),
    where,
  );
// the question each switch asks, by its setting
const switchesOf = (page: Page, where: string) =>
  page.evaluate(
    w =>
      Object.fromEntries(
        [...document.querySelectorAll(`${w} input[data-set]`)].map(i => [
          i.getAttribute('data-set'),
          i.closest('.set-row')?.querySelector('b')?.textContent ?? '',
        ]),
      ),
    where,
  );

async function using(l: Launched, f: (page: Page) => Promise<void>) {
  try {
    await f(l.page);
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// A first run, as a fresh profile meets it: tilt left at its default, and the flag that says setup is done gone again
// after the helper sets it
const fresh = await launch({ settings: { tilt: undefined } });
await using(fresh, async page => {
  await fresh.app.context().addInitScript(() => localStorage.removeItem('fenmyr:onboarded'));
  await size(fresh.app, page);
  await page.reload();
  await page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
  const first = await expectStep(page, 0);
  assert.strictEqual(first.role, 'dialog');
  assert.strictEqual(first.steps, STEPS, 'five steps');
  assert.strictEqual(first.dots, STEPS, 'and five dots');

  // the arrow keys walk every step and stop at the ends, and the dots and counter follow
  await page.fill('#obName', 'Robin');
  await page.locator('#obNext').focus();
  for (let k = 1; k < STEPS; k++) {
    await page.keyboard.press('ArrowRight');
    await expectStep(page, k);
  }
  await page.keyboard.press('ArrowRight');
  await expectStep(page, STEPS - 1);
  for (let k = STEPS - 2; k >= 1; k--) {
    await page.keyboard.press('ArrowLeft');
    await expectStep(page, k);
  }

  // Make it yours asks what Settings asks, in its words. Its theme groups hold fewer rows, each one of Settings' and in its order
  const [mine, theirs] = [await optionsOf(page, '#onboard'), await optionsOf(page, '#settings')];
  for (const [key, options] of Object.entries(mine))
    if (key !== 'null') {
      const all = theirs[key] ?? [],
        fewer = key === 'lightTheme' || key === 'darkTheme',
        offered = fewer ? all.filter(o => options.includes(o)) : all;
      assert.deepStrictEqual(options, offered, `setup's ${key} offers what Settings offers`);
    }
  assert.ok(mine.theme?.includes('system: Match my system'), 'Match my system, as Settings words it');
  assert.strictEqual(mine.lightTheme?.length, 4, 'the Light theme rows');
  assert.strictEqual(mine.darkTheme?.length, 4, 'the Dark theme rows');
  const [asks, settingsAsks] = [await switchesOf(page, '.ob-step[data-step="1"]'), await switchesOf(page, '#settings')];
  for (const [key, words] of Object.entries(asks))
    assert.strictEqual(words, settingsAsks[key], `${key} in Settings' words`);
  assert.ok(!(await page.locator('#onboard [data-set="caelestia"]').isVisible()), 'no Follow Caelestia without it');

  // an arrow in the theme rows moves the choice, not the step
  const lightNow = () => page.locator('#obThemes [data-seg="lightTheme"] [aria-checked="true"]').getAttribute('data-v');
  await page.locator('#obThemes [data-seg="lightTheme"] [aria-checked="true"]').focus();
  await page.keyboard.press('ArrowRight');
  await expectStep(page, 1);
  assert.strictEqual(await lightNow(), 'fog', 'ArrowRight picks the next light theme');
  await page.keyboard.press('ArrowLeft');
  assert.strictEqual(await lightNow(), 'default', 'and ArrowLeft the one before');

  await page.click('#onboard [data-seg="theme"] [data-v="dark"]');
  await page.click('#obThemes [data-v="polar-night"]');
  const classes = await page.evaluate(() => [...document.body.classList]);
  assert.ok(classes.includes('dark') && classes.includes('theme-polar-night'), `Polar Night is on: ${classes}`);
  await expectStep(page, 1);

  // My thinking switches ask in Settings' words too
  await page.locator('#obNext').focus();
  await page.keyboard.press('ArrowRight');
  await expectStep(page, 2);
  for (const [key, words] of Object.entries(await switchesOf(page, '.ob-step[data-step="2"]')))
    assert.strictEqual(words, settingsAsks[key], `${key} in Settings' words`);
  for (let k = 3; k < STEPS; k++) {
    await page.keyboard.press('ArrowRight');
    await expectStep(page, k);
  }

  // the last step: the start row's label starts where a row starts, and the small print names the key for Settings
  const label = await page.evaluate(() => {
    const row = document.getElementById('obFirstRow'),
      b = row?.querySelector('b');
    // where its words start, which a centred block would move right
    const words = document.createRange();
    if (b) words.selectNodeContents(b);
    return row && b ? { row: row.getBoundingClientRect().left, b: words.getBoundingClientRect().left } : null;
  });
  assert.ok(label && Math.abs(label.b - label.row) < 1, `"Start with" lines up with the row: ${JSON.stringify(label)}`);
  assert.match(
    await page.locator('.ob-step.on .ob-small').innerText(),
    /^You can find all of this in Settings \(Ctrl\+,\), the ⚙ next to Fenmyr, including this tour\.$/,
  );

  // Empty takes everything away, wires waiting in Unsorted too
  await page.evaluate(() => {
    const b = window.__fenmyr.board,
      [a, z] = b.tray;
    if (!a || !z) throw new Error('the example has ideas in Unsorted');
    b.trayWires = [{ id: 'tw', a: a.id, b: z.id }];
  });
  await page.click('#obFirst [data-v="empty"]');
  await page.click('#obExplore');
  await page.waitForFunction(() => !document.getElementById('onboard')?.classList.contains('on'));
  const left = await page.evaluate(() => {
    const b = window.__fenmyr.board;
    return { cards: b.cards.length, wires: b.wires.length, tray: b.tray.length, trayWires: b.trayWires?.length ?? 0 };
  });
  assert.deepStrictEqual(left, { cards: 0, wires: 0, tray: 0, trayWires: 0 }, 'Empty leaves an empty board');
  assert.ok(await page.evaluate(() => document.activeElement === document.body), 'focus is back on the board');

  // Settings shows what setup chose, and still has what setup no longer asks, as it was
  await page.keyboard.press('Control+,');
  await page.click('#setTabs [data-tab="appearance"]');
  assert.strictEqual(await page.locator('#themeDark [data-v="polar-night"]').getAttribute('aria-checked'), 'true');
  const kept = await page.evaluate(() => {
    const tab = (sel: string) => document.querySelector(`#settings ${sel}`)?.closest('section')?.dataset.tab;
    const on = (k: string) => document.querySelector(`#settings [data-set="${k}"]`) instanceof HTMLInputElement;
    const checked = (k: string) => {
      const i = document.querySelector(`#settings [data-set="${k}"]`);
      return i instanceof HTMLInputElement && i.checked;
    };
    return {
      tilt: [tab('[data-set="tilt"]'), on('tilt') && checked('tilt')],
      snap: [tab('[data-set="snap"]'), on('snap') && checked('snap')],
      noteColor: [tab('#noteColors'), document.querySelector('#noteColors .on')?.getAttribute('data-nc')],
      inSetup: document.querySelectorAll('#onboard :is([data-set="tilt"], [data-set="snap"], [data-nc])').length,
    };
  });
  assert.deepStrictEqual(
    kept,
    {
      tilt: ['board', DEFAULTS.tilt],
      snap: ['board', DEFAULTS.snap],
      noteColor: ['board', DEFAULTS.noteColor],
      inSetup: 0,
    },
    'note colour, tilt and snap are in Settings at their defaults, and not in setup',
  );
  await page.keyboard.press('Escape');

  // a replay has no first-board choice
  await page.evaluate(() => window.__fenmyr.openSetup());
  await expectStep(page, 0);
  await page.locator('#obNext').focus();
  for (let k = 1; k < STEPS; k++) await page.keyboard.press('ArrowRight');
  await expectStep(page, STEPS - 1);
  assert.ok(!(await page.locator('#obFirstRow').isVisible()), 'a replay shows no start row');

  // Esc is Skip setup, even in the name field, and keeps the name typed
  for (let k = STEPS - 2; k >= 0; k--) await page.keyboard.press('ArrowLeft');
  await expectStep(page, 0);
  await page.fill('#obName', 'Sam');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('onboard')?.classList.contains('on'));
  const name = await page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}').name);
  assert.strictEqual(name, 'Sam', 'Esc keeps the name');
  assert.ok(await page.evaluate(() => document.activeElement === document.body), 'and gives focus back to the board');

  // and from the birthday menus, which keep their other keys to themselves (#685)
  await page.evaluate(() => window.__fenmyr.openSetup());
  await expectStep(page, 0);
  await quiet(page); // setup puts the focus in the name field on a short timer
  await page.locator('#obBdMonth').focus();
  await page.keyboard.press('ArrowRight');
  await expectStep(page, 0);
  // the arrow opens the menu's list, which the page draws, and the focus is on its options
  assert.strictEqual(
    await page.evaluate(() => document.activeElement?.closest('select')?.id),
    'obBdMonth',
    'the birthday menu has focus',
  );
  // Esc in the list closes the list alone, and the next one skips setup
  await page.keyboard.press('Escape');
  await expectStep(page, 0);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('onboard')?.classList.contains('on'));

  // from the keyboard alone: Enter on through every step, Tab round each one, and the tour takes the focus at the end
  await page.evaluate(() => window.__fenmyr.openSetup());
  await expectStep(page, 0);
  await page.waitForFunction(() => document.activeElement?.id === 'obName');
  await page.keyboard.press('Enter');
  for (let k = 1; k < STEPS; k++) {
    const s = await expectStep(page, k);
    assert.strictEqual(s.focus, k < STEPS - 1 ? 'obNext' : 'obTour', `step ${k + 1} keeps the focus on its way on`);
    const way = k < STEPS - 1 ? 'obNext' : 'obTour';
    for (let t = 0; t < 40; t++) {
      // round the panel and back, then on to the step's way on
      if (t >= 20 && (await page.evaluate(id => document.activeElement?.id === id, way))) break;
      await page.keyboard.press(t < 20 && t % 5 === 4 ? 'Shift+Tab' : 'Tab');
      const s = await setupNow(page);
      assert.ok(s.focusShown && s.focus, `Tab stays on what step ${k + 1} shows, not ${s.focus}`);
    }
    assert.strictEqual(await page.evaluate(() => document.activeElement?.id), way, `Tab reaches ${way}`);
    await page.keyboard.press('Enter');
  }
  await page.waitForFunction(() => document.getElementById('coach')?.classList.contains('on'));
  await still(page);
  assert.ok(
    await page.evaluate(() => !!document.getElementById('coachCard')?.contains(document.activeElement)),
    "the tour's card has the focus",
  );
});

// With Caelestia on this computer, its row is in setup, and the step still fits
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-firstrun-cae-'));
fs.mkdirSync(path.join(state, 'caelestia'));
fs.copyFileSync(
  path.join(import.meta.dirname, 'fixtures/caelestia/light.json'),
  path.join(state, 'caelestia/scheme.json'),
);
const cae = await launch({ env: { XDG_STATE_HOME: state } });
await using(cae, async page => {
  await size(cae.app, page);
  await page.waitForFunction(() => document.body.classList.contains('has-caelestia'));
  await page.evaluate(() => window.__fenmyr.openSetup());
  await expectStep(page, 0);
  await page.locator('#obNext').focus();
  await page.keyboard.press('ArrowRight');
  await expectStep(page, 1);
  assert.ok(await page.locator('#onboard [data-set="caelestia"]').isVisible(), 'Follow Caelestia shows');
});
fs.rmSync(state, { recursive: true, force: true });
console.log('FIRST RUN OK');

// Follow Caelestia: with a Caelestia scheme.json present, Settings offers the switch and it's on from the start; the board takes the
// scheme's colors and light/dark mode, and follows a new scheme live. Switched off, your own colors come back. Without Caelestia it isn't shown.
//   node tests/theme.ts

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, type Page } from 'playwright';
import { caelestiaTokens } from '../src/web/settings/caelestia.ts';
import { THEMES } from '../src/web/settings/themes.ts';
import { collectPolicyViolations, HEADLESS } from './support/launch.ts';
import { noOllama } from './support/noOllama.ts';
import { NO_REAL_CLAUDE } from './support/noRealClaude.ts';
import { still } from './support/settled.ts';

const scheme = (mode: string, surface: string, primary: string) => ({
  name: 'dynamic',
  flavour: 'default',
  mode,
  variant: 'tonalspot',
  colours: {
    surface: surface.slice(1),
    surfaceContainer: mode === 'dark' ? '24283b' : 'f3ede2',
    outlineVariant: '777777',
    primary: primary.slice(1),
    onPrimary: 'ffffff',
    onSurface: mode === 'dark' ? 'c0caf5' : '1c1b1f',
    surfaceContainerHighest: mode === 'dark' ? '3b4261' : 'ded5c4',
    yellow: 'f6d39d',
    pink: 'f9b5c7',
    green: 'a6d6a8',
    sky: 'c1e3fd',
    mauve: 'd0c7ef',
    peach: 'ecdfc8',
  },
});
// the Cloudberry fill Follow Caelestia should give a scheme on the Default theme for its mode, worked out the way the app does
const cloudberry = (s: ReturnType<typeof scheme>) => {
  const theme = THEMES.find(t => t.id === `default-${s.mode}`);
  if (!theme) throw new Error('no default theme');
  const colours = Object.fromEntries(Object.entries(s.colours).map(([k, v]) => [k, `#${v}`]));
  return caelestiaTokens({ name: s.name, mode: s.mode === 'light' ? 'light' : 'dark', colours }, theme).cards.butter
    ?.fill;
};
// the way Caelestia saves it: a new file swapped in, not an edit
const put = (dir: string, s: object) => {
  fs.writeFileSync(path.join(dir, 'scheme.json.tmp'), JSON.stringify(s));
  fs.renameSync(path.join(dir, 'scheme.json.tmp'), path.join(dir, 'scheme.json'));
};

async function open(env: Record<string, string>) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-theme-'));
  noOllama(data);
  const app = await electron.launch({
    args: [path.join(import.meta.dirname, '..'), '--no-sandbox', ...HEADLESS],
    env: { ...process.env, ...NO_REAL_CLAUDE, XDG_DATA_HOME: data, HOME: data, ...env },
  });
  const page = await app.firstWindow(),
    errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  collectPolicyViolations(page, errors);
  await page.waitForTimeout(2500);
  await page.getByText('Skip setup').click();
  await page.waitForTimeout(1000);
  await page.keyboard.press('Escape');
  // the theme and Follow Caelestia are on the Appearance tab, which `look` reads whether Settings is open or not
  await page.evaluate(() => document.querySelector<HTMLElement>('#setTabs [data-tab="appearance"]')?.click());
  return { app, page, errors };
}
const look = (page: Page) =>
  page.evaluate(() => {
    const b = getComputedStyle(document.body),
      style = (q: string) => {
        const el = document.querySelector(q);
        return el ? getComputedStyle(el) : null;
      },
      sw = document.querySelector('[data-set="caelestia"]')?.closest('label');
    return {
      dark: document.body.classList.contains('dark'),
      board: b.getPropertyValue('--board').trim(),
      accent: b.getPropertyValue('--pink-deep').trim(),
      panel: b.getPropertyValue('--panel').trim(),
      butter: b.getPropertyValue('--card-butter').trim(),
      swatch: (() => {
        const el = document.querySelector('#noteColors [data-nc="butter"]');
        return el ? getComputedStyle(el).backgroundColor : '';
      })(),
      base: document.getElementById('caeBase')?.textContent ?? '',
      noteHidden: !!document.getElementById('themeNote')?.hidden,
      offered: !!sw && getComputedStyle(sw).display !== 'none',
      home: style('#homeBtn')?.backgroundColor,
      kind: b.getPropertyValue('--surface-kind').trim(),
      // the ring is a 1.5 px line round the row, which Clear and Lantern's rows wear under Caelestia; a raised look's lit row has the
      // lifted shadow of its own, as it has without Caelestia, and no ring
      rowOnRing: /0px 0px 0px 1\.5px/.test(style('.board-row.on')?.boxShadow ?? ''),
      rowOnLifted: (() => {
        const probe = document.createElement('i');
        probe.style.boxShadow = 'var(--raised-shadow-sm)';
        document.body.append(probe);
        const lifted = getComputedStyle(probe).boxShadow;
        probe.remove();
        return lifted !== 'none' && style('.board-row.on')?.boxShadow === lifted;
      })(),
    };
  });
const settle = () => new Promise(r => setTimeout(r, 800));
// the Follow Caelestia switch in Settings, flipped the way a click would
const follow = (page: Page, on: boolean) =>
  page.evaluate(on => {
    const t = document.querySelector('[data-set="caelestia"]');
    if (!(t instanceof HTMLInputElement)) throw new Error('no Follow Caelestia switch');
    t.checked = on;
    t.onchange?.(new Event('change'));
  }, on);

(async () => {
  // no Caelestia: nothing offered
  const first = await open({ XDG_STATE_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-state-')) });
  const without = await look(first.page),
    errors1 = first.errors;
  await first.app.close();
  // Caelestia, dark
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-state-')),
    dir = path.join(state, 'caelestia');
  fs.mkdirSync(dir);
  const darkScheme = scheme('dark', '#1a1b26', '#bb9af7'),
    lightScheme = scheme('light', '#fdf8f0', '#2e7d32');
  put(dir, darkScheme);
  const { app, page, errors } = await open({ XDG_STATE_HOME: state });
  const on = await look(page); // on from the start
  await follow(page, false);
  await settle();
  const before = await look(page); // switched off: your own colors
  await follow(page, true);
  await settle();
  put(dir, lightScheme);
  await settle(); // a new wallpaper
  const live = await look(page);
  // a solid theme keeps the ring that the scheme's rule gives the open board's row, which a raised theme draws itself
  const pick = (id: string, theme: string) =>
    page.evaluate(
      ([group, v]) => document.querySelector<HTMLElement>(`${group} [data-v="${v}"]`)?.click(),
      [id, theme],
    );
  await pick('#themeLight', 'clear');
  await still(page);
  const solid = await look(page);
  await pick('#themeLight', 'default');
  await still(page);
  await follow(page, false);
  await settle();
  const off = await look(page);
  await app.close();
  const r = { without, errors1, on, before, live, solid, off, errors };
  console.log(JSON.stringify(r, null, 1));
  const ok =
    !r.without.offered &&
    r.before.offered &&
    r.before.board !== '#1a1b26' &&
    r.on.dark &&
    r.on.home !== r.off.home &&
    // Default is raised, so the open board's row is the lifted pill it is without Caelestia, on the scheme's colours, and has no ring
    r.on.kind === 'raised' &&
    r.on.rowOnLifted &&
    !r.on.rowOnRing &&
    r.off.rowOnLifted &&
    !r.off.rowOnRing &&
    r.solid.kind === 'solid' &&
    r.solid.rowOnRing &&
    !r.solid.rowOnLifted &&
    r.on.board === '#1a1b26' &&
    // the cards follow the scheme too, the swatches show them, and the row names the theme they sit on
    r.on.butter === cloudberry(darkScheme) &&
    r.on.butter !== r.off.butter &&
    r.live.butter === cloudberry(lightScheme) &&
    ['#ffe3bd', '#e0bd8c'].includes(r.off.butter) &&
    r.on.swatch !== r.off.swatch &&
    r.on.base === 'Based on Default.' &&
    r.on.noteHidden &&
    r.on.accent === '#bb9af7' &&
    r.on.panel === '#24283b' &&
    !r.live.dark &&
    r.live.board === '#fdf8f0' &&
    r.live.accent === '#2e7d32' &&
    r.off.board !== '#fdf8f0' &&
    r.off.accent !== '#2e7d32' &&
    !r.errors.length &&
    !r.errors1.length;
  console.log(ok ? 'THEME OK' : 'THEME FAILED');
  process.exit(ok ? 0 : 1);
})().catch(e => {
  console.error(e);
  process.exit(1);
});

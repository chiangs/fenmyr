// The visual check's groups: each is one launch of the app with its settings, board and window, and the states shot in it
// in order. A part of the check (--shard i/n in tools/visual-diff.ts) takes whole groups, so it never splits a launch.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { richNotes } from '../tests/fixtures/boards.ts';
import { settle } from '../tests/support/launch.ts';
import { split } from './test-parts.ts';
import { CARD_GROUPS } from './visual-cards.ts';
import { CHANNEL_GROUPS } from './visual-channels.ts';
import { CHART_GROUPS } from './visual-chart.ts';
import { CLASH_GROUPS } from './visual-clash.ts';
import { DOC_GROUPS } from './visual-docs.ts';
import { GUIDES_GROUPS } from './visual-guides.ts';
import { HOME_EMPTY_GROUPS } from './visual-homeempty.ts';
import { LEAVE_GROUPS } from './visual-leave.ts';
import { LINK_GROUPS } from './visual-link.ts';
import { MODEL_GROUPS } from './visual-model.ts';
import { type Group, MYRA_GROUPS, type Step } from './visual-myra.ts';
import { NEW_PROJECT_GROUPS } from './visual-newproject.ts';
import { ONBOARDING_GROUPS } from './visual-onboarding.ts';
import { PANELS_GROUPS } from './visual-panels.ts';
import { PROCESS_GROUPS } from './visual-process.ts';
import { PROJECT_GROUPS } from './visual-project.ts';
import { PROTO_GROUPS } from './visual-proto.ts';
import { PROTO_NEEDS_GROUPS } from './visual-protoNeeds.ts';
import { RAIL_GROUPS } from './visual-rails.ts';
import { RECORDING_GROUPS } from './visual-recording.ts';
import { SKETCH_GROUPS } from './visual-sketch.ts';
import { TOO_BIG_GROUPS } from './visual-tooBig.ts';
import { TOOL_GROUPS } from './visual-tools.ts';
import { WHISPER_GROUPS } from './visual-whisper.ts';
import { WIREFRAME_GROUPS } from './visual-wireframe.ts';
import { WIRE_GROUPS } from './visual-wires.ts';

const TABS = ['general', 'appearance', 'layout', 'board', 'myra', 'connections', 'about'];

const center = async (page: Page, sel: string) => {
  const r = await page.locator(sel).first().boundingBox();
  if (!r) throw new Error(`${sel} is not on screen`);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
const select =
  (ids: string[]): Step =>
  async page => {
    await page.evaluate(x => window.__fenmyr.selectOnly(x), ids);
  };
const keys =
  (...k: string[]): Step =>
  async page => {
    for (const key of k) {
      await page.keyboard.press(key);
      await settle(page, 500);
    }
  };

const board: [string, Step][] = [
  ['board', async () => {}],
  ['select-note', select(['note'])],
  ['select-shape', select(['shape'])],
  ['select-several', select(['note', 'todo', 'swatch'])],
  [
    'card-menu',
    async page => {
      const p = await center(page, '#cards [data-id="note"]');
      await page.mouse.click(p.x, p.y, { button: 'right' });
    },
  ],
  // card-menu leaves the pointer on the note, and zooming would slide a selection bar button under it, hovered or not
  // depending on when the browser next checks; the window's bottom-right corner has nothing a zoom can move there
  [
    'zoom-in',
    async page => {
      const corner = await page.evaluate(() => ({ x: innerWidth - 1, y: innerHeight - 1 }));
      await page.mouse.move(corner.x, corner.y);
      await keys('Control+0', 'Control+=', 'Control+=', 'Control+=')(page);
    },
  ],
  ['zoom-out', keys('Control+0', 'Control+-', 'Control+-', 'Control+-')],
  [
    'home',
    async page => {
      await page.click('#homeBtn');
    },
  ],
  // Home covers the board but not the left box: the open board's row, its menu, and the dialog that Export as zip opens
  [
    'export-dialog',
    async page => {
      await page.locator('#boards .board-row.on').first().click({ button: 'right' });
      // a reference without the entry only has the menu open
      const entry = page.locator('#rowMenu [data-m="zipOut"]');
      if (await entry.count()) await entry.click();
    },
  ],
];
// each new theme: the board, a selected card, Myra's chat open, and Settings with the picker
const themeGroup = (name: string, mode: 'light' | 'dark'): Group => ({
  settings: { theme: mode, [mode === 'dark' ? 'darkTheme' : 'lightTheme']: name },
  states: [
    ['board', async () => {}],
    ['select-note', select(['note'])],
    [
      'chat',
      async page => {
        await page.click('#mPill');
      },
    ],
    [
      'settings',
      async page => {
        await page.click('#gearBtn');
        // the theme picker, which is what a theme's own Settings state is for, is on the Appearance tab; the reference may not have it yet
        const tab = page.locator('#setTabs [data-tab="appearance"]');
        if (await tab.count()) await tab.click();
      },
    ],
  ],
});
const localServer: Step = async page => {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="myra"]');
  const row = page.locator('#localAddress');
  if (!(await row.count())) return;
  await page.locator('#localSays', { hasText: 'Not answering' }).waitFor();
  await row.evaluate(el => el.closest('section')?.scrollIntoView({ block: 'center' }));
};
// Follow Caelestia on: the dark scheme from the tests' fixtures, where the app looks for it
const caelestiaState = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-visual-cae-'));
fs.mkdirSync(path.join(caelestiaState, 'caelestia'));
fs.copyFileSync(
  path.join(import.meta.dirname, '../tests/fixtures/caelestia/dark.json'),
  path.join(caelestiaState, 'caelestia', 'scheme.json'),
);
// Settings open with the search field focused and these words in it; the reference may have neither yet
const searchFor =
  (words: string): Step =>
  async page => {
    if (!(await page.locator('#settings.on').count())) await page.click('#gearBtn');
    const field = page.locator('#setSearch');
    if (!(await field.count())) return;
    await field.focus();
    await field.fill(words);
  };
export const GROUPS: Record<string, Group> = {
  light: { states: board },
  ...PROTO_GROUPS,
  ...PROJECT_GROUPS,
  dark: { settings: { theme: 'dark' }, states: board.slice(0, 3) },
  midsummer: themeGroup('midsummer', 'light'),
  clear: themeGroup('clear', 'light'),
  'polar-night': themeGroup('polar-night', 'dark'),
  lantern: themeGroup('lantern', 'dark'),
  fog: themeGroup('fog', 'light'),
  'fog-dark': themeGroup('fog', 'dark'),
  'cranberry-cream': themeGroup('cranberry-cream', 'light'),
  'cranberry-jam': themeGroup('cranberry-jam', 'light'),
  'cranberry-jam-dark': themeGroup('cranberry-jam', 'dark'),
  'pool-light': themeGroup('pool', 'light'),
  smooth: { ...themeGroup('pool', 'light'), settings: { theme: 'light', lightTheme: 'pool', matte: false } },
  moss: themeGroup('moss', 'dark'),
  pool: themeGroup('pool', 'dark'),
  caelestia: {
    ...themeGroup('default', 'dark'),
    settings: { caelestia: true },
    env: { XDG_STATE_HOME: caelestiaState },
  },
  phone: { phone: true, states: [['board', async () => {}]] },
  rich: {
    board: richNotes,
    states: [
      ['notes', async () => {}],
      ['select', select(['rn-list'])],
    ],
  },
  modes: {
    states: [
      [
        'drawing',
        async page => {
          // a field on this board holds focus at start, and would take the P
          await page.evaluate(() =>
            document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null,
          );
          await page.keyboard.press('p');
        },
      ],
      [
        'find',
        async page => {
          await page.keyboard.press('Escape');
          await page.keyboard.press('Control+f');
          await page.keyboard.type('a');
          await page.keyboard.press('Enter');
          await page.waitForSelector('#findBar:not([hidden])');
        },
      ],
      [
        'find-chat',
        async page => {
          await page.click('#mPill');
        },
      ],
    ],
  },
  settings: {
    states: TABS.map(t => [
      t,
      async page => {
        if (!(await page.locator('#settings.on').count())) await page.click('#gearBtn');
        // a tab the reference doesn't have yet leaves Settings on General
        const tab = page.locator(`#setTabs [data-tab="${t}"]`);
        if (await tab.count()) await tab.click();
      },
    ]),
  },
  // the search field open in the title row, then its results and nothing found, in light, dark and Clear
  'settings-search': {
    states: [
      ['open', searchFor('')],
      ['results', searchFor('colour')],
      ['none', searchFor('zzz')],
    ],
  },
  // the Ollama server's row, which settings-myra shows in light; a reference without it shows the top of the tab
  'settings-local-dark': { settings: { theme: 'dark' }, states: [['row', localServer]] },
  'settings-search-dark': { settings: { theme: 'dark' }, states: [['results', searchFor('colour')]] },
  'settings-search-clear': {
    settings: { theme: 'light', lightTheme: 'clear' },
    states: [['results', searchFor('myra')]],
  },
  ...MYRA_GROUPS,
  ...MODEL_GROUPS,
  ...WIREFRAME_GROUPS,
  ...CHANNEL_GROUPS,
  ...NEW_PROJECT_GROUPS,
  ...ONBOARDING_GROUPS,
  ...HOME_EMPTY_GROUPS,
  ...GUIDES_GROUPS,
  ...PROTO_NEEDS_GROUPS,
  ...PROCESS_GROUPS,
  ...RECORDING_GROUPS,
  ...DOC_GROUPS,
  ...WIRE_GROUPS,
  ...CHART_GROUPS,
  ...SKETCH_GROUPS,
  ...TOOL_GROUPS,
  ...WHISPER_GROUPS,
  ...CLASH_GROUPS,
  ...PANELS_GROUPS,
  ...RAIL_GROUPS,
  ...CARD_GROUPS,
  ...TOO_BIG_GROUPS,
  ...LINK_GROUPS,
  ...LEAVE_GROUPS,
};

export const shotFile = (group: string, state: string) => `${group === 'light' ? '' : `${group}-`}${state}.png`;

// What a group costs one side, in seconds: a launch, each state, opening a prototype board, and a copy of the app as
// another version. Fitted by least squares to the seconds each group took in a full local run (the `shot` lines): launches
// are over half the time, so the count of states alone splits less evenly (parts 4% over the mean, against 1%).
const LAUNCH_S = 2.8;
const STATE_S = 0.75;
const PROTO_S = 1.7;
const COPY_S = 2.4;
const cost = (g: Group) => LAUNCH_S + STATE_S * g.states.length + (g.proto ? PROTO_S : 0) + (g.version ? COPY_S : 0);

// Part i of n ("2/3"): whole groups, longest first, each to the part with the fewest seconds so far
export function partOf(shard: string) {
  const m = /^(\d+)\/(\d+)$/.exec(shard);
  const index = Number(m?.[1]),
    count = Number(m?.[2]);
  if (!m || count < 1 || index < 1 || index > count)
    throw new Error(`--shard takes i/n with 1 <= i <= n, not ${shard}`);
  const seconds = Object.fromEntries(Object.entries(GROUPS).map(([n, g]) => [n, cost(g)]));
  const part = split(Object.keys(GROUPS), count, 1, seconds)[index - 1];
  if (!part) throw new Error(`no part ${shard}`);
  return part;
}

// What Settings' search reads off the panel (src/web/settings/settingsIndex.ts), in the app. The rows are read from the
// page here too, tab by tab and as a person sees them, so a row added to the markup is held to being found the same day.
// Nothing in the app calls the reader yet, so it is bundled and put on the page.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import type { Page } from 'playwright';
import type { IndexedSetting, readSettingIndex } from '../src/web/settings/settingsIndex.ts';
import { matchSettings, type SettingEntry } from '../src/web/settings/settingsMatch.ts';
import { checks } from './support/checks.ts';
import { launch, ROOT } from './support/launch.ts';

declare global {
  interface Window {
    __readSettingIndex: typeof readSettingIndex;
  }
}

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const bundle = await build({
  stdin: {
    contents:
      "import { readSettingIndex } from './src/web/settings/settingsIndex.ts'; window.__readSettingIndex = readSettingIndex;",
    resolveDir: ROOT,
    loader: 'ts',
  },
  bundle: true,
  format: 'iife',
  write: false,
  logLevel: 'silent',
});
const code = bundle.outputFiles[0]?.text ?? '';

type Read = Pick<IndexedSetting, 'entry' | 'value' | 'keys'> & { elId: string };

// The keys are read a turn after the list is made, as a list drawn from it would be: on Linux the app rewrites ⌘ into
// Ctrl just after the words reach the page.
const read = (page: Page): Promise<Read[]> =>
  page.evaluate(async () => {
    const list = window.__readSettingIndex();
    await null;
    return list.map(({ entry, el, value, keys }) => ({ entry, value, keys, elId: el.id }));
  });

const entries = (list: Read[]): SettingEntry[] => list.map(s => s.entry);
const named = (list: Read[], name: string) => list.find(s => s.entry.name === name);
const firstFor = (list: Read[], query: string) => matchSettings(query, entries(list))[0]?.hits[0]?.entry.name;
const hitsFor = (list: Read[], query: string) =>
  matchSettings(query, entries(list)).flatMap(g => g.hits.map(h => h.entry.name));

// a section that holds no row is found only by its own words
const NO_WORDS: Record<string, string> = {
  'about/set-maker': 'a signature, not a setting',
};

// one query from the everyday words of each row that has them, and the setting it has to find
const EVERYDAY: [query: string, name: string][] = [
  ['night', 'Theme'],
  ['see-through', 'Panels'],
  ['wallpaper', 'Colours'],
  ['duotone', 'Icon style'],
  ['minimise', 'Window buttons'],
  ['typeface', 'Default font'],
  ['shadow', 'Card style'],
  ['crosses', 'Grid shape'],
  ['spacing', 'Grid size'],
  ['pointer', 'Cursor'],
  ['cursor', 'Name tag'],
  ['align', 'Snap to the grid'],
  ['crooked', 'Loose, tilted cards'],
  ['reduce', 'Moving stamps and wiggles'],
  ['bigger', 'Icon size'],
  ['reorder', 'Your tools'],
  ['recording', 'Microphone'],
  ['webcam', 'Camera'],
  ['age', 'Birthday'],
  ['hotkeys', 'Keyboard shortcuts'],
  ['upgrade', 'Updates'],
  ['onboarding', 'New here, or need a refresher?'],
  ['demo', 'New here, or need a refresher?'],
  ['bug report', 'Tell me what you think'],
  ['legal', 'Open-source licences'],
  ['sidebar', 'Left side as a rail'],
  ['collapse', 'Left side as a rail'],
  ['toolbar rail', 'Right side as a rail'],
  ['tray', 'Unsorted'],
  ['artificial intelligence', "Myra's thinking (AI)"],
  ['internet', 'Let Myra search the web'],
  ['mascot', 'How lively she is'],
  ['hide', 'How lively she is'],
  ['history', 'Saved chats'],
  ['tokens', 'Claude usage'],
  ['repository', 'Git and GitHub'],
  ['markdown', 'Obsidian vaults'],
];

const c = checks();
const l = await launch({ boards: [board], open: 'b' });
try {
  const { page } = l;
  await page.evaluate(code);

  // before Settings has ever been opened, so the shortcuts are not drawn yet
  const first = await read(page);

  await c.check('the keyboard shortcuts are there before the Board tab has been opened', async () => {
    const shortcuts = first.filter(s => s.entry.shortcut);
    const undo = shortcuts.find(s => s.entry.name === 'Undo');
    assert.strictEqual(undo?.keys, 'Ctrl+Z');
    assert.strictEqual(undo?.entry.tab, 'board');
  });

  await page.click('#gearBtn');
  const tabs = await page.$$eval('#setTabs [data-tab]', bs => bs.map(b => b.getAttribute('data-tab') ?? ''));

  await c.check('every row and section a person can see is found by its own name', async () => {
    let seen = 0;
    for (const tab of tabs) {
      await page.click(`#setTabs [data-tab="${tab}"]`);
      const shown = await page.$$eval(`#settings section[data-tab="${tab}"]`, sections => {
        const nameOf = (b: Element) =>
          [...b.childNodes]
            .filter(n => !(n instanceof Element && n.localName === 'kbd'))
            .map(n => n.textContent ?? '')
            .join('')
            .trim();
        return sections.flatMap(section => {
          const own = section.hasAttribute('data-find') ? [section.querySelector('h3, b')] : [];
          const rows = [...section.querySelectorAll('.set-row, .tp-grp')].map(row => row.querySelector('b'));
          return [...own, ...rows].flatMap(b => (b?.checkVisibility() ? [nameOf(b)] : []));
        });
      });
      const list = await read(page);
      for (const name of shown) {
        seen++;
        const group = matchSettings(name, entries(list)).find(g => !g.shortcuts && g.tab === tab);
        const top = group?.hits[0]?.entry.name ?? '';
        assert(top.toLowerCase().startsWith(name.toLowerCase()), `${tab}: typing "${name}" puts "${top}" first`);
        assert(
          group?.hits.some(h => h.entry.name === name),
          `${tab}: typing "${name}" does not find it`,
        );
      }
    }
    assert(seen > 30, `only ${seen} rows were looked for`);
  });

  await c.check('every shortcut on the Board tab is found by what it does', async () => {
    await page.click('#setTabs [data-tab="board"]');
    const shown = await page.$$eval('#setKeys .sk-row > span:first-child', spans =>
      spans.map(s => s.textContent ?? ''),
    );
    const list = await read(page);
    assert.strictEqual(list.filter(s => s.entry.shortcut).length, shown.length);
    for (const does of shown) {
      const group = matchSettings(does, entries(list)).find(g => g.shortcuts);
      assert(
        group?.hits.some(h => h.entry.name === does),
        `typing "${does}" does not find the shortcut`,
      );
    }
  });

  await c.check('a section with no rows has everyday words, or a reason not to', async () => {
    const bare = await page.$$eval('#settings .set-body section[data-tab]', sections =>
      sections
        .filter(s => !s.hasAttribute('data-find') && !s.querySelector('.set-row b, .tp-grp b'))
        .map(
          s =>
            `${s.getAttribute('data-tab')}/${s.querySelector('h3')?.textContent ?? [...s.classList].filter(n => n !== 'tab-off').at(-1)}`,
        ),
    );
    assert.deepStrictEqual(
      bare.filter(key => !Object.hasOwn(NO_WORDS, key)),
      [],
    );
  });

  await c.check('everyday words find their rows', async () => {
    const list = await read(page);
    for (const [query, name] of EVERYDAY) assert(hitsFor(list, query).includes(name), `"${query}" finds ${name}`);
    assert.strictEqual(firstFor(list, 'dark mode'), 'Theme');
    assert.strictEqual(firstFor(list, 'motion'), 'Moving stamps and wiggles');
    assert.strictEqual(firstFor(list, 'transcribe'), 'whisper.cpp');
  });

  await c.check('each theme finds the picker it is in', async () => {
    const pickers = await page.$$eval('#themePick .tp-grp', groups =>
      groups.map(g => ({
        picker: g.querySelector('b')?.textContent ?? '',
        themes: [...g.querySelectorAll('.tp-name')].map(n => n.childNodes[0]?.textContent ?? ''),
      })),
    );
    const list = await read(page);
    for (const { picker, themes } of pickers) {
      assert(themes.length > 1, `${picker} has its themes drawn`);
      for (const theme of themes) assert(hitsFor(list, theme).includes(picker), `"${theme}" finds ${picker}`);
    }
  });

  await c.check('ids are unique and the same from one read to the next, and reading leaves the tab alone', async () => {
    await page.click('#setTabs [data-tab="general"]');
    const ids = (await read(page)).map(s => s.entry.id);
    assert.strictEqual(new Set(ids).size, ids.length);
    assert.deepStrictEqual(
      (await read(page)).map(s => s.entry.id),
      ids,
    );
    assert.strictEqual(await page.locator('#setName').isVisible(), true);
    assert.strictEqual(await page.locator('#themePick').isVisible(), false);
  });

  await c.check('a value and a key read back right after they change', async () => {
    await page.click('#setTabs [data-tab="board"]');
    const before = named(await read(page), 'Snap to the grid')?.value;
    await page.click('#settings [data-set="snap"]');
    const after = named(await read(page), 'Snap to the grid')?.value;
    assert.deepStrictEqual([before, after].toSorted(), ['Off', 'On']);

    await page.click('#setTabs [data-tab="appearance"]');
    assert.strictEqual(named(await read(page), 'Icon style')?.value, 'Regular');
    await page.click('#settings [data-seg="iconStyle"] [data-v="duotone"]');
    assert.strictEqual(named(await read(page), 'Icon style')?.value, 'Duotone');
    assert.strictEqual(named(await read(page), 'Theme')?.keys, 'Alt+D');
    await page.evaluate(() => {
      const key = document.getElementById('themeKey');
      if (key) key.textContent = 'Alt+J';
    });
    assert.strictEqual(named(await read(page), 'Theme')?.keys, 'Alt+J');
    assert.strictEqual(named(await read(page), 'Default font')?.value, '');
  });

  await c.check('what the theme in use does not offer is left out, and comes back', async () => {
    await page.click('#setTabs [data-tab="appearance"]');
    const has = async (name: string) => !!named(await read(page), name);
    assert.strictEqual(await has('Colour names'), false, 'Default has no Accessibility section');
    assert.strictEqual(await has('Card style'), true);
    await page.click('#settings [data-seg="theme"] [data-v="light"]');
    await page.click('#themeLight [data-v="clear"]');
    assert.strictEqual(await has('Colour names'), true, 'Clear has the Accessibility section');
    assert.strictEqual(await has('Card style'), false, 'and hides the Card style row');
    await page.click('#themeLight [data-v="default"]');
    assert.strictEqual(await has('Colour names'), false);
    assert.strictEqual(await has('Card style'), true);
  });

  await c.check('a row that is never shown, or has no name, is left out', async () => {
    const list = await read(page);
    assert.strictEqual(named(list, 'Cursor colour'), undefined);
    assert.strictEqual(
      list.some(s => s.elId === 'skipNote'),
      false,
    );
    assert.strictEqual(named(list, 'Follow Caelestia'), undefined, 'there is no Caelestia here');
  });
} finally {
  await l.close();
}

const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-find-cae-'));
fs.mkdirSync(path.join(state, 'caelestia'));
fs.copyFileSync(path.join(ROOT, 'tests/fixtures/caelestia/dark.json'), path.join(state, 'caelestia/scheme.json'));
const cae = await launch({ boards: [board], open: 'b', env: { XDG_STATE_HOME: state } });
try {
  await c.check('Follow Caelestia is there where there is Caelestia', async () => {
    await cae.page.waitForFunction(() => document.body.classList.contains('has-caelestia'));
    await cae.page.evaluate(code);
    assert.strictEqual(named(await read(cae.page), 'Follow Caelestia')?.value, 'Off');
  });
} finally {
  await cae.close();
  fs.rmSync(state, { recursive: true, force: true });
}

c.done();
console.log('SETTINGS INDEX OK');

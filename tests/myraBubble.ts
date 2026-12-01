// Her bubbles always wear her chosen colour: her light shade in every theme, light and dark, with Follow Caelestia on and
// with calmest on, in the chat (floating, joined and docked on a prototype board) and by the dock. Her text and
// everything inside the bubble read on it at the theme's contrast target, and in a light theme your bubble stays apart
// from hers. Picking another colour repaints a shown bubble with no reload.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { MYRA_COLORS } from '../src/web/settings/settings.ts';
import { THEMES } from '../src/web/settings/themes.ts';
import { apart, contrast } from '../src/web/ui/color.ts';
import { installBubbleProbe, type Snap } from './support/bubbleProbe.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';

const COLOURS = Object.keys(MYRA_COLORS);
const CALMS = ['lively', 'calmest'];
const NEED = { aa: 4.5, aaa: 7 } as const;
const DOTS = 3;
const APART = 0.025;

const note = { id: 'n1', type: 'note', x: 40, y: 40, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' };
const board = { id: 'b', name: 'Ideas', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };
const read = (rel: string, title: string) => ({
  vault: 'Notes',
  vaultId: 'v1',
  rel,
  title,
  tags: [],
  props: undefined,
  excerpt: title,
  text: title,
});
const USED = [read('Reading/Cloudberries.md', 'Cloudberries')];
// a line with a code span, what she changed, what she read, a reply button with a ghost beside it, and a next step
const REPLY = {
  say: 'In my words, with `code` inside.',
  edit: [{ id: 'n1', body: 'New words' }],
  confirm: 'Make a list',
  vaultNotes: [{ vault: 'Notes', path: 'Reading/Cloudberries.md' }],
  pages: [{ url: 'https://example.com/planning', title: 'Planning in phases' }],
  next: ['Group them'],
};
const apply = (page: Page) =>
  page.evaluate(([r, used]) => window.__fenmyr.applyMyra(r, 'q', { asked: true, used, web: true }), [
    REPLY,
    USED,
  ] as const);

const lowest = new Map<string, { ratio: number; where: string }>();
const checkSnaps = (snaps: Snap[], look: string, need: number, light: boolean) => {
  assert.ok(snaps.length > 0, `${look}: nothing was measured`);
  for (const s of snaps) {
    const where = `${look}, ${s.colour}, ${s.calm}`;
    assert.strictEqual(s.bubble, s.light, `${where}: her bubble wears --myra-light (${s.light})`);
    for (const r of s.rows) {
      const ratio = contrast(r.fg, r.bg),
        key = `${r.kind === 'dots' ? 'dots' : r.what.replace(/ ".*$/, '')}`,
        was = lowest.get(key);
      if (!was || ratio < was.ratio) lowest.set(key, { ratio, where });
      assert.ok(
        ratio >= (r.kind === 'dots' ? DOTS : need),
        `${where}: ${r.what} is ${ratio.toFixed(2)}:1 (${r.fg} on ${r.bg}), needs ${r.kind === 'dots' ? DOTS : need}`,
      );
    }
    if (light && s.yours)
      assert.ok(
        apart(s.light, s.yours, 'typical') >= APART,
        `${where}: yours (${s.yours}) is ${apart(s.light, s.yours, 'typical').toFixed(3)} from hers (${s.light}), needs ${APART}`,
      );
  }
};

const LOOKS = [
  ['default-light', 'light', 'default'],
  ['default-dark', 'dark', 'default'],
  ['midsummer-light', 'light', 'midsummer'],
  ['clear-light', 'light', 'clear'],
  ['polar-night-dark', 'dark', 'polar-night'],
  ['lantern-dark', 'dark', 'lantern'],
] as const;
const targetOf = (id: string) => {
  const t = THEMES.find(x => x.id === id);
  assert.ok(t, id);
  return NEED[t.target];
};
const setLook = async (page: Page, mode: 'light' | 'dark', theme: string) => {
  await page.evaluate(
    ([mode, theme]) => {
      document.querySelector<HTMLElement>(`[data-seg="theme"] [data-v="${mode}"]`)?.click();
      document.querySelector<HTMLElement>(`#theme${mode === 'dark' ? 'Dark' : 'Light'} [data-v="${theme}"]`)?.click();
    },
    [mode, theme] as const,
  );
  await still(page);
};
const stubAsk = (page: Page) =>
  page.evaluate(() => {
    window.Fenmyr.ask = async () => JSON.stringify({ say: 'Sure.' });
  });
const chat = async (page: Page, open: boolean) => {
  const now = await page.evaluate(() => !!document.getElementById('myra')?.classList.contains('chat'));
  if (now !== open) await page.click(open ? '#mPill' : '#mcClose');
  await page.waitForFunction(o => !!document.getElementById('myra')?.classList.contains('chat') === o, open);
  await still(page);
};
const yoursToo = async (page: Page) => {
  await page.fill('#mcInput', 'A question from me');
  await page.press('#mcInput', 'Control+Enter');
  await page.waitForFunction(() => document.querySelectorAll('#mcList .mc-msg.me').length === 1);
  await still(page);
};

const l = await launch({ boards: [board], open: 'b', settings: { theme: 'light' }, claude: true });
const { page } = l;
try {
  await installPaint(page);
  await installBubbleProbe(page);
  await stubAsk(page);
  await chat(page, true);
  await apply(page);
  await yoursToo(page);
  await page.waitForFunction(() => document.querySelector('#mcList .m-sources .m-link'));

  for (const [id, mode, theme] of LOOKS) {
    await setLook(page, mode, theme);
    const need = targetOf(id),
      measure = (scope: 'chat' | 'dock') =>
        page.evaluate(([s, c, k]) => window.__bubble.measure(s, c, k), [scope, COLOURS, CALMS] as const);
    checkSnaps(await measure('chat'), `${id} chat`, need, mode === 'light');
    // by the dock: with the chat shut, her line shows in the bubble over her button
    await chat(page, false);
    await apply(page);
    await page.waitForFunction(() => document.getElementById('mBubble')?.classList.contains('on'));
    await still(page);
    const dock = await measure('dock');
    assert.ok(
      dock.every(s => s.rows.some(r => r.what.startsWith('small'))),
      `${id}: the dock bubble has its small header`,
    );
    checkSnaps(dock, `${id} dock`, need, false);
    await chat(page, true);
  }

  // the chat floats clear of her box (wide) when find's bar is up, and joins her box otherwise
  const place = () => page.evaluate(() => document.getElementById('mChat')?.dataset.place);
  assert.strictEqual(await place(), 'joined', 'the chat joins her box');
  await setLook(page, 'light', 'default');
  checkSnaps(
    await page.evaluate(([c, k]) => window.__bubble.measure('chat', c, k), [COLOURS, CALMS] as const),
    'joined chat',
    NEED.aa,
    true,
  );
  await page.keyboard.press('Control+f');
  await page.keyboard.type('a');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('findBar')?.checkVisibility());
  await page.waitForFunction(() => document.getElementById('mChat')?.dataset.place === 'wide');
  await still(page);
  checkSnaps(
    await page.evaluate(([c, k]) => window.__bubble.measure('chat', c, k), [COLOURS, CALMS] as const),
    'floating chat',
    NEED.aa,
    true,
  );
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('findBar')?.checkVisibility());
  await still(page);

  // picking another colour repaints a shown bubble and a kept message, with no reload
  await setLook(page, 'light', 'default');
  await page.evaluate(() => document.querySelector<HTMLElement>('#myraColors [data-mc="golden"]')?.click());
  await chat(page, false);
  await apply(page);
  await page.waitForFunction(() => document.getElementById('mBubble')?.classList.contains('on'));
  const backgrounds = () =>
    page.evaluate(() => {
      const paint = (el: Element | null) => (el ? window.__paint(getComputedStyle(el).backgroundColor).join() : '');
      return {
        bubble: paint(document.getElementById('mBubble')),
        message: paint(
          [...document.querySelectorAll('#mcList .mc-msg.myra')].find(m =>
            (m.textContent ?? '').includes('In my words'),
          ) ?? null,
        ),
        light: window.__paint(getComputedStyle(document.body).getPropertyValue('--myra-light')).join(),
        on: !!document.getElementById('mBubble')?.classList.contains('on'),
      };
    });
  const before = await backgrounds();
  assert.ok(before.on, 'her bubble is shown');
  assert.deepStrictEqual([before.bubble, before.message], [before.light, before.light], 'both wear her shade');
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="myra"]');
  await still(page);
  await page.click('#myraColors [data-mc="frost"]');
  await still(page);
  const after = await backgrounds();
  assert.notStrictEqual(after.light, before.light, 'her shade changed');
  assert.deepStrictEqual(
    [after.bubble, after.message],
    [after.light, after.light],
    'and both bubbles changed with it, with no reload',
  );
  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
}

// Follow Caelestia on, in a light look and a dark look: the scheme's colours are on the page, her bubble is still her shade
const scheme = (name: string) => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-bubble-cae-'));
  fs.mkdirSync(path.join(state, 'caelestia'));
  fs.copyFileSync(
    path.join(import.meta.dirname, 'fixtures/caelestia', `${name}.json`),
    path.join(state, 'caelestia/scheme.json'),
  );
  return state;
};
for (const [id, mode, theme, file] of [
  ['clear-light', 'light', 'clear', 'light'],
  ['polar-night-dark', 'dark', 'polar-night', 'dark'],
] as const) {
  const state = scheme(file);
  const c = await launch({
    boards: [board],
    open: 'b',
    settings: { theme: mode, caelestia: true, ...(mode === 'dark' ? { darkTheme: theme } : { lightTheme: theme }) },
    claude: true,
    env: { XDG_STATE_HOME: state },
  });
  try {
    await installPaint(c.page);
    await installBubbleProbe(c.page);
    await stubAsk(c.page);
    await c.page.waitForFunction(() => document.body.classList.contains('following-caelestia'));
    await chat(c.page, true);
    await apply(c.page);
    await yoursToo(c.page);
    const need = targetOf(id);
    checkSnaps(
      await c.page.evaluate(([s, k, m]) => window.__bubble.measure(s, k, m), ['chat', COLOURS, CALMS] as const),
      `${id} following Caelestia, chat`,
      need,
      mode === 'light',
    );
    await chat(c.page, false);
    await apply(c.page);
    await c.page.waitForFunction(() => document.getElementById('mBubble')?.classList.contains('on'));
    checkSnaps(
      await c.page.evaluate(([s, k, m]) => window.__bubble.measure(s, k, m), ['dock', COLOURS, CALMS] as const),
      `${id} following Caelestia, dock`,
      need,
      false,
    );
    assert.deepStrictEqual(c.errors, []);
  } finally {
    await c.close();
    fs.rmSync(state, { recursive: true, force: true });
  }
}

// her chat docked on a prototype board
const { work, repo } = freshRepo('fenmyr-bubble-');
const p = await launch({ boards: [board], open: 'b', claude: true });
try {
  await installPaint(p.page);
  await installBubbleProbe(p.page);
  await stubAsk(p.page);
  await openPrototype(p.page, repo);
  await p.page.waitForFunction(() => window.__fenmyr?.curBoard()?.id === 'pb');
  await still(p.page);
  assert.strictEqual(await p.page.evaluate(() => document.getElementById('mChat')?.dataset.place), 'docked');
  await apply(p.page);
  await p.page.waitForFunction(() =>
    [...document.querySelectorAll('#mcList .mc-msg.myra')].some(m => (m.textContent ?? '').includes('In my words')),
  );
  await still(p.page);
  checkSnaps(
    await p.page.evaluate(([s, k, m]) => window.__bubble.measure(s, k, m), [
      'chat',
      COLOURS.slice(0, 3),
      CALMS,
    ] as const),
    'docked chat',
    NEED.aa,
    false,
  );
  assert.deepStrictEqual(p.errors, []);
} finally {
  await p.close();
  fs.rmSync(work, { recursive: true, force: true });
}

for (const [key, { ratio, where }] of [...lowest].sort(([a], [b]) => a.localeCompare(b)))
  console.log(`lowest ${key}: ${ratio.toFixed(2)}:1 at ${where}`);
console.log('MYRA BUBBLE OK');

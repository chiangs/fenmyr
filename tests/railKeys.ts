// A normal board's left and right sides fold into rails with ⌥L, ⌥R and ⌥B, and with the two switches in
// Settings → Layout → Widgets. The keys set `rail-l` and `rail-r` on <body>, a second press clears them, the switches and the
// saved choice follow, and ⌥B folds both unless both are folded already. The choice survives a restart; the keys do nothing
// while typing, in quick capture or with another modifier held; a prototype board has both rails whatever the choice and the
// keys change nothing there; and on a normal board the right-hand widgets stay on the right however the sides are folded.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { SHORTCUTS } from '../src/web/input/keymap.ts';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', title: 'A note' };
const board: Board = { id: 'b', name: 'B', cards: [note], wires: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const open = (settings: Record<string, unknown> = {}) =>
  launch({ boards: [board], open: 'b', settings: { keys: false, theme: 'light', ...settings } });

type Rails = {
  classes: [boolean, boolean];
  switches: [boolean, boolean];
  saved: [boolean, boolean];
  // the column each right-hand widget is in
  widgets: { tray: string; zoom: string };
};
// left then right, as <body> says, as the switches in Settings say and as the saved settings say
const rails = (page: Page): Promise<Rails> =>
  page.evaluate(() => {
    const on = (c: string) => document.body.classList.contains(c);
    const sw = (k: string) => document.querySelector<HTMLInputElement>(`#settings [data-set="${k}"]`)?.checked === true;
    const saved = JSON.parse(localStorage.getItem('fenmyr:settings') || '{}');
    const column = (el: Element | null) => el?.parentElement?.id ?? '';
    return {
      classes: [on('rail-l'), on('rail-r')],
      switches: [sw('railL'), sw('railR')],
      saved: [saved.railL === true, saved.railR === true],
      widgets: {
        tray: column(document.getElementById('tray')),
        zoom: column(document.querySelector('.box[data-box="zoom"]')),
      },
    };
  });

const press = async (page: Page, keys: string) => {
  await page.keyboard.press(keys);
  await still(page);
};
const said = (page: Page) => page.evaluate(() => window.__fenmyr.said().map(s => s.text));

const c = checks();

await c.check(
  'the keys set the classes, a second press clears them, and the switches and the saved choice follow',
  async () => {
    const l = await open();
    try {
      const { page } = l;
      const none = await rails(page);
      assert.deepStrictEqual(
        [none.classes, none.switches, none.saved],
        [
          [false, false],
          [false, false],
          [false, false],
        ],
        'a normal board starts with no rail',
      );
      // each press, and the sides that are rails after it; ⌥B folds both unless both are folded
      const steps: [string, [boolean, boolean]][] = [
        ['Alt+l', [true, false]],
        ['Alt+l', [false, false]],
        ['Alt+r', [false, true]],
        ['Alt+r', [false, false]],
        ['Alt+b', [true, true]],
        ['Alt+b', [false, false]],
        ['Alt+l', [true, false]],
        ['Alt+b', [true, true]],
        ['Alt+r', [true, false]],
        ['Alt+b', [true, true]],
      ];
      for (const [keys, want] of steps) {
        await press(page, keys);
        const now = await rails(page);
        assert.deepStrictEqual(now.classes, want, `${keys}: <body> says ${want}`);
        assert.deepStrictEqual(now.switches, want, `${keys}: the switches follow`);
        assert.deepStrictEqual(now.saved, want, `${keys}: the choice is saved`);
      }
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  },
);

await c.check(
  'a switch in Settings sets its side, and the right-hand widgets stay on the right whichever is folded',
  async () => {
    const l = await open();
    try {
      const { page } = l;
      assert.deepStrictEqual((await rails(page)).widgets, { tray: 'sideR', zoom: 'sideR' }, 'they start on the right');
      await page.click('#gearBtn');
      await page.click('#setTabs [data-tab="layout"]');
      await still(page);
      await page.click('[data-set="railL"]');
      await still(page);
      let now = await rails(page);
      assert.deepStrictEqual(
        [now.classes, now.saved],
        [
          [true, false],
          [true, false],
        ],
        'Left side as a rail',
      );
      assert.deepStrictEqual(
        now.widgets,
        { tray: 'sideR', zoom: 'sideR' },
        'a left rail leaves the right column as it is',
      );
      await page.click('[data-set="railR"]');
      await still(page);
      now = await rails(page);
      assert.deepStrictEqual(
        [now.classes, now.saved],
        [
          [true, true],
          [true, true],
        ],
        'Right side as a rail',
      );
      assert.deepStrictEqual(
        now.widgets,
        { tray: 'sideR', zoom: 'sideR' },
        'the right rail leaves the right-hand widgets on the right',
      );
      await page.click('[data-set="railR"]');
      await still(page);
      now = await rails(page);
      assert.deepStrictEqual(now.classes, [true, false], 'the right side is a column again');
      assert.deepStrictEqual(now.widgets, { tray: 'sideR', zoom: 'sideR' }, 'with its widgets in it');
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  },
);

await c.check('Settings shows the two switches after Zoom and before Shortcut hints, with their keys', async () => {
  const l = await open();
  try {
    const { page } = l;
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="layout"]');
    await still(page);
    const rows = await page.evaluate(() => {
      const section = [...document.querySelectorAll('#settings section[data-tab="layout"]')].find(
        s => s.querySelector('h3')?.textContent === 'Widgets',
      );
      return [...(section?.querySelectorAll('label.set-row') ?? [])].map(r => ({
        name: r.querySelector('b')?.textContent,
        note: r.querySelector('small')?.textContent,
        shown: !!r.checkVisibility(),
      }));
    });
    const key = (id: string) =>
      (process.platform === 'darwin' ? '⌥' : 'Alt+') + (SHORTCUTS.find(s => s.id === id)?.keys.slice(1) ?? '');
    assert.deepStrictEqual(
      rows.map(r => r.name),
      ['Layers', 'Board colours', 'Unsorted', 'Zoom', 'Left side as a rail', 'Right side as a rail', 'Shortcut hints'],
      'the two switches sit between Zoom and Shortcut hints',
    );
    assert.ok(
      rows.every(r => r.shown),
      'every row shows',
    );
    assert.strictEqual(
      rows[4]?.note,
      `Buttons in place of the widgets. ${key('railLeft')}`,
      'the left rail says its key',
    );
    assert.strictEqual(
      rows[5]?.note,
      `The tools in one column, and buttons in place of the widgets. ${key('railRight')}`,
      'the right rail says its key',
    );
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check('the choice survives a restart', async () => {
  const first = await open();
  let kept: Record<string, unknown>;
  try {
    await press(first.page, 'Alt+l');
    await press(first.page, 'Alt+r');
    await press(first.page, 'Alt+l');
    kept = await first.page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}'));
    assert.deepStrictEqual([kept.railL, kept.railR], [false, true], 'the right side alone is what was saved');
  } finally {
    await first.close();
  }
  // the launcher writes the settings it is given at every load, so a start from what the first one saved stands for a reload
  const again = await open(kept);
  try {
    const now = await rails(again.page);
    assert.deepStrictEqual(now.classes, [false, true], 'the right side is a rail after a start');
    assert.deepStrictEqual(now.switches, [false, true], 'and its switch is on in Settings');
    assert.deepStrictEqual(now.widgets, { tray: 'sideR', zoom: 'sideR' }, 'with its widgets on the right');
    await press(again.page, 'Alt+r');
    assert.deepStrictEqual((await rails(again.page)).classes, [false, false], 'and the next press opens it again');
  } finally {
    await again.close();
  }
});

await c.check('a prototype board has both rails whatever the choice, and the keys change nothing there', async () => {
  const l = await open({ railL: true });
  try {
    const { page } = l;
    assert.deepStrictEqual(
      (await rails(page)).classes,
      [true, false],
      'the normal board has the left rail the choice gives',
    );
    await openPrototype(page, freshRepo('fenmyr-rails-').repo);
    await still(page);
    const proto = await rails(page);
    assert.deepStrictEqual(proto.classes, [true, true], 'a prototype board has both rails');
    assert.deepStrictEqual(proto.widgets, { tray: 'side', zoom: 'side' }, 'and its widgets are in one column');
    // the prototype's chat has the focus, and a key is quiet while typing there: take it off, so it is the board that is asked
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    assert.strictEqual(await page.evaluate(() => document.activeElement?.tagName), 'BODY', 'nothing has the focus');
    for (const keys of ['Alt+l', 'Alt+r', 'Alt+b']) {
      await press(page, keys);
      const now = await rails(page);
      assert.deepStrictEqual(now.classes, [true, true], `${keys}: both rails stay`);
      assert.deepStrictEqual(now.saved, [true, false], `${keys}: the choice is as it was`);
    }
    await page.evaluate(() => window.__fenmyr.openBoard('b'));
    await page.waitForFunction(() => !document.body.classList.contains('proto'));
    await still(page);
    const back = await rails(page);
    assert.deepStrictEqual(back.classes, [true, false], 'a normal board has the choice again');
    assert.deepStrictEqual(
      back.widgets,
      { tray: 'sideR', zoom: 'sideR' },
      'and the right-hand widgets are back on the right',
    );
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check('the keys do nothing while typing, in quick capture or with another modifier held', async () => {
  const l = await open();
  try {
    const { page } = l;
    const nothing = async (why: string) => {
      await still(page);
      const now = await rails(page);
      assert.deepStrictEqual(
        [now.classes, now.saved],
        [
          [false, false],
          [false, false],
        ],
        `${why}: no rail`,
      );
      assert.deepStrictEqual(await said(page), [], `${why}: nothing is said`);
    };
    for (const keys of ['Shift+Alt+l', 'Alt+Control+r', 'Alt+Meta+b']) {
      await page.keyboard.press(keys);
      await nothing(keys);
    }
    await page.dblclick('#cards [data-id="n"]');
    await page.waitForFunction(() => window.__fenmyr.editing);
    for (const keys of ['Alt+l', 'Alt+r', 'Alt+b']) {
      await page.keyboard.press(keys);
      await nothing(`${keys} typing in a note`);
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await page.waitForFunction(() => document.getElementById('capture')?.classList.contains('on'));
    await page.keyboard.press('Alt+b');
    await nothing('quick capture');
    await page.keyboard.press('Escape');
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="general"]');
    await page.focus('#settings .set-input');
    await page.keyboard.press('Alt+l');
    await nothing('a field in Settings');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

c.done();
console.log('railKeys ok');

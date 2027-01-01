// With Settings, a dialog, setup or the What's new card over the board, no key, paste, copy, cut or drop changes the
// board behind it or opens something there (#1419). Behind each cover every shortcut in the keymap and every tool's key is
// pressed, and one failure lists every press that got through with what it changed. The keys a cover keeps still work: Settings'
// search, the look's keys and Esc, a tour's own keys over Settings, and typing, cutting and pasting in a cover's fields.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { SHORTCUTS } from '../src/web/input/keymap.ts';
import { TOOLBAR } from '../src/web/ui/toolbarTable.ts';
import { checks } from './support/checks.ts';
import { BOARD, chordOf, type Kit, kit } from './support/keyKit.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

// a group beside the kit's three cards, so Ungroup has something to change
const KEYS = {
  ...BOARD,
  cards: [...BOARD.cards, ...BOARD.cards.slice(0, 2).map((c, i) => ({ ...c, id: `pair${i}`, y: 120, group: 'pair' }))],
};
// not the view that fits the cards, nor 100%, so each of the zoom keys has somewhere to go
const VIEW = { x: 620, y: 360, z: 0.8 };

// What a press acts on, picked behind the cover by the test, since Settings clears the selection as it opens and a
// Ctrl+A that is held back must not hide a Delete that is not. Card b is the middle one, so every stacking key moves it.
const PICKED: Record<string, string[]> = {
  'Control+a': [],
  'Control+g': ['a', 'b'],
  'Control+Shift+g': ['pair0', 'pair1'],
};
const pickedFor = (keys: string) => PICKED[keys] ?? ['b'];
// the keys that are a card's own only while the focus is on it, where it stays when Ctrl+, opens Settings from a card
const ON_CARD = ['Enter', 'Shift+F10'];

// every key in the two tables once, with what it is for, and F10, which the selection bar hears and neither table lists.
// Redo is first, while the change just undone is still there for it.
const PRESSES = new Map([[chord('redo'), '']]);
for (const [keys, what] of [
  ...SHORTCUTS.map(s => [chordOf(s.keys), s.id] as const),
  ...TOOLBAR.tools.flatMap(t => (t.key ? [[chordOf(t.key), t.label] as const] : [])),
  ['F10', 'selection bar'] as const,
])
  PRESSES.set(keys, [PRESSES.get(keys), what].filter(Boolean).join(', '));

function chord(id: string) {
  const entry = SHORTCUTS.find(s => s.id === id);
  assert.ok(entry, `the keymap has ${id}`);
  return chordOf(entry.keys);
}

type Cover = {
  name: string;
  /** The element that covers the window. */
  el: string;
  /** Presses that are meant to work under this cover, so the sweep skips them. */
  keeps: (keys: string) => boolean;
  open: (page: Page) => Promise<void>;
  close: (page: Page) => Promise<void>;
};

const STOP = chord('stop');
const SETTINGS_KEYS = ['escape', 'find', 'theme', 'cardStyle', 'matte'].map(chord);
// obKeys() in src/web/app/onboarding.ts answers these with or without Shift; tests/firstRun.ts presses them
const SETUP_KEYS = /(^|\+)(Escape|Tab|Enter|ArrowLeft|ArrowRight)$/;

const SETTINGS: Cover = {
  name: 'Settings',
  el: '#settings.on',
  keeps: keys => keys === STOP || SETTINGS_KEYS.includes(keys),
  open: page => page.keyboard.press(chord('settings')),
  close: page => page.click('#setClose'),
};
const DIALOG: Cover = {
  name: 'a dialog',
  el: '.tdlg-wrap',
  keeps: keys => keys === STOP,
  // The name field opens with its words selected, which Copy and Cut then belong to, so End lets go of them. A focused
  // field or button keeps every key from the page (the dialog's own onkeydown), and a click on the heading leaves them all.
  open: async page => {
    await page.click('#newProject');
    await page.press('#npName', 'End');
    await page.click('#npTitle');
  },
  close: page => page.click('#npNo'),
};
const NEWS: Cover = {
  name: 'the What’s new card',
  el: '#news.on',
  keeps: keys => keys === STOP,
  open: page =>
    page.evaluate(() => {
      localStorage.removeItem('fenmyr:newsSeen');
      return window.__fenmyr.maybeNews();
    }),
  close: page => page.click('#newsOk'),
};
const SETUP: Cover = {
  name: 'setup',
  el: '#onboard.on',
  keeps: keys => keys === STOP || SETUP_KEYS.test(keys),
  open: page => page.evaluate(() => window.__fenmyr.openSetup()),
  close: page => page.click('#obSkip'),
};

const isOpen = (page: Page, cover: Cover) => page.evaluate(el => document.querySelector(el) !== null, cover.el);

async function openCover(page: Page, cover: Cover) {
  if (!(await isOpen(page, cover))) await cover.open(page);
  await page.waitForSelector(cover.el);
  await quiet(page, { motion: false });
}

// The bare board as it opened, with every panel out and no cover.
async function bareBoard(page: Page, k: Kit, cover: Cover) {
  if (await isOpen(page, cover)) await cover.close(page);
  await k.reset();
  await page.evaluate(() => {
    for (const [side, key] of [
      ['rail-l', 'railL'],
      ['rail-r', 'railR'],
    ])
      if (document.body.classList.contains(side ?? ''))
        document.querySelector<HTMLElement>(`#settings [data-set="${key}"]`)?.click();
  });
  await k.setView(VIEW);
  await quiet(page, { motion: false });
}

// What a key could change on the board or open behind a cover, each part by the name a failure gives it.
const snapshot = (page: Page) =>
  page.evaluate((): Record<string, string> => {
    const f = window.__fenmyr,
      has = (selector: string) => String(document.querySelector(selector) !== null),
      classes = (el: Element | null, ...names: string[]) => names.filter(n => el?.classList.contains(n)).join(' ');
    return {
      cards: JSON.stringify(f.board.cards),
      wires: JSON.stringify(f.board.wires),
      view: JSON.stringify(f.view),
      selection: f.sel.join(),
      'typing in a card': String(f.editing),
      'the tool in hand': [
        classes(document.getElementById('stage'), 'placing', 'drawing', 'erasing', 'space'),
        document.getElementById('ghost')?.className,
      ].join(' '),
      panels: classes(document.body, 'clean', 'rail-l', 'rail-r'),
      'Myra’s chat': has('#myra.chat'),
      'quick capture': has('#capture.on'),
      Settings: has('#settings.on'),
      'a picker': has('#tplPick.on, #collPick.on, #shapePick.on, #stampWheel.on, #stampPick.on, #vaultPick'),
      'a menu': String(f.menuOpen()),
      'the find bar': has('#findBar:not([hidden])'),
      'the file picker': document.getElementById('filePick')?.dataset.asked ?? '',
      'the cards copied': localStorage.getItem('fenmyr:clip') ?? '',
      'focus in the selection bar': String(document.activeElement?.closest('#selbar') != null),
    };
  });
type Snapshot = Awaited<ReturnType<typeof snapshot>>;

const changes = (before: Snapshot, after: Snapshot) => Object.keys(before).filter(part => before[part] !== after[part]);
const sameBoard = async (page: Page, before: Snapshot, what: string) =>
  assert.deepStrictEqual(changes(before, await snapshot(page)), [], what);

async function ready(page: Page, k: Kit, keys: string) {
  const picked = await page.evaluate(
    ({ ids, onCard }) => {
      const had = window.__fenmyr.sel.join();
      localStorage.removeItem('fenmyr:clip');
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      window.__fenmyr.selectOnly(ids);
      if (onCard) document.querySelector<HTMLElement>('#cards [data-id="b"]')?.focus({ preventScroll: true });
      return had !== ids.join();
    },
    { ids: pickedFor(keys), onCard: ON_CARD.includes(keys) },
  );
  // the selection bar, whose buttons some keys press, is drawn a frame after the selection changes
  if (picked) await k.frames();
}

// Presses `keys` and says what changed. Space is read while it is held, since letting go puts the hand away again.
async function changedBy(page: Page, k: Kit, keys: string) {
  await ready(page, k, keys);
  const before = await snapshot(page);
  await page.keyboard[keys === 'Space' ? 'down' : 'press'](keys);
  await quiet(page, { motion: false });
  const after = await snapshot(page);
  if (keys === 'Space') await page.keyboard.up(keys);
  return changes(before, after);
}

// Sends a clipboard event as the system would, to whatever has the focus.
const clipboardEvent = (page: Page, type: 'paste' | 'cut', text = '') =>
  page.evaluate(
    ({ type, text }) => {
      const clipboardData = new DataTransfer();
      if (text) clipboardData.setData('text/plain', text);
      const e = new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true });
      (document.activeElement ?? document.body).dispatchEvent(e);
    },
    { type, text },
  );

const l = await launch({ boards: [KEYS], open: 'keys' });
const c = checks({ progress: true });

// The page as it starts once localStorage has forgotten `key`, on the board as it was first written, whatever the checks
// before did to it.
async function startWithout(key: string, cover: Cover) {
  fs.writeFileSync(path.join(l.data, 'fenmyr', 'boards', `${KEYS.id}.json`), JSON.stringify(KEYS));
  await l.app.context().addInitScript(k => localStorage.removeItem(k), key);
  await l.page.reload();
  await l.page.waitForSelector(cover.el);
  await l.page.waitForFunction(() => window.__fenmyr.fittedBoard() === window.__fenmyr.curBoard().id);
  await quiet(l.page);
}

// Counts what would open the system's file picker, and holds it back. The microphone answers at once, or Voice memo would
// come into hand some presses later and be taken for another key's doing.
const standInDevices = (page: Page) =>
  page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.resolve(new MediaStream());
    const pick = document.getElementById('filePick');
    pick?.addEventListener('click', e => {
      e.preventDefault();
      pick.dataset.asked = String(Number(pick.dataset.asked ?? 0) + 1);
    });
  });

async function coverChecks(page: Page, k: Kit, cover: Cover) {
  const { name } = cover;
  const under = async () => {
    await bareBoard(page, k, cover);
    await openCover(page, cover);
  };

  await c.check(`no shortcut changes the board behind ${name}`, async () => {
    await bareBoard(page, k, cover);
    // a change to undo and one to redo, so neither key is quiet for want of one
    await k.select('b');
    for (const keys of ['Control+d', 'Control+d', 'Control+z']) {
      await page.keyboard.press(keys);
      await quiet(page);
    }
    await openCover(page, cover);
    const through: string[] = [];
    for (const [keys, what] of PRESSES) {
      if (cover.keeps(keys)) continue;
      const changed = await changedBy(page, k, keys);
      if (changed.length) through.push(`${keys} (${what}): ${changed.join(', ')}`);
      if (changed.length || !(await isOpen(page, cover))) await under();
    }
    assert.ok(!through.length, `presses that got through (${through.length}):\n  ${through.join('\n  ')}`);
  });

  await c.check(`words pasted under ${name} make no card`, async () => {
    await under();
    await ready(page, k, 'Control+a');
    const before = await snapshot(page);
    await clipboardEvent(page, 'paste', 'Pasted words');
    await quiet(page, { motion: false });
    await sameBoard(page, before, 'the board is as it was');
  });

  await c.check(`a card copied before ${name} opened is not pasted under it`, async () => {
    await bareBoard(page, k, cover);
    await k.select('a');
    await page.keyboard.press('Control+c');
    await quiet(page);
    assert.ok((await snapshot(page))['the cards copied'], 'Ctrl+C copied card a');
    await openCover(page, cover);
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    const before = await snapshot(page);
    await page.keyboard.press('Control+v');
    await quiet(page, { motion: false });
    await sameBoard(page, before, 'the board is as it was');
  });

  await c.check(`a cut under ${name} takes no card`, async () => {
    await under();
    await ready(page, k, 'cut');
    await clipboardEvent(page, 'cut');
    await quiet(page, { motion: false });
    assert.ok((await k.order()).includes('b'), 'the selected card is still there');
  });

  await c.check(`a drop on ${name} makes no card`, async () => {
    await under();
    const before = await snapshot(page);
    const inside = await page.evaluate(el => {
      const at = { clientX: innerWidth / 2, clientY: innerHeight / 2 },
        target = document.elementFromPoint(at.clientX, at.clientY),
        dataTransfer = new DataTransfer();
      dataTransfer.setData('text/uri-list', 'https://example.com/');
      target?.dispatchEvent(new DragEvent('drop', { ...at, dataTransfer, bubbles: true, cancelable: true }));
      return !!target?.closest(el);
    }, cover.el);
    assert.ok(inside, `${name} covers the middle of the window`);
    await quiet(page, { motion: false });
    await sameBoard(page, before, 'the board is as it was');
  });
}

// Words typed in a cover's field are cut and pasted there as in any text field, and the board hears none of it.
async function typesAsUsual(page: Page, field: string) {
  const before = await snapshot(page),
    value = () => page.inputValue(field);
  await page.focus(field);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('grid lines');
  assert.strictEqual(await value(), 'grid lines', 'the words typed are in the field, over what Ctrl+A selected');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+x');
  await page.waitForFunction(f => document.querySelector<HTMLInputElement>(f)?.value === '', field);
  await page.keyboard.press('Control+v');
  await page.waitForFunction(f => document.querySelector<HTMLInputElement>(f)?.value === 'grid lines', field);
  await quiet(page, { motion: false });
  await sameBoard(page, before, 'the board is as it was');
}

async function settingsChecks(page: Page, k: Kit) {
  const ids = () => k.order();
  const fresh = async () => {
    await bareBoard(page, k, DIALOG);
    await bareBoard(page, k, SETTINGS);
  };

  await c.check('Ctrl+A then Delete right after Ctrl+, deletes no card', async () => {
    await fresh();
    const before = await ids();
    await openCover(page, SETTINGS);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await quiet(page, { motion: false });
    assert.deepStrictEqual(await ids(), before, 'every card is still there');
  });

  await c.check('undo and redo wait until Settings is closed', async () => {
    await fresh();
    // putting the board back records no step, so a nudge makes one that has card a in it
    await k.select('c');
    await page.keyboard.press('ArrowRight');
    await quiet(page);
    await k.select('a');
    await page.keyboard.press('Delete');
    await quiet(page);
    assert.ok(!(await ids()).includes('a'), 'Delete takes card a from the bare board');
    await openCover(page, SETTINGS);
    await page.keyboard.press('Control+z');
    await quiet(page);
    assert.ok(!(await ids()).includes('a'), 'Ctrl+Z under Settings leaves it deleted');
    await SETTINGS.close(page);
    await page.keyboard.press('Control+z');
    await quiet(page);
    assert.ok((await ids()).includes('a'), 'and brings it back once Settings is closed');
    await openCover(page, SETTINGS);
    await page.keyboard.press('Control+Shift+z');
    await quiet(page);
    assert.ok((await ids()).includes('a'), 'Ctrl+Shift+Z under Settings does not delete it again');
  });

  await c.check('the keys Settings keeps still work', async () => {
    await fresh();
    const before = await snapshot(page);
    await openCover(page, SETTINGS);
    const focused = () => page.evaluate(() => document.activeElement?.id),
      blur = () => page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    for (const keys of [chord('find'), '/']) {
      await blur();
      await page.keyboard.press(keys);
      assert.strictEqual(await focused(), 'setSearch', `${keys} goes to the search field`);
    }
    await blur();
    for (const [id, cls] of [
      ['theme', 'dark'],
      ['matte', 'matte'],
      ['cardStyle', 'cards-raised'],
    ] as const) {
      const was = await k.has('body', cls);
      await page.keyboard.press(chord(id));
      await quiet(page, { motion: false });
      assert.strictEqual(await k.has('body', cls), !was, `${chord(id)} switches ${cls}`);
    }
    assert.ok(await isOpen(page, SETTINGS), 'with Settings still open');
    await page.keyboard.press('Escape');
    await quiet(page);
    assert.ok(!(await isOpen(page, SETTINGS)), 'Esc closes it');
    await sameBoard(page, before, 'and the board is as it was');
  });

  await c.check('Enter on a tour’s Back button over Settings goes back', async () => {
    await fresh();
    const step = () => page.evaluate(() => document.getElementById('coachCard')?.dataset.step);
    await openCover(page, SETTINGS);
    await page.click('#setTabs [data-tab="about"]');
    await page.click('#redoTour');
    await page.waitForSelector('#coach.on');
    const first = await step();
    await page.keyboard.press('ArrowRight');
    const second = await step();
    assert.notStrictEqual(second, first, '→ goes on to the second step');
    await openCover(page, SETTINGS);
    await page.keyboard.press('Shift+Tab');
    assert.strictEqual(await page.evaluate(() => document.activeElement?.id), 'coachBack', 'Shift+Tab reaches Back');
    await page.keyboard.press('Enter');
    assert.strictEqual(await step(), first, 'Enter on Back goes back');
    await page.keyboard.press('ArrowRight');
    assert.strictEqual(await step(), second, '→ goes on again, with Settings still open');
    assert.ok(await isOpen(page, SETTINGS), 'Settings is open behind the tour');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#coach:not(.on)', { state: 'attached' });
    assert.ok(await isOpen(page, SETTINGS), 'Esc ends the tour first');
  });

  await c.check('typing works as usual in Settings’ search field', async () => {
    await fresh();
    await openCover(page, SETTINGS);
    await typesAsUsual(page, '#setSearch');
  });

  await c.check('typing works as usual in the new project dialog’s name field', async () => {
    await fresh();
    await openCover(page, DIALOG);
    await typesAsUsual(page, '#npName');
  });
}

try {
  const { page } = l;
  await standInDevices(page);
  const k = await kit(page);
  await coverChecks(page, k, SETTINGS);
  await coverChecks(page, k, DIALOG);
  await settingsChecks(page, k);

  // The two cards a start shows by itself, each on a start of its own. What's new comes first: a start that shows setup
  // shows no news.
  for (const [key, cover] of [
    ['fenmyr:newsSeen', NEWS],
    ['fenmyr:onboarded', SETUP],
  ] as const) {
    await startWithout(key, cover);
    await standInDevices(page);
    await coverChecks(page, await kit(page), cover);
  }
  c.done();
  console.log('coverKeys: ok');
} finally {
  await l.close();
}

// Another computer's changes to a checklist wait while an item is added to it (#1162), on real git. + add ends the
// typing they waited for and starts its own, so they land once the item has its words or is gone: nothing of theirs is
// lost, no clash is made of the height the card had for the item, and Undo takes back only the item. A pull in a
// terminal, whose change was on its way as the typing began, waits too.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boardCopy, copyText } from '../src/shared/boardCopy.ts';
import { checks } from './support/checks.ts';
import { quiet } from './support/settled.ts';
import { computer, fetched, git, note, until } from './support/twoComputers.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-checkread-')));
const repo = path.join(work, 'acme'),
  github = path.join(work, 'github.git'),
  other = path.join(work, 'other');

type Item = { t: string; done: boolean; id: string; ord: string };
type Theirs = { items?: Item[]; h?: number; userH?: number };
const tent = { t: 'Tent', done: false, id: 'tent', ord: 'a1' },
  gas = { t: 'Gas', done: false, id: 'gas', ord: 'a2' };
const list = { id: 'c', type: 'checklist', x: 560, y: 100, w: 220, h: 106, ord: 'a2', title: 'Packing', items: [tent] };
const board = (id: string, change: Theirs = {}) => ({
  id,
  v: 12,
  name: id,
  folder: 'f',
  cards: [note('n', 300, 'a1', 'one'), { ...list, ...change }],
  wires: [],
  tray: [],
});
const BOARDS = ['ticked', 'added', 'resized', 'typed', 'terminal', 'twice', 'window'];

const l = await computer('Here');
const { page } = l;
const calm = () => quiet(page, { motion: false });
const theyPush = (id: string, change: Theirs) => {
  git(other, 'pull', '-q', '--rebase');
  fs.writeFileSync(path.join(other, `fenmyr/boards/${id}.json`), copyText(boardCopy(board(id, change))));
  git(other, 'commit', '-qam', id);
  git(other, 'push', '-q');
};
const state = () =>
  page.evaluate(() => {
    const b = window.__fenmyr.curBoard(),
      c = b?.cards.find(k => k.id === 'c');
    if (c?.type !== 'checklist') return null;
    return {
      items: (c.items ?? []).map(i => (i.done ? `${i.t}, ticked` : i.t)),
      h: c.h,
      clashes: b && 'clashes' in b && Array.isArray(b.clashes) ? b.clashes.length : 0,
    };
  });
const shows = (id: string, items: string[]) =>
  until(page, async () => JSON.stringify((await state())?.items) === JSON.stringify(items), `${id} shows ${items}`);
const inNote = () => page.locator('#cards [data-id="n"] .note-body').dblclick();
const inItem = () => page.evaluate(() => document.activeElement?.matches('#cards li span') ?? false);
const add = async () => {
  await page.click('#cards [data-id="c"] .add-item');
  assert.ok(await inItem(), 'the new item is being edited');
};
const away = async () => {
  await page.mouse.click(640, 640);
  await calm();
};
const undo = async () => {
  await page.keyboard.press('Control+z');
  await calm();
};
// their change is fetched while the caret is in a note, and waits there
const waiting = async (id: string, change: Theirs) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await calm();
  await inNote();
  theyPush(id, change);
  await fetched(page, repo, github);
  await calm();
  assert.deepStrictEqual(await state(), { items: ['Tent'], h: 106, clashes: 0 }, 'it waits for the typing');
};

// the next read of a board's file is held until `release`, so an item is always being typed when it is answered
const holdLoad = () =>
  page.evaluate(() => {
    const load = window.Fenmyr.load.bind(window.Fenmyr);
    window.Fenmyr.load = async id => {
      window.Fenmyr.load = load;
      await new Promise<void>(go => Reflect.set(window, '__go', go));
      return load(id);
    };
  });
const held = () => page.waitForFunction(() => Reflect.has(window, '__go'));
const release = () =>
  page.evaluate(() => {
    Reflect.get(window, '__go')();
    Reflect.deleteProperty(window, '__go');
  });
// another program writes the board's file, with other words for its first item
const write = (id: string, words: string) => {
  const file = path.join(repo, `fenmyr/boards/${id}.json`);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/"t": ?"[^"]*tent"/i, `"t": "${words}"`));
};

const c = checks();
try {
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  await page.evaluate(
    async ({ repo, boards }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [{ id: 'f', name: 'Ideas', project: 'p', open: true }],
        order: {},
      });
      for (const b of boards) await window.Fenmyr.save(JSON.parse(b));
      await window.__fenmyr.refreshBoards();
      await window.Fenmyr.gitStatus(repo);
    },
    { repo, boards: BOARDS.map(id => JSON.stringify(board(id))) },
  );
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'start');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', github]);
  git(repo, 'remote', 'add', 'origin', github);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  execFileSync('git', ['clone', '-q', github, other]);

  await c.check('Undo takes back the item and keeps their tick', async () => {
    await waiting('ticked', { items: [{ ...tent, done: true }] });
    await add();
    await page.keyboard.type('Stove');
    await calm();
    assert.deepStrictEqual((await state())?.items, ['Tent', 'Stove'], 'their tick waits for this typing too');
    await away();
    await shows('ticked', ['Tent, ticked', 'Stove']);
    await undo();
    assert.deepStrictEqual(await state(), { items: ['Tent, ticked'], h: 106, clashes: 0 });
  });

  await c.check('an item left empty beside one they added leaves theirs, with its room', async () => {
    await waiting('added', { items: [tent, gas], h: 133, userH: 106 });
    await add();
    await calm();
    await away();
    await shows('added', ['Tent', 'Gas']);
    assert.deepStrictEqual(await state(), { items: ['Tent', 'Gas'], h: 133, clashes: 0 });
  });

  await c.check('an item left empty on a card they made taller leaves their height', async () => {
    await waiting('resized', { h: 240, userH: 240 });
    await add();
    await calm();
    await away();
    await until(page, async () => (await state())?.h === 240, 'the card has their height');
    assert.deepStrictEqual(await state(), { items: ['Tent'], h: 240, clashes: 0 });
  });

  await c.check('an item typed beside one they added keeps both, and Undo leaves theirs', async () => {
    await waiting('typed', { items: [tent, gas], h: 133, userH: 106 });
    await add();
    await page.keyboard.type('Stove');
    await away();
    await until(page, async () => (await state())?.items.length === 3, 'both items are there');
    await undo();
    assert.deepStrictEqual((await state())?.items, ['Tent', 'Gas']);
  });

  await c.check('a pull in a terminal that was on its way as + add was clicked waits for the item', async () => {
    await page.evaluate(() => window.__fenmyr.openBoard('terminal'));
    await calm();
    await inNote();
    theyPush('terminal', { items: [{ ...tent, done: true }] });
    await holdLoad();
    git(repo, 'checkout', '-q', '--', '.');
    git(repo, 'pull', '-q', '--ff-only');
    await page.keyboard.press('Escape');
    await held();
    await add();
    await page.keyboard.type('Sto');
    await release();
    await calm();
    assert.ok(await inItem(), 'the caret stays in the item');
    await page.keyboard.type('ve');
    await away();
    await shows('terminal', ['Tent, ticked', 'Stove']);
    await undo();
    assert.deepStrictEqual(await state(), { items: ['Tent, ticked'], h: 106, clashes: 0 });
  });

  await c.check('a file changed again while the item is typed gives its newest words', async () => {
    await page.evaluate(() => window.__fenmyr.openBoard('twice'));
    await calm();
    await holdLoad();
    write('twice', 'Big tent');
    await held();
    await add();
    await page.keyboard.type('Stove');
    await release();
    await calm();
    write('twice', 'Bigger tent');
    await calm();
    await away();
    await shows('twice', ['Bigger tent', 'Stove']);
    assert.strictEqual((await state())?.clashes, 0);
  });

  await c.check('a change lands while the window is away, with the caret still in the text', async () => {
    await waiting('window', { items: [{ ...tent, done: true }] });
    await page.evaluate(() => {
      document.hasFocus = () => false;
      window.dispatchEvent(new Event('blur'));
    });
    await shows('window', ['Tent, ticked']);
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('checklistReadIn: ok');

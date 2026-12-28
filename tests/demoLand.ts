// The demo project landing in the app. addDemoProject() reads the files in web/demo/ and makes a project of the person's
// own: "Demo project", one folder, Boards, and the boards in the manifest's order, each card and wire with an id of its own.
// A second call makes "Demo project 2" that shares no id with it, and the same picture files. The id of the one last added
// is remembered while a project has it. Anything that fails, reading the files or part of the way through, leaves no
// project, board or picture behind and Myra says so. A picture is kept as a file named by what is in it, and is named by a
// saved board, so the media sweep leaves it. Stood-up files (tests/fixtures/demo/) stand in for web/demo/ for what the one
// board it ships can't show: more boards, a picture, a board inside another, Unsorted and its wires. Each board lands with a
// view that fits its cards in the window, so it opens with its title and read-me in view and not under the sidebar.
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { demoPage } from './support/demoPage.ts';
import { launch } from './support/launch.ts';
import { stored } from './support/library.ts';
import { quiet } from './support/settled.ts';
import { rec } from './support/zipKit.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const c = checks();
const l = await launch();
const { page } = l;
// the feeling board's Spotify player is a page from Spotify, and what it logs (a React error at times) would count as this
// page's, so Spotify is answered with an empty page, as tests/partsCalled.ts does
await l.app.context().route(/open\.spotify\.com/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
const { media, pictures, pixel, SUM, add, remembered, names, idsOf, noneShared } = await demoPage(l);
// the shipped demo's pictures, each kept as a file named by what is in it, beside the fixture's
const SHIPPED = fs.readdirSync(path.join(ROOT, 'web', 'demo', 'media')).map(f => {
  const bytes = fs.readFileSync(path.join(ROOT, 'web', 'demo', 'media', f));
  return `${crypto.createHash('sha256').update(bytes).digest('hex')}${path.extname(f)}`;
});
const kept = () => [...SHIPPED, `${SUM}.png`].sort();

let shipped = '';
const fixtureAdds: string[] = [];

await c.check('with none added, the demo project has no id', async () => {
  assert.strictEqual(await remembered(), null);
});

await c.check('the demo as it ships lands as a project of its own, with its one folder and its boards', async () => {
  const id = await add();
  assert.ok(id, 'it answers with the new project’s id');
  shipped = id;
  const s = await stored(page),
    project = s.projects.find(p => p.id === id);
  assert.deepStrictEqual([project?.name, project?.color], ['Demo project', 'butter']);
  const folders = s.folders.filter(f => f.project === id);
  assert.deepStrictEqual(
    folders.map(f => f.name),
    ['Boards'],
  );
  assert.deepStrictEqual(await names(folders[0]?.id ?? ''), [
    'Start here',
    'Grow an idea',
    'Colours',
    'Booking flow',
    'Booking screen',
    'The feeling of the ripe week',
  ]);
  assert.strictEqual(await remembered(), id, 'it is the demo project now');
  const mine = await idsOf(id),
    start = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'demo', 'boards', 'start-here.json'), 'utf8'));
  const fileIds = [start.id, ...start.cards.map((x: { id: string }) => x.id)];
  noneShared(mine.ids, fileIds);
  const board = mine.onDisk.find(b => b.name === 'Start here');
  assert.deepStrictEqual(
    (Array.isArray(board?.cards) ? board.cards : []).map(x => rec(x).type),
    start.cards.map((x: { type: string }) => x.type),
    'every card is made, in the order of the file',
  );
});

await c.check(
  'every board of the demo opens with its title and read-me in view and clear of the sidebar, even one too big to fit',
  async () => {
    const names: string[] = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'web', 'demo', 'manifest.json'), 'utf8'),
    ).boards.map(
      (id: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'demo', 'boards', `${id}.json`), 'utf8')).name,
    );
    for (const name of names) {
      await page
        .locator('#boards .board-row', { hasText: new RegExp(`^${name}$`) })
        .first()
        .click();
      await quiet(page);
      const seen = await page.evaluate(() => {
        const board = window.__fenmyr.curBoard(),
          edges = (id: string | undefined) => {
            const r = id ? document.querySelector(`#cards [data-id="${id}"]`)?.getBoundingClientRect() : undefined;
            return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
          };
        return {
          name: board.name,
          side: document.querySelector('#side')?.getBoundingClientRect().right ?? 0,
          window: { w: window.innerWidth, h: window.innerHeight },
          title: edges(board.cards.find(x => x.type === 'bigTitle')?.id),
          readMe: edges(board.cards.find(x => x.type === 'note' && x.title === 'Read me')?.id),
        };
      });
      assert.strictEqual(seen.name, name);
      assert.ok(seen.title, `${name}: its title is drawn`);
      for (const [what, r] of [
        ['its title', seen.title],
        ['its Read me', seen.readMe],
      ] as const) {
        if (!r) continue;
        assert.ok(
          r.left >= seen.side,
          `${name}: ${what} is under the sidebar: it starts at ${r.left}, the sidebar ends at ${seen.side}`,
        );
        assert.ok(
          r.top >= 0 && r.bottom <= seen.window.h && r.right <= seen.window.w,
          `${name}: ${what} is in view: ${JSON.stringify(r)} in ${seen.window.w} by ${seen.window.h}`,
        );
      }
    }
  },
);

await c.check('a second add makes Demo project 2, sharing no project, folder, board, card or wire id', async () => {
  const id = await add();
  assert.ok(id && id !== shipped);
  const s = await stored(page);
  assert.deepStrictEqual(
    s.projects.filter(p => p.name.startsWith('Demo project')).map(p => p.name),
    ['Demo project', 'Demo project 2'],
  );
  noneShared((await idsOf(shipped)).ids, (await idsOf(id)).ids);
  assert.strictEqual(await remembered(), id, 'the remembered id follows the newest');
});

await c.check('boards come in the manifest’s order, and the one inside another comes with it', async () => {
  const id = await add('fixture/');
  assert.ok(id);
  fixtureAdds.push(id);
  const s = await stored(page),
    folder = s.folders.find(f => f.project === id),
    have = s.boards.filter(b => b.folder === folder?.id || b.parent),
    one = have.find(b => b.name === 'One'),
    inside = have.find(b => b.name === 'Inside One');
  assert.deepStrictEqual(
    await names(folder?.id ?? ''),
    ['Two', 'One', 'Three'],
    'Two, One, Three, as the manifest lists them',
  );
  assert.ok(one && inside?.parent === one.id, 'the board inside One has One as its parent');
  const mine = await idsOf(id),
    card = (b: Record<string, unknown>) => (Array.isArray(b.cards) ? b.cards.map(rec) : []);
  const oneFile = mine.onDisk.find(b => b.id === one.id);
  const canvas = oneFile && card(oneFile).find(x => x.type === 'canvas');
  assert.strictEqual(canvas?.board, inside.id, 'its Canvas card points at the new board');
  assert.strictEqual(inside.folder, folder?.id, 'in the folder');
});

await c.check(
  'every card, wire and Unsorted wire gets an id of its own, and what they point at moves with them',
  async () => {
    const first = fixtureAdds[0] ?? '';
    const id = await add('fixture/');
    assert.ok(id);
    fixtureAdds.push(id);
    const [a, b] = [await idsOf(first), await idsOf(id)];
    noneShared(a.ids, b.ids);
    for (const old of ['one-1', 'one-w1', 'one-g', 'one-tw', 'fx-one', 'fx-folder', 'demo-boards', 'demo-project'])
      assert.ok(!a.ids.includes(old) && !b.ids.includes(old), `${old} is nobody’s id`);
    const board = a.onDisk.find(x => x.name === 'One');
    assert.ok(board);
    const list = (k: string) => (Array.isArray(board[k]) ? board[k].map(rec) : []),
      cards = list('cards'),
      tray = list('tray'),
      ids = new Set(cards.map(x => String(x.id))),
      notes = cards.filter(x => x.type === 'note');
    const wire = list('wires')[0],
      loose = list('trayWires')[0];
    assert.ok(wire && ids.has(String(wire.a)) && ids.has(String(wire.b)), 'a wire joins two cards of the board');
    assert.ok(
      loose && tray.some(x => x.id === loose.a) && tray.some(x => x.id === loose.b),
      'an Unsorted wire joins two Unsorted cards',
    );
    const list2 = cards.find(x => x.type === 'collection'),
      kids = Array.isArray(list2?.kids) ? list2.kids : [];
    assert.ok(kids.length === 2 && kids.every(k => ids.has(String(k))), 'a collection holds cards of the board');
    assert.deepStrictEqual(
      Object.keys(rec(list2?.colOf)).sort(),
      [...kids].map(String).sort(),
      'and places the same ones',
    );
    const grouped = notes.filter(x => x.group);
    assert.ok(
      grouped.length === 2 && grouped[0]?.group === grouped[1]?.group && grouped[0]?.group !== 'one-g',
      'a group is a group of its own',
    );
  },
);

await c.check('a picture is kept as a file named by what is in it, and two adds make one file', async () => {
  const [first, second] = fixtureAdds;
  assert.ok(first && second);
  for (const id of [first, second]) {
    const board = (await idsOf(id)).onDisk.find(x => x.name === 'One'),
      image = (Array.isArray(board?.cards) ? board.cards : []).map(rec).find(x => x.type === 'image');
    assert.strictEqual(image?.src, `fenmyrmedia://media/${SUM}.png`, 'the card holds the address of the file');
    assert.ok(!JSON.stringify(board).includes('data:'), 'and no data: address is in the board');
  }
  assert.deepStrictEqual(pictures(), kept(), 'one file for each picture, its own bytes');
  assert.ok(fs.readFileSync(path.join(media, `${SUM}.png`)).equals(pixel));
});

await c.check('the media sweep keeps the pictures a saved board names, and takes one nothing names', async () => {
  const old = new Date(Date.now() - 5 * 86400 * 1000);
  fs.writeFileSync(path.join(media, 'decoy.png'), 'x');
  for (const f of pictures()) fs.utimesSync(path.join(media, f), old, old);
  await page.evaluate(() => Fenmyr.mediaSweep([]));
  assert.deepStrictEqual(pictures(), kept(), 'the sweep ran, and the demo’s pictures stay');
});

await c.check('once its project is deleted, no id is remembered', async () => {
  const last = fixtureAdds.at(-1) ?? '';
  assert.strictEqual(await remembered(), last);
  const s = await stored(page);
  await page.evaluate(
    async ([projects, folders, project]) => {
      await Fenmyr.saveFolders({
        projects: projects.filter(p => p.id !== project),
        folders: folders.filter(f => f.project !== project),
        order: {},
      });
      await window.__fenmyr.refreshBoards();
    },
    [s.projects, s.folders, last] as const,
  );
  assert.strictEqual(await remembered(), null);
});

await c.check('a project saved while the page was not looking is not lost to the add', async () => {
  const s = await stored(page);
  await page.evaluate(
    ([projects, folders]) =>
      Fenmyr.saveFolders({
        projects: [...projects, { id: 'elsewhere', name: 'Elsewhere', open: true }],
        folders,
        order: {},
      }),
    [s.projects, s.folders] as const,
  );
  const id = await add('fixture/');
  assert.ok(id);
  assert.ok(
    (await stored(page)).projects.some(p => p.id === 'elsewhere'),
    'Elsewhere is still a project',
  );
});

await c.check('two adds started together make two projects, the second beginning when the first is done', async () => {
  const before = (await stored(page)).projects.length;
  await page.evaluate(() => {
    Reflect.get(window, 'asked').splice(0);
    Reflect.set(window, 'lag', 25);
  });
  const [a, b] = await page.evaluate(() =>
    Promise.all([window.__fenmyr.addDemoProject('fixture/'), window.__fenmyr.addDemoProject('fixture/')]),
  );
  await page.evaluate(() => Reflect.deleteProperty(window, 'lag'));
  assert.ok(a && b && a !== b);
  assert.strictEqual((await stored(page)).projects.length, before + 2);
  assert.strictEqual(await remembered(), b, 'the second is the newest');
  const asked: string[] = await page.evaluate(() => Reflect.get(window, 'asked')),
    starts = asked.flatMap((u, i) => (u.endsWith('manifest.json') ? [i] : [])),
    firstPicture = asked.findIndex(u => u.endsWith('.png'));
  assert.strictEqual(starts.length, 2, 'each add reads the manifest');
  assert.ok((starts[1] ?? 0) > firstPicture, 'the second add reads nothing until the first has read its pictures');
});

await l.close();
c.done();

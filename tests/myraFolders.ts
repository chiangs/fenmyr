// Her folders.create: "make a folder called Shelves" makes what /folder makes, at the top of the project the person is
// in, or of the project she names, and she says so in the words /folder uses. A project that is not there is not made
// for it, and bad, empty and repeated names, or more than twelve, cost only themselves. Her rename leaves a linked
// project's Not synced as it is, and makes an unlinked project's marked folder an ordinary one. In Node: her reply runs
// through the effects the chat runs, on the browser's bridge, and what she says of it is the part of her line after her
// own words. That /folder says folderMade's words is tests/slashMake.ts, and her whole line is tests/myraBoards.ts.
import './support/nodePage.ts';
import assert from 'node:assert';
import type { Folder } from '../src/shared/model.ts';
import { session } from '../src/web/core/state.ts';
import { homeAt, openHome } from '../src/web/library/home.ts';
import { loadLib } from '../src/web/library/nesting.ts';
import { folderMade } from '../src/web/myra/madeLines.ts';
import { checks } from './support/checks.ts';
import { FOLDERS, PROJECTS } from './support/library.ts';
import { makes, reply, startOn, stored } from './support/libraryNode.ts';
import { startPage } from './support/nodePage.ts';

await startPage();
const c = checks();
const folderNames = async () => (await stored()).folders.map(f => f.name).sort();

await c.check('a name makes a folder at the top of this project, and she says it as /folder does', async () => {
  await startOn('a');
  let told: string[] = [];
  const made = await makes('folder', async () => {
    told = await reply({ say: 'Sure.', folders: { create: ['Shelves'] } });
  });
  assert.deepStrictEqual([made.project, made.parent ?? null], ['p1', null], 'at the top of Shop');
  assert.deepStrictEqual(told, [folderMade(made, 'Shelves')], 'the words /folder says');
  assert.deepStrictEqual(
    [session.board.id, homeAt, document.querySelectorAll('[contenteditable="true"]').length],
    ['a', null, 0],
    'the board stays and nothing is renamed',
  );
});

await c.check('a folder with the name of one is made with the next free name, and she says it was taken', async () => {
  await startOn('a');
  const told = await reply({ say: 'Sure.', folders: { create: ['Ideas'] } });
  assert.deepStrictEqual(told, ['I made the folder “Ideas 2” in “Shop”, as “Ideas” was taken ✦']);
});

await c.check('a project she names, in any case, is where it goes, and she says so', async () => {
  await startOn('a');
  const told = await reply({
    say: 'Sure.',
    folders: {
      create: [
        { name: 'Seeds', project: 'garden' },
        { name: 'Tills', project: 'Shop' },
      ],
    },
  });
  const lib = await stored();
  assert.strictEqual(
    lib.folders.find(f => f.name === 'Seeds')?.project,
    'p2',
    'in Garden, though the board is in Shop',
  );
  assert.strictEqual(lib.folders.find(f => f.name === 'Tills')?.project, 'p1');
  assert.deepStrictEqual(told, ['I made the folder “Seeds” in “Garden” ✦', 'I made the folder “Tills” in “Shop” ✦']);
});

await c.check('a project that is not there is not made, the folder is left out, and the rest are made', async () => {
  await startOn('a');
  const projects = (await stored()).projects.length;
  const told = await reply({ say: 'Sure.', folders: { create: [{ name: 'Lost', project: 'Nowhere' }, 'Found'] } });
  const lib = await stored();
  assert.strictEqual(lib.projects.length, projects, 'no project is made for it');
  assert.ok(!lib.folders.some(f => f.name === 'Lost'));
  assert.deepStrictEqual(told, [
    'There is no project called “Nowhere” yet, so I did not make the folder “Lost”.',
    'I made the folder “Found” in “Shop” ✦',
  ]);
});

await c.check(
  'with no project it is loose, as /folder makes it, and from a folder’s Home it goes beside it',
  async () => {
    await startOn('loose');
    let told: string[] = [];
    const loose = await makes('folder', async () => {
      told = await reply({ say: 'Sure.', folders: { create: ['Offcuts'] } });
    });
    assert.strictEqual(loose.project ?? null, null);
    assert.deepStrictEqual(told, ['I made the folder “Offcuts” ✦']);

    await startOn('a');
    openHome('folder:f3');
    const beside = await makes('folder', () => reply({ say: 'Sure.', folders: { create: ['Benches'] } }));
    assert.deepStrictEqual(
      [beside.project, beside.parent ?? null],
      ['p2', null],
      'at the top of Garden, not inside Tools',
    );
  },
);

await c.check('bad, empty and repeated entries are left out alone', async () => {
  await startOn('a');
  const before = await folderNames();
  await reply({
    say: 'Sure.',
    folders: {
      create: ['Alpha', '', null, 7, {}, { name: '' }, { project: 'Shop' }, 'alpha', { name: 'Beta', project: null }],
    },
  });
  assert.deepStrictEqual(
    (await folderNames()).filter(n => !before.includes(n)),
    ['Alpha', 'Beta'],
  );
});

await c.check('twelve are made from one reply and she says she left the rest out', async () => {
  await startOn('a');
  const before = await folderNames();
  const names = Array.from({ length: 20 }, (_, i) => `Drawer ${i + 1}`);
  const told = await reply({ say: 'Lots.', folders: { create: names } });
  assert.deepStrictEqual((await folderNames()).filter(n => !before.includes(n)).sort(), names.slice(0, 12).sort());
  assert.strictEqual(told.at(-1), 'I make up to 12 at a time, so I did not make the last 8.');
});

await c.check('sorting in the same reply still works on the folders she has just made', async () => {
  await startOn('a');
  await reply({
    say: 'Sorted.',
    folders: {
      create: ['Plans'],
      rename: [{ from: 'Plans', to: 'Designs' }],
      move: [{ board: 'b', folder: 'Designs' }],
    },
  });
  const lib = await stored();
  const designs = lib.folders.find(f => f.name === 'Designs');
  assert.ok(designs && !lib.folders.some(f => f.name === 'Plans 2'), 'made once and renamed');
  assert.strictEqual(lib.boards.find(b => b.id === 'b')?.folder, designs?.id, 'and the board was moved into it');
});

await c.check(
  'she can’t rename a linked project’s Not synced; in an unlinked one it is an ordinary folder',
  async () => {
    const mark: Folder = { id: 'ns', name: 'Not synced', project: 'p1', kind: 'notSynced' },
      rename = { say: 'Renamed.', folders: { rename: [{ from: 'Not synced', to: 'Private' }] } },
      ns = async () => (await stored()).folders.find(f => f.id === 'ns');
    await startOn('a', [mark]);
    await reply(rename);
    assert.deepStrictEqual(
      [(await ns())?.name, (await ns())?.kind],
      ['Private', undefined],
      'renamed, and just a folder',
    );
    await startOn('a', [mark]);
    const projects = PROJECTS.map(p => (p.id === 'p1' ? { ...p, repo: { path: '/code/shop' } } : p));
    await Fenmyr.saveFolders({ projects, folders: [...FOLDERS, mark], order: {} });
    await loadLib();
    await reply(rename);
    assert.deepStrictEqual([(await ns())?.name, (await ns())?.kind], ['Not synced', 'notSynced'], 'linked, it stays');
  },
);

c.done();
console.log('myraFolders: ok');

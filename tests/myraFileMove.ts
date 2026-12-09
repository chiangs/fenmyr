// Her folders.file and folders.move work on what is there and make no project. A folder that is not there is not made by
// file, and is made by move the way /folder makes one, with a line saying so; a project that is not there costs only its
// own entry. A name is looked for in the project the person is in first, so two projects that each have a "Boards"
// folder are not mixed up. For move a project she names is the only one looked in, and the folder is made there when it
// is not, numbered as /folder numbers it. In Node: her reply runs through the effects the chat runs, on the browser's
// bridge, and what she says of it is the part of her line after her own words.
import './support/nodePage.ts';
import assert from 'node:assert';
import type { Folder } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';
import { makes, reply, startOn, stored } from './support/libraryNode.ts';
import { startPage } from './support/nodePage.ts';

await startPage();
const c = checks();

// Shop's comes first in the list, so a name found across the library is Shop's whoever asks
const BOARDS: Folder[] = [
  { id: 'fb1', name: 'Boards', project: 'p1', open: true },
  { id: 'fb2', name: 'Boards', project: 'p2', open: true },
];
// the seeded library as it was: a in Ideas (Shop), b in Plants (Garden), loose in none
const on = (id: string) => startOn(id, BOARDS);
const projectOf = async (folder: string) => (await stored()).folders.find(f => f.id === folder)?.project ?? null;
const folderOf = async (board: string) => (await stored()).boards.find(b => b.id === board)?.folder ?? null;
const counts = async () => {
  const s = await stored();
  return [s.projects.length, s.folders.length];
};
const sort = (folders: object) => reply({ say: 'Sure.', folders });

await c.check('file puts a folder into the project she names, in any case, and null takes it out', async () => {
  await on('a');
  assert.deepStrictEqual(await sort({ file: [{ folder: 'tools', project: 'shop' }] }), [], 'nothing to tell');
  assert.strictEqual(await projectOf('f3'), 'p1', 'Tools moved from Garden to Shop');
  await sort({ file: [{ folder: 'Tools', project: null }] });
  assert.strictEqual(await projectOf('f3'), null, 'and out of its project');
});

await c.check('file leaves out a folder that is not there with a line, and makes nothing', async () => {
  await on('a');
  const before = await counts();
  const told = await sort({
    file: [
      { folder: 'Ghost', project: 'Shop' },
      { folder: 'Plants', project: 'Shop' },
    ],
  });
  assert.deepStrictEqual(await counts(), before, 'no folder is made for it');
  assert.strictEqual(await projectOf('f2'), 'p1', 'the other entry still applies');
  assert.deepStrictEqual(told, ['I could not find a folder called “Ghost”, so I did not move it.']);
});

await c.check('file makes no project: that entry is left out with the line folders.create uses', async () => {
  await on('a');
  const before = await counts();
  const told = await sort({
    file: [
      { folder: 'Tools', project: 'Nowhere' },
      { folder: 'Plants', project: 'Shop' },
    ],
  });
  assert.deepStrictEqual(await counts(), before, 'no project is made');
  assert.strictEqual(await projectOf('f3'), 'p2', 'Tools stays in Garden');
  assert.strictEqual(await projectOf('f2'), 'p1', 'the other entry still applies');
  assert.deepStrictEqual(told, ['There is no project called “Nowhere” yet, so I did not make the folder “Tools”.']);
});

await c.check(
  'file takes the Boards folder of the project the person is in, not the first in the library',
  async () => {
    await on('b');
    await sort({ file: [{ folder: 'Boards', project: 'Empty' }] });
    assert.deepStrictEqual([await projectOf('fb2'), await projectOf('fb1')], ['p3', 'p1'], 'Garden’s, not Shop’s');
  },
);

await c.check('file does not look in the project it is filing into', async () => {
  await on('a');
  await sort({ file: [{ folder: 'Boards', project: 'Garden' }] });
  assert.deepStrictEqual(
    [await projectOf('fb1'), await projectOf('fb2')],
    ['p2', 'p2'],
    'Shop’s moved, though Garden already has one',
  );
});

await c.check('move goes into the Boards folder of the project the person is in', async () => {
  await on('b');
  await sort({ move: [{ board: 'loose', folder: 'Boards' }] });
  assert.strictEqual(await folderOf('loose'), 'fb2', 'Garden’s, though Shop’s comes first');
  await on('a');
  await sort({ move: [{ board: 'loose', folder: 'Boards' }] });
  assert.strictEqual(await folderOf('loose'), 'fb1', 'and Shop’s when they are in Shop');
});

await c.check('the project move names is the one looked in, not the one the person is in', async () => {
  await on('a');
  const before = await counts();
  const told = await sort({ move: [{ board: 'loose', folder: 'Boards', project: 'garden' }] });
  assert.strictEqual(await folderOf('loose'), 'fb2');
  assert.deepStrictEqual(await counts(), before, 'nothing is made');
  assert.deepStrictEqual(told, []);
});

await c.check(
  'with a project named, a folder only another project has is made in it, numbered, and told as made',
  async () => {
    await on('a');
    let told: string[] = [];
    const made = await makes('folder', async () => {
      told = await sort({
        move: [
          { board: 'loose', folder: 'Tools', project: 'Shop' },
          { board: 'a', folder: 'tools', project: 'Shop' },
        ],
      });
    });
    assert.deepStrictEqual([made.name, made.project], ['Tools 2', 'p1'], 'in Shop, not Garden’s Tools');
    assert.deepStrictEqual([await folderOf('loose'), await folderOf('a')], [made.id, made.id], 'one folder for both');
    assert.strictEqual(await projectOf('f3'), 'p2', 'Garden’s Tools stays where it was');
    assert.deepStrictEqual(told, ['I made the folder “Tools 2” in “Shop”, as “Tools” was taken ✦']);
  },
);

await c.check('with a project named, the folder is not taken from the project the person is in', async () => {
  await on('a');
  let told: string[] = [];
  const made = await makes('folder', async () => {
    told = await sort({ move: [{ board: 'loose', folder: 'Ideas', project: 'Garden' }] });
  });
  assert.deepStrictEqual([made.name, made.project], ['Ideas 2', 'p2'], 'in Garden, though Shop has an Ideas');
  assert.strictEqual(await folderOf('loose'), made.id);
  assert.deepStrictEqual(told, ['I made the folder “Ideas 2” in “Garden”, as “Ideas” was taken ✦']);
});

await c.check('a folder only one project has is found from anywhere, and nothing is made', async () => {
  await on('a');
  const before = await counts();
  await sort({ move: [{ board: 'loose', folder: 'Tools' }] });
  assert.strictEqual(await folderOf('loose'), 'f3');
  assert.deepStrictEqual(await counts(), before);
});

await c.check(
  'a folder that is not there is made as /folder makes it, in the project she is in, and told',
  async () => {
    await on('b');
    let told: string[] = [];
    const made = await makes('folder', async () => {
      told = await sort({ move: [{ board: 'loose', folder: 'Cupboard' }] });
    });
    assert.deepStrictEqual([made.name, made.project, made.parent ?? null], ['Cupboard', 'p2', null]);
    assert.strictEqual(await folderOf('loose'), made.id, 'and the board is in it');
    assert.deepStrictEqual(told, ['I made the folder “Cupboard” in “Garden” ✦']);
  },
);

await c.check(
  'with a project named it is made there, once for two boards, and left loose with no project',
  async () => {
    await on('b');
    let told: string[] = [];
    const made = await makes('folder', async () => {
      told = await sort({
        move: [
          { board: 'loose', folder: 'Cupboard', project: 'Shop' },
          { board: 'a', folder: 'cupboard', project: 'Shop' },
        ],
      });
    });
    assert.strictEqual(made.project, 'p1', 'in Shop, though she is in Garden');
    assert.deepStrictEqual([await folderOf('loose'), await folderOf('a')], [made.id, made.id], 'one folder for both');
    assert.deepStrictEqual(told, ['I made the folder “Cupboard” in “Shop” ✦']);

    await on('loose');
    const loose = await makes('folder', async () => {
      told = await sort({ move: [{ board: 'a', folder: 'Shelf' }] });
    });
    assert.strictEqual(loose.project ?? null, null, 'loose, as /folder makes it for someone in no project');
    assert.deepStrictEqual(told, ['I made the folder “Shelf” ✦']);
  },
);

await c.check('move makes no project: that entry is left out with the line, and the rest still apply', async () => {
  await on('b');
  const before = await counts();
  const told = await sort({
    move: [
      { board: 'loose', folder: 'Boards', project: 'Nowhere' },
      { board: 'a', folder: 'Plants' },
    ],
  });
  assert.deepStrictEqual(await counts(), before, 'no project and no folder is made');
  assert.strictEqual(await folderOf('loose'), null, 'the board stays where it was');
  assert.strictEqual(await folderOf('a'), 'f2', 'the other entry still applies');
  assert.deepStrictEqual(told, ['There is no project called “Nowhere” yet, so I did not make the folder “Boards”.']);
});

await c.check('null takes a board out of its folder, as it did', async () => {
  await on('b');
  await sort({ move: [{ board: 'a', folder: null }] });
  assert.strictEqual(await folderOf('a'), null);
});

c.done();
console.log('myraFileMove: ok');

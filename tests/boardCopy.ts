// What a project keeps in its repo (#518): which boards, by the folders a person ticks; what the repo holds of each;
// the file it is written as; and how the kept boards sit. Plain Node.
import assert from 'node:assert';
import {
  boardCopy,
  boardCount,
  boardKeptIn,
  boardsIn,
  copyText,
  keptIn,
  projectFile,
} from '../src/shared/boardCopy.ts';
import type { Folder, Project } from '../src/shared/model.ts';
import { parseBoard, parseLibrary } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';

const c = checks();
const linked: Project = { id: 'p', name: 'P', repo: { path: '/r' } };
const folder = (id: string, more: Partial<Folder> = {}): Folder => ({ id, name: id, project: 'p', ...more });
const lib = {
  projects: [linked, { id: 'q', name: 'Q' }],
  folders: [
    folder('top'),
    folder('ticked', { repo: true }),
    folder('under', { parent: 'ticked' }),
    folder('out', { parent: 'ticked', repo: false }),
    folder('backIn', { parent: 'out', repo: true }),
    folder('code', { parent: 'out', kind: 'prototyping' }),
    folder('loopA', { parent: 'loopB' }),
    folder('loopB', { parent: 'loopA' }),
    { id: 'noRepo', name: 'n', project: 'q', repo: true },
  ],
  order: { ticked: ['b2', 'b1'], top: ['b3'] },
};
const kept = (id: string) => keptIn(lib, id)?.id ?? null;

await c.check('a folder is kept when it is ticked, or sits in one, and a top folder starts unticked', () => {
  assert.deepStrictEqual(['top', 'ticked', 'under', 'out', 'backIn', 'loopA', 'nowhere'].map(kept), [
    null,
    'p',
    'p',
    null,
    'p',
    null,
    null,
  ]);
});
await c.check('a prototyping folder is always kept, and nothing is kept in a project with no repo', () => {
  assert.deepStrictEqual([kept('code'), kept('noRepo')], ['p', null]);
});
await c.check('a board inside a board goes where the outermost one does', () => {
  const boards = [
    { id: 'outer', folder: 'ticked' },
    { id: 'inner', folder: 'top', parent: 'outer' },
    { id: 'orphan', folder: 'top', parent: 'gone' },
    { id: 'x', folder: 'ticked', parent: 'y' },
    { id: 'y', folder: 'top', parent: 'x' },
  ];
  assert.strictEqual(boardKeptIn(lib, boards, 'inner')?.id, 'p');
  assert.strictEqual(boardKeptIn(lib, boards, 'orphan'), null, 'a parent that is gone leaves it at the top');
  assert.doesNotThrow(() => boardKeptIn(lib, boards, 'x'), 'a loop ends');
});

const board = {
  id: 'b1',
  v: 12,
  name: 'Plan',
  folder: 'ticked',
  view: { x: 1, y: 2, z: 1 },
  chat: [{ role: 'user', text: 'secret' }],
  chats: [],
  chatDraft: 'half',
  vaultAccess: ['v1'],
  kind: 'prototype',
  proto: { dir: 'prototypes/plan', stack: 'react' },
  fromLater: { kept: true },
  cards: [
    { id: 'n', type: 'note', x: 0, y: 0, w: 1, h: 1, body: 'Hi', ord: '1' },
    {
      id: 'vn',
      type: 'vaultNote',
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      vault: 'Notes',
      path: 'a.md',
      excerpt: 'private words',
      props: [['k', 'v']],
    },
    { id: 'vd', type: 'video', x: 0, y: 0, w: 1, h: 1, src: 'fenmyrmedia://media/abc.webm', poster: 'x' },
    { id: 'im', type: 'image', x: 0, y: 0, w: 1, h: 1, src: 'fenmyrmedia://media/def.png', capture: { sha: 'abc' } },
  ],
  tray: [],
  wires: [],
};

await c.check('the copy has none of this computer’s part, nor a vault note’s words or a video', () => {
  const copy = boardCopy(board);
  for (const k of ['view', 'chat', 'chats', 'chatDraft', 'vaultAccess']) assert(!(k in copy), k);
  const cards = Object.fromEntries((Array.isArray(copy.cards) ? copy.cards : []).map(x => [x.id, x]));
  assert.deepStrictEqual(
    [cards.vn.excerpt, cards.vn.props, cards.vn.notIncluded, cards.vn.vault, cards.vn.path],
    [undefined, undefined, true, 'Notes', 'a.md'],
    'the vault note goes with where to read it again',
  );
  assert.deepStrictEqual([cards.vd.src, cards.vd.poster, cards.vd.notIncluded], [undefined, undefined, true]);
});
await c.check('and keeps what names this same repo, a picture, and what a newer build wrote', () => {
  const copy = boardCopy(board);
  const cards = Object.fromEntries((Array.isArray(copy.cards) ? copy.cards : []).map(x => [x.id, x]));
  assert.deepStrictEqual([copy.kind, copy.proto, copy.fromLater], [board.kind, board.proto, board.fromLater]);
  assert.deepStrictEqual([cards.im.src, cards.im.capture], ['fenmyrmedia://media/def.png', { sha: 'abc' }]);
  assert.strictEqual(cards.n.ord, '1', 'and its order keys');
});
await c.check('the file is the same bytes however the keys were ordered, with id first, one field to a line', () => {
  const text = copyText(boardCopy(board));
  const shuffled = Object.fromEntries(Object.entries(board).reverse());
  assert.strictEqual(copyText(boardCopy(shuffled)), text);
  assert(text.startsWith('{\n  "id": "b1",\n'), 'id first');
  assert(text.endsWith('}\n'));
  assert(text.includes('\n      "body": "Hi",\n'), 'a card’s field is a line of its own');
});
await c.check('a copy reads back as a board', () => {
  const read = parseBoard(JSON.parse(copyText(boardCopy(board))));
  assert(read);
  assert.deepStrictEqual(
    read.cards?.map(x => x.id),
    board.cards.map(x => x.id),
  );
});

await c.check('the project file holds the kept folders as every computer has them, their order and what left', () => {
  const withOpen = { ...lib, folders: lib.folders.map(f => (f.id === 'out' ? f : { ...f, open: true })) };
  const file = projectFile(withOpen, linked, { zz: 'deleted', aa: 'unticked' });
  assert.deepStrictEqual(
    file.folders.map(f => [f.id, f.parent]),
    [
      ['ticked', null],
      ['under', 'ticked'],
      ['backIn', null],
      ['code', null],
    ],
    'a parent that isn’t kept is left out',
  );
  assert(
    file.folders.every(f => !('open' in f) && !('project' in f)),
    'nothing of this computer, nor the project it is',
  );
  assert.deepStrictEqual(file.order, { ticked: ['b2', 'b1'] });
  assert.deepStrictEqual(Object.keys(file.gone), ['aa', 'zz']);
});
await c.check('the tick is read as a yes or a no, and a newer build’s value is kept aside', () => {
  const read = parseLibrary({
    projects: [],
    folders: [
      { id: 'a', name: 'a', repo: true },
      { id: 'b', name: 'b', repo: 1 },
      { id: 'c', name: 'c', repo: 'later' },
    ],
  });
  assert.deepStrictEqual(
    read.folders.map(f => [f.repo, f.newer]),
    [
      [true, undefined],
      [undefined, undefined],
      [undefined, { repo: { was: 'later' } }],
    ],
  );
});
await c.check('git’s changes say which boards join, change and leave the repo', () => {
  const changed = [
    { path: 'fenmyr/boards/a.json', change: 'untracked' },
    { path: 'fenmyr/boards/b.json', change: 'added' },
    { path: 'fenmyr/boards/c.json', change: 'modified' },
    { path: 'fenmyr/boards/d.json', change: 'deleted' },
    { path: 'fenmyr/media/e.png', change: 'untracked' },
    { path: 'fenmyr/project.json', change: 'modified' },
    { path: 'prototypes/one/index.html', change: 'modified' },
    { path: 'fenmyr/boards/deeper/f.json', change: 'added' },
  ] as const;
  assert.deepStrictEqual(boardsIn(changed), { joining: ['a', 'b'], changing: ['c'], leaving: ['d'] });
  assert.strictEqual(boardCount(changed), 4);
});
c.done();

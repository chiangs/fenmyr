// What a linked project's repo holds (#518): what of each board, the file it is written as, and how its boards sit,
// with every folder but Not synced and what it holds. Which boards those are is tests/boardHome.ts's. Plain Node.
import assert from 'node:assert';
import { boardCopy, boardCount, boardsIn, copyText, projectFile } from '../src/shared/boardCopy.ts';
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
    folder('under', { parent: 'top' }),
    folder('ns', { kind: 'notSynced' }),
    folder('inNs', { parent: 'ns' }),
    folder('code', { kind: 'prototyping' }),
    { id: 'elsewhere', name: 'n', project: 'q' },
  ],
  order: { top: ['b2', 'b1'], ns: ['b3'], inNs: ['b4'] },
};

const board = {
  id: 'b1',
  v: 12,
  name: 'Plan',
  folder: 'top',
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

await c.check('the project file holds every folder but Not synced, as every computer has them, and what left', () => {
  const withOpen = { ...lib, folders: lib.folders.map(f => ({ ...f, open: true })) };
  const file = projectFile(withOpen, linked, { zz: 'deleted', aa: 'notSynced' });
  assert.deepStrictEqual(
    file.folders.map(f => [f.id, f.parent]),
    [
      ['top', null],
      ['under', 'top'],
      ['code', null],
    ],
    'Not synced and what it holds are this computer’s, and another project’s folder isn’t this one’s',
  );
  assert(
    file.folders.every(f => !('open' in f) && !('project' in f)),
    'nothing of this computer, nor the project it is',
  );
  assert.deepStrictEqual(file.order, { top: ['b2', 'b1'] });
  assert.deepStrictEqual(Object.keys(file.gone), ['aa', 'zz']);
});
await c.check('Not synced is read as a kind, an old tick is dropped, and a newer build’s kind is kept aside', () => {
  const read = parseLibrary({
    projects: [],
    folders: [
      { id: 'a', name: 'a', kind: 'notSynced' },
      { id: 'b', name: 'b', repo: true },
      { id: 'c', name: 'c', kind: 'later' },
    ],
  });
  assert.deepStrictEqual(
    read.folders.map(f => [f.kind, 'repo' in f, f.newer]),
    [
      ['notSynced', false, undefined],
      [undefined, false, undefined],
      [undefined, false, { kind: { was: 'later' } }],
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

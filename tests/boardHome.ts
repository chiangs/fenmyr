// Where a board lives (#518): in its linked project's repo, except in that project's Not synced folder, at any depth and
// for the boards inside a board there too; a prototyping folder is always in; anything not in a linked project is in
// Fenmyr's folder. Not synced counts only as a marked folder at the top of a linked project, so in an unlinked project
// it is ordinary. Which linked projects still need their Not synced folder, and how a stray mark is settled. Plain Node.
import assert from 'node:assert';
import {
  actsNotSynced,
  dropMark,
  homeOf,
  inNotSynced,
  lackingNotSynced,
  notSyncedOf,
  settleNotSynced,
} from '../src/shared/boardHome.ts';
import type { Folder, Project } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';

const c = checks();
const linked: Project = { id: 'p', name: 'P', repo: { path: '/code/p' } },
  unlinked: Project = { id: 'q', name: 'Q' },
  other: Project = { id: 'r', name: 'R', repo: { path: '/code/r' } };
const folder = (id: string, more: Partial<Folder> = {}): Folder => ({ id, name: id, project: 'p', ...more });
const lib = {
  projects: [linked, unlinked, other],
  folders: [
    folder('top'),
    folder('sub', { parent: 'top' }),
    folder('ns', { kind: 'notSynced' }),
    folder('nsSub', { parent: 'ns' }),
    folder('nsDeep', { parent: 'nsSub' }),
    folder('code', { kind: 'prototyping' }),
    folder('codeInNs', { parent: 'ns', kind: 'prototyping' }),
    folder('loopA', { parent: 'loopB' }),
    folder('loopB', { parent: 'loopA' }),
    { id: 'plain', name: 'plain', project: 'q' },
    { id: 'gone', name: 'gone', project: 'nowhere' },
    { id: 'loose', name: 'loose' },
  ],
};
const boards = [
  { id: 'atTop', folder: 'top' },
  { id: 'inSub', folder: 'sub' },
  { id: 'inNs', folder: 'ns' },
  { id: 'deepInNs', folder: 'nsDeep' },
  { id: 'canvasOfNs', folder: 'top', parent: 'inNs' },
  { id: 'canvasDeeper', folder: 'top', parent: 'canvasOfNs' },
  { id: 'canvasOfTop', folder: 'ns', parent: 'atTop' },
  { id: 'proto', folder: 'code' },
  { id: 'protoInNs', folder: 'codeInNs' },
  { id: 'unlinked', folder: 'plain' },
  { id: 'noProject', folder: 'loose' },
  { id: 'looseBoard', folder: null },
  { id: 'orphan', folder: 'top', parent: 'missing' },
  { id: 'loopX', folder: 'top', parent: 'loopY' },
  { id: 'loopY', folder: 'ns', parent: 'loopX' },
  { id: 'inLoop', folder: 'loopA' },
  { id: 'lostProject', folder: 'gone' },
];
const where = (id: string) => {
  const h = homeOf(lib, boards, id);
  return h.kind === 'repo' ? `${h.project}:${h.root}` : 'fenmyr';
};
const REPO = 'p:/code/p';

await c.check('a board at the top of a linked project, or in a folder inside it, lives in its repo', () => {
  assert.deepStrictEqual(['atTop', 'inSub'].map(where), [REPO, REPO]);
});
await c.check('a board in Not synced, or in a folder at any depth inside it, lives in Fenmyr’s folder', () => {
  assert.deepStrictEqual(['inNs', 'deepInNs'].map(where), ['fenmyr', 'fenmyr']);
});
await c.check('a board inside a board goes where the outermost one does', () => {
  assert.deepStrictEqual(['canvasOfNs', 'canvasDeeper', 'canvasOfTop'].map(where), ['fenmyr', 'fenmyr', REPO]);
});
await c.check('a prototyping folder’s boards are always in the repo, since their code is', () => {
  assert.deepStrictEqual(['proto', 'protoInNs'].map(where), [REPO, REPO]);
});
await c.check('a board in an unlinked project, in no project, or in no folder lives in Fenmyr’s folder', () => {
  assert.deepStrictEqual(['unlinked', 'noProject', 'looseBoard', 'lostProject', 'nobody'].map(where), [
    'fenmyr',
    'fenmyr',
    'fenmyr',
    'fenmyr',
    'fenmyr',
  ]);
});
await c.check('a parent board that is gone leaves it at the top, and a loop ends', () => {
  assert.strictEqual(where('orphan'), REPO);
  assert.doesNotThrow(() => [where('loopX'), where('inLoop')]);
  assert.strictEqual(where('inLoop'), REPO, 'folders in a loop are still the project’s');
});
await c.check('Not synced is known at any depth', () => {
  assert.deepStrictEqual(
    ['ns', 'nsSub', 'nsDeep', 'top', 'loopA', null].map(id => inNotSynced(lib, id)),
    [true, true, true, false, false, false],
  );
});
await c.check('a linked project lacks its Not synced folder until it has one at its top', () => {
  assert.strictEqual(notSyncedOf(lib.folders, 'p')?.id, 'ns');
  assert.deepStrictEqual(
    lackingNotSynced(lib).map(p => p.id),
    ['r'],
    'an unlinked project needs none, and a linked one with one needs no second',
  );
  const nested = {
    ...lib,
    folders: [folder('holder', { project: 'r' }), folder('n2', { project: 'r', parent: 'holder', kind: 'notSynced' })],
  };
  assert.deepStrictEqual(
    lackingNotSynced(nested).map(p => p.id),
    ['p', 'r'],
    'one inside another folder isn’t the project’s',
  );
});
await c.check('only a marked folder at the top of a linked project acts as Not synced, by itself or by id', () => {
  const marks = {
    projects: [linked, unlinked],
    folders: [
      folder('ns', { kind: 'notSynced' }),
      folder('holder'),
      folder('nested', { parent: 'holder', kind: 'notSynced' }),
      { id: 'dormant', name: 'Not synced', project: 'q', kind: 'notSynced' as const },
      { id: 'lost', name: 'Not synced', project: 'nowhere', kind: 'notSynced' as const },
      { id: 'none', name: 'Not synced', kind: 'notSynced' as const },
    ],
  };
  assert.deepStrictEqual(
    marks.folders.map(f => actsNotSynced(marks, f)),
    [true, false, false, false, false, false],
  );
  assert.deepStrictEqual(
    ['ns', 'dormant', 'missing'].map(id => actsNotSynced(marks, id)),
    [true, false, false],
  );
  const placed = [
    { id: 'inNested', folder: 'nested' },
    { id: 'inDormant', folder: 'dormant' },
  ];
  assert.deepStrictEqual(
    placed.map(b => homeOf(marks, placed, b.id).kind),
    ['repo', 'fenmyr'],
    'a marked folder inside another is in the repo with the rest; an unlinked project is all in Fenmyr’s folder',
  );
  assert.deepStrictEqual(
    ['nested', 'dormant'].map(id => inNotSynced(marks, id)),
    [false, false],
  );
});
await c.check('a renamed or moved folder drops its mark, and an ordinary one keeps its kind', () => {
  const ns: Folder = folder('ns', { kind: 'notSynced' }),
    code: Folder = folder('code', { kind: 'prototyping' });
  dropMark(ns);
  dropMark(code);
  assert.deepStrictEqual([ns.kind, code.kind], [undefined, 'prototyping']);
});
await c.check('settling keeps one mark per project at its top, and loses no board to the repo', () => {
  const settled = {
    projects: [linked, other],
    folders: [
      folder('first', { kind: 'notSynced' }),
      folder('second', { kind: 'notSynced' }),
      folder('plainTop'),
      folder('nested', { parent: 'plainTop', kind: 'notSynced' }),
      folder('theirs', { project: 'r', kind: 'notSynced' }),
      { id: 'lost', name: 'Not synced', project: 'nowhere', kind: 'notSynced' as const },
    ],
  };
  assert.strictEqual(settleNotSynced(settled), true);
  assert.deepStrictEqual(
    settled.folders.map(f => [f.id, f.kind ?? null, f.parent ?? null]),
    [
      ['first', 'notSynced', null],
      ['second', null, 'first'],
      ['plainTop', null, null],
      ['nested', null, 'plainTop'],
      ['theirs', 'notSynced', null],
      ['lost', null, null],
    ],
  );
  const kept = [{ id: 'inSecond', folder: 'second' }];
  assert.strictEqual(homeOf(settled, kept, 'inSecond').kind, 'fenmyr', 'the second’s boards are still Not synced');
  assert.deepStrictEqual(lackingNotSynced(settled), [], 'each linked project adopts the one it has');
  assert.strictEqual(settleNotSynced(settled), false, 'and a second time changes nothing');
});
c.done();

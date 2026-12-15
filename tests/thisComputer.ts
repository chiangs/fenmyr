// What stays on this computer is taken out of a board, a project and a folder, and nothing else is: a field this build
// doesn't know goes with the rest. tsc fails on a field of a board, a project or a folder that the table leaves out.
// Plain Node.
import assert from 'node:assert';
import { sharedBoard, sharedFolder, sharedProject } from '../src/shared/thisComputer.ts';
import { checks } from './support/checks.ts';

const c = checks();
const grant = [{ vault: 'v1', folders: [''], ai: true, write: false, writeTo: '' }];

await c.check('a board loses its view, its chats and its vault access', () => {
  const board = {
    id: 'b',
    v: 11,
    name: 'Plans',
    cards: [{ id: 'n', type: 'note' }],
    wires: [],
    tray: [],
    folder: 'f',
    view: { x: 1, y: 2, z: 1 },
    chat: [{ who: 'me', text: 'hi', t: 1 }],
    chats: [],
    chatDraft: { text: 'half' },
    vaultAccess: grant,
    kind: 'prototype',
    proto: { dir: 'prototypes/plans', stack: 'react' },
    fromLater: 1,
  };
  const { view: _v, chat: _c, chats: _cs, chatDraft: _d, vaultAccess: _a, ...shared } = board;
  assert.deepStrictEqual(sharedBoard(board), shared);
});

await c.check('a project loses whether it is open, its vaults, its repo’s folder and the gh login', () => {
  const project = {
    id: 'p',
    name: 'Garden',
    open: true,
    vaults: grant,
    repo: { path: '/home/me/garden', github: { owner: 'me', name: 'garden', account: 'me-work' } },
    fromLater: 1,
  };
  assert.deepStrictEqual(sharedProject(project), {
    id: 'p',
    name: 'Garden',
    repo: { github: { owner: 'me', name: 'garden' } },
    fromLater: 1,
  });
  assert.deepStrictEqual(project.repo.path, '/home/me/garden', 'and the project it was given is left as it was');
});

await c.check('a folder loses whether it is open', () => {
  assert.deepStrictEqual(sharedFolder({ id: 'f', name: 'Plans', project: 'p', open: true, kind: 'prototyping' }), {
    id: 'f',
    name: 'Plans',
    project: 'p',
    kind: 'prototyping',
  });
});

c.done();

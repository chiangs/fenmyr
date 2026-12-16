// Every row of the rule for moving boards and folders: move, copy to another project, or refuse with a reason.
import assert from 'node:assert';
import type { Folder, Project } from '../src/shared/model.ts';
import { placeBoard, placeFolder } from '../src/shared/placement.ts';

const acme: Project = { id: 'acme', name: 'Acme', repo: { path: '/code/acme' } },
  lion: Project = { id: 'lion', name: 'Lioness', repo: { path: '/code/lion' } },
  bare: Project = { id: 'bare', name: 'Personal' };
const protoA: Folder = { id: 'pa', name: 'Prototypes', project: 'acme', kind: 'prototyping' },
  protoA2: Folder = { id: 'pa2', name: 'More', project: 'acme', kind: 'prototyping' },
  plainA: Folder = { id: 'fa', name: 'Planning', project: 'acme' },
  protoL: Folder = { id: 'pl', name: 'Prototypes', project: 'lion', kind: 'prototyping' },
  protoB: Folder = { id: 'pb', name: 'Prototypes', project: 'bare', kind: 'prototyping' },
  holder: Folder = { id: 'h', name: 'Holder', project: 'acme' },
  nested: Folder = { id: 'n', name: 'Nested', project: 'acme', parent: 'h', kind: 'prototyping' },
  notSyncedA: Folder = { id: 'nsa', name: 'Not synced', project: 'acme', kind: 'notSynced' },
  inNotSynced: Folder = { id: 'ins', name: 'Drafts', project: 'acme', parent: 'nsa' };
const lib = {
  projects: [acme, lion, bare],
  folders: [protoA, protoA2, plainA, protoL, protoB, holder, nested, notSyncedA, inNotSynced],
};
const proto = { kind: 'prototype', folder: 'pa' },
  plain = { folder: 'fa' };

assert.deepStrictEqual(placeBoard(lib, proto, protoA2), { kind: 'move' }, 'a prototype moves within its project');
assert.match(String(Reflect.get(placeBoard(lib, proto, plainA), 'why')), /live in prototyping folders/);
assert.match(
  String(Reflect.get(placeBoard(lib, proto, null), 'why')),
  /live in prototyping folders/,
  'or out of folders',
);
assert.deepStrictEqual(placeBoard(lib, proto, protoL), { kind: 'copy', to: lion }, 'to a linked project it copies');
const toBare = placeBoard(lib, proto, protoB);
assert.ok(
  toBare.kind === 'blocked' && toBare.link === bare && /Link “Personal”/.test(toBare.why),
  'an unlinked one asks for a repo',
);
assert.match(String(Reflect.get(placeBoard(lib, plain, protoA), 'why')), /hold only prototype boards/);
assert.deepStrictEqual(placeBoard(lib, plain, plainA), { kind: 'move' }, 'plain boards move as before');
assert.deepStrictEqual(placeBoard(lib, plain, null), { kind: 'move' });

assert.deepStrictEqual(
  placeFolder(lib, protoA, plainA, null),
  { kind: 'move' },
  'a prototyping folder moves within its project',
);
assert.deepStrictEqual(
  placeFolder(lib, protoA, null, 'lion'),
  { kind: 'copy', to: lion },
  'and copies to a linked one',
);
assert.ok(placeFolder(lib, protoA, null, 'bare').kind === 'blocked', 'but not to an unlinked one');
assert.match(
  String(Reflect.get(placeFolder(lib, protoA, null, null), 'why')),
  /project with a repo/,
  'nor out of projects',
);
assert.match(String(Reflect.get(placeFolder(lib, plainA, protoA2, null), 'why')), /hold only prototype boards/);
assert.match(
  String(Reflect.get(placeFolder(lib, holder, null, 'lion'), 'why')),
  /Drag each prototyping folder/,
  'a folder holding prototypes stays put',
);
assert.deepStrictEqual(placeFolder(lib, holder, null, 'acme'), { kind: 'move' }, 'within its own project it moves');
assert.deepStrictEqual(placeFolder(lib, plainA, null, 'lion'), { kind: 'move' }, 'plain folders move as before');

// Not synced: what goes in stays on this computer, so a prototype, whose code is in the repo, never does
const STAY = 'Prototype boards stay in the repo, so their builds can be undone.';
assert.deepStrictEqual(placeBoard(lib, plain, notSyncedA), { kind: 'move' }, 'a plain board goes into Not synced');
assert.deepStrictEqual(placeBoard(lib, plain, inNotSynced), { kind: 'move' }, 'and into a folder inside it');
assert.deepStrictEqual(placeBoard(lib, proto, notSyncedA), { kind: 'blocked', why: STAY }, 'a prototype board doesn’t');
assert.deepStrictEqual(placeBoard(lib, proto, inNotSynced), { kind: 'blocked', why: STAY }, 'nor deeper in');
assert.deepStrictEqual(placeFolder(lib, plainA, notSyncedA, null), { kind: 'move' }, 'a folder goes into it');
assert.deepStrictEqual(placeFolder(lib, plainA, inNotSynced, null), { kind: 'move' }, 'and into a folder inside it');
assert.deepStrictEqual(
  placeFolder(lib, protoA, notSyncedA, null),
  { kind: 'blocked', why: STAY },
  'a prototyping folder doesn’t',
);
assert.deepStrictEqual(
  placeFolder(lib, holder, inNotSynced, null),
  { kind: 'blocked', why: STAY },
  'nor a folder that holds one',
);
const STAYS = { kind: 'blocked', why: 'Not synced stays at the top of its project.' };
assert.deepStrictEqual(placeFolder(lib, notSyncedA, plainA, null), STAYS, 'Not synced goes inside no folder');
assert.deepStrictEqual(placeFolder(lib, notSyncedA, protoA, null), STAYS, 'not even a prototyping one');
assert.deepStrictEqual(placeFolder(lib, notSyncedA, null, 'lion'), STAYS, 'nor to another project');
assert.deepStrictEqual(placeFolder(lib, notSyncedA, null, null), STAYS, 'nor out of its project');
assert.deepStrictEqual(
  placeFolder(lib, notSyncedA, null, 'acme'),
  { kind: 'move' },
  'its own project’s top is its place',
);

// in a project with no repo the marked folder is an ordinary one: it moves anywhere, and what goes in is as anywhere else
const dormant: Folder = { id: 'nsb', name: 'Not synced', project: 'bare', kind: 'notSynced' },
  plainB: Folder = { id: 'fb', name: 'Notes', project: 'bare' },
  unlinked = { projects: [acme, bare], folders: [plainA, protoB, plainB, dormant] };
assert.deepStrictEqual(placeFolder(unlinked, dormant, plainB, null), { kind: 'move' }, 'it goes inside a folder');
assert.deepStrictEqual(placeFolder(unlinked, dormant, null, 'acme'), { kind: 'move' }, 'and to another project');
assert.deepStrictEqual(placeFolder(unlinked, dormant, null, null), { kind: 'move' }, 'and out of projects');
assert.match(
  String(Reflect.get(placeBoard(unlinked, proto, dormant), 'why')),
  /live in prototyping folders/,
  'a prototype board is refused as it is from any ordinary folder',
);
console.log('PLACEMENT OK');

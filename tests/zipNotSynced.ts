// A project's Not synced folder in a Fenmyr zip, with no app running: a project zip keeps the folder's mark, read back
// from the zip itself, and the folder comes in as the new project's Not synced; no other kind of folder is marked by a
// zip made by hand. A folder zip, which lands in some other place, and a mark anywhere but the project's top bring in
// none, and of two at the top only the first counts.
import assert from 'node:assert';
import { foldersOut, makeManifest, notSyncedIn, readManifest, readZip } from '../src/shared/fenmyrZip.ts';
import type { Folder } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';
import { board, build, zipOf } from './support/zipKit.ts';

const c = checks();
const LEFT = { videos: 0, chats: false, vaultText: 0, missingCanvases: 0 };
const library: Folder[] = [
  { id: 'ns', name: 'Not synced', project: 'p1', kind: 'notSynced' },
  { id: 'ideas', name: 'Ideas', project: 'p1' },
  { id: 'code', name: 'Prototypes', project: 'p1', kind: 'prototyping' },
];
const projectZip = (folders: unknown[]) =>
  readManifest({
    ...makeManifest({ kind: 'project', id: 'p1' }, { boards: [], media: [], left: LEFT }, build),
    projects: [{ id: 'p1', name: 'Acme' }],
    folders,
  });

await c.check('a project zip keeps the mark on Not synced, and only there', () => {
  assert.deepStrictEqual(
    foldersOut(library).map(f => [f.id, f.kind ?? null]),
    [
      ['ns', 'notSynced'],
      ['ideas', null],
      ['code', null],
    ],
  );
});

await c.check('the mark comes back from the zip, and its folder comes in as Not synced', () => {
  const manifest = makeManifest(
      { kind: 'project', id: 'p1' },
      { boards: ['plan'], media: [], left: LEFT, projects: [{ id: 'p1', name: 'Acme' }], folders: foldersOut(library) },
      build,
    ),
    opened = readZip(zipOf(manifest, { plan: board('plan', { folder: 'ns' }) }));
  assert.ok(opened.ok, 'the zip opens');
  assert.deepStrictEqual(
    opened.value.manifest.folders.filter(f => f.kind).map(f => f.id),
    ['ns'],
  );
  assert.strictEqual(opened.value.boards[0]?.folder, 'ns', 'its board is still in it');
  assert.strictEqual(notSyncedIn(opened.value.manifest), 'ns');
});

await c.check('a zip made by hand marks no folder with any other kind', () => {
  const read = projectZip([
    { id: 'a', name: 'A', project: 'p1', parent: null, kind: 'prototyping' },
    { id: 'b', name: 'B', project: 'p1', parent: null, kind: 'something' },
  ]);
  assert.ok(read.ok);
  assert.deepStrictEqual(
    read.value.folders.map(f => f.kind ?? null),
    [null, null],
  );
});

await c.check('a folder zip brings in no mark, nor one below the top, and of two at the top only the first', () => {
  const folderZip = readManifest({
    ...makeManifest({ kind: 'folder', id: 'ns' }, { boards: [], media: [], left: LEFT }, build),
    folders: [{ id: 'ns', name: 'Not synced', project: null, parent: null, kind: 'notSynced' }],
  });
  assert.ok(folderZip.ok);
  assert.strictEqual(notSyncedIn(folderZip.value), undefined, 'a folder zip');
  const nested = projectZip([
    { id: 'top', name: 'Top', project: 'p1', parent: null },
    { id: 'in', name: 'Not synced', project: 'p1', parent: 'top', kind: 'notSynced' },
  ]);
  assert.ok(nested.ok);
  assert.strictEqual(notSyncedIn(nested.value), undefined, 'one inside another folder');
  const two = projectZip([
    { id: 'one', name: 'Not synced', project: 'p1', parent: null, kind: 'notSynced' },
    { id: 'two', name: 'Not synced', project: 'p1', parent: null, kind: 'notSynced' },
  ]);
  assert.ok(two.ok);
  assert.strictEqual(notSyncedIn(two.value), 'one', 'the first of two');
});

c.done();

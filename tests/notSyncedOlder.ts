// A linked project's Not synced folder survives a trip through an older Fenmyr. beta.4 and earlier keep a folder's fields
// but drop a kind they don't know, and saving the library there would leave an ordinary folder, whose boards this build
// then moves into the repo for the next commit. The mark is written a second time, as a field beta.4 keeps.
import assert from 'node:assert';
import { actsNotSynced, dropMark, homeOf, lackingNotSynced } from '../src/shared/boardHome.ts';
import { parseLibrary } from '../src/shared/model.ts';
import { storedLibrary } from '../src/shared/stored.ts';
import { checks } from './support/checks.ts';

const c = checks();

const written = {
  projects: [{ id: 'p', name: 'Project', repo: { path: '/home/someone/project' } }],
  folders: [
    { id: 'ns', name: 'Not synced', project: 'p', kind: 'notSynced' },
    { id: 'code', name: 'Prototyping', project: 'p', kind: 'prototyping' },
    { id: 'ideas', name: 'Ideas', project: 'p' },
  ],
  order: {},
};

// what beta.4's readFolder does to each folder before it saves the library again
const beta4 = (lib: unknown) => {
  const raw = JSON.parse(JSON.stringify(lib));
  for (const f of raw.folders) if (f.kind !== 'prototyping') delete f.kind;
  return raw;
};
type Written = { folders: ({ id: string } & Record<string, unknown>)[] };
const onDisk = (lib: unknown): Written => JSON.parse(JSON.stringify(storedLibrary(lib, undefined)));
const folder = <T extends { id: string }>(lib: { folders: T[] }, id: string) => lib.folders.find(f => f.id === id);

await c.check('a Not synced folder is written with its mark twice, and no other folder is', () => {
  const disk = onDisk(written);
  assert.deepStrictEqual(folder(disk, 'ns'), {
    id: 'ns',
    name: 'Not synced',
    project: 'p',
    kind: 'notSynced',
    notSynced: true,
  });
  assert.strictEqual(folder(disk, 'code')?.notSynced, undefined);
  assert.strictEqual(folder(disk, 'ideas')?.notSynced, undefined);
});

await c.check('after beta.4 saves the library, the folder is Not synced again and its boards stay here', () => {
  const lib = parseLibrary(beta4(onDisk(written)));
  assert.strictEqual(folder(lib, 'ns')?.kind, 'notSynced');
  assert.ok(actsNotSynced(lib, 'ns'));
  assert.deepStrictEqual(lackingNotSynced(lib), [], 'a second Not synced folder would be made');
  assert.deepStrictEqual(homeOf(lib, [{ id: 'b', folder: 'ns' }], 'b'), { kind: 'fenmyr' });
  assert.strictEqual(folder(lib, 'code')?.kind, 'prototyping');
  assert.strictEqual(folder(lib, 'ideas')?.kind, undefined);
});

await c.check('the copy of the mark is only on disk: the folder in use holds its kind alone', () => {
  const lib = parseLibrary(onDisk(written));
  assert.ok(!('notSynced' in (folder(lib, 'ns') ?? {})));
});

await c.check('a folder whose mark was taken off is written without the copy, and stays ordinary', () => {
  const lib = parseLibrary(onDisk(written)),
    ns = folder(lib, 'ns');
  assert.ok(ns);
  dropMark(ns);
  const disk = onDisk(lib);
  assert.strictEqual(folder(disk, 'ns')?.notSynced, undefined);
  assert.strictEqual(folder(parseLibrary(beta4(disk)), 'ns')?.kind, undefined);
});

await c.check('the copy never overrides a kind the folder has', () => {
  const lib = parseLibrary({
    projects: written.projects,
    folders: [
      { id: 'code', name: 'Prototyping', project: 'p', kind: 'prototyping', notSynced: true },
      { id: 'later', name: 'Later', project: 'p', kind: 'from-a-newer-build', notSynced: true },
    ],
  });
  assert.strictEqual(folder(lib, 'code')?.kind, 'prototyping');
  assert.strictEqual(folder(lib, 'later')?.kind, undefined);
  assert.strictEqual(folder(onDisk(lib), 'later')?.kind, 'from-a-newer-build');
});

c.done();

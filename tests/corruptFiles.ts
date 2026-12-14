// A file that doesn't parse must be kept, never read as a missing one and never overwritten by the next save. No app
// runs here; paths.ts reads XDG_DATA_HOME, so it is set before the host modules are imported.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-corrupt-'));
process.env.XDG_DATA_HOME = root;
const { list, folders, save, saveFolders, sweepMedia } = await import('../src/host/storage.ts');
const { vaults, add } = await import('../src/host/vault.ts');
const { default: P } = await import('../src/host/paths.ts');

const reset = () => {
  fs.rmSync(P.support, { recursive: true, force: true });
  for (const d of [P.boardsDir, P.templatesDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });
};
const kept = (dir: string, name: string) => fs.readdirSync(dir).filter(f => f.startsWith(`${name}.bad-`));
const bytes = (dir: string, name: string) => kept(dir, name).map(f => fs.readFileSync(path.join(dir, f), 'utf8'));
// written a minute ago, so it reads as settled rather than still being written
const writeSettled = (f: string, data: string) => {
  fs.writeFileSync(f, data);
  const then = new Date(Date.now() - 60_000);
  fs.utimesSync(f, then, then);
};

const checks: [string, () => void][] = [
  [
    'a corrupt board is not listed and is kept aside with the same bytes',
    () => {
      writeSettled(path.join(P.boardsDir, 'b1.json'), '{');
      assert.deepStrictEqual(list(), []);
      assert.ok(!fs.existsSync(path.join(P.boardsDir, 'b1.json')));
      assert.deepStrictEqual(bytes(P.boardsDir, 'b1.json'), ['{']);
    },
  ],
  [
    'a corrupt folders file reads as empty, is kept, and a save does not touch the kept bytes',
    () => {
      writeSettled(P.foldersFile, '[{"id":"f1"');
      assert.deepStrictEqual(folders(), []);
      assert.deepStrictEqual(bytes(P.support, 'folders.json'), ['[{"id":"f1"']);
      saveFolders([{ id: 'f2' }]);
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(P.foldersFile, 'utf8')), [{ id: 'f2' }]);
      assert.deepStrictEqual(bytes(P.support, 'folders.json'), ['[{"id":"f1"']);
    },
  ],
  [
    'a corrupt vaults file reads as empty, is kept, and adding a vault does not touch the kept bytes',
    () => {
      writeSettled(P.vaultsFile, '{"vaults":[');
      assert.deepStrictEqual(vaults(), []);
      assert.deepStrictEqual(bytes(P.support, 'vaults.json'), ['{"vaults":[']);
      const dir = path.join(root, 'notes');
      fs.mkdirSync(dir);
      const v = add(dir);
      assert.deepStrictEqual(
        vaults().map(x => x.id),
        [v.id],
      );
      assert.deepStrictEqual(bytes(P.support, 'vaults.json'), ['{"vaults":[']);
    },
  ],
  [
    'an empty board file counts as corrupt',
    () => {
      writeSettled(path.join(P.boardsDir, 'e.json'), '');
      assert.deepStrictEqual(list(), []);
      assert.deepStrictEqual(bytes(P.boardsDir, 'e.json'), ['']);
    },
  ],
  [
    'a file only a set-aside board names survives the sweep even when old',
    () => {
      const m = path.join(P.mediaDir, 'pic.png');
      fs.writeFileSync(m, 'x');
      const old = new Date(Date.now() - 5 * 86400 * 1000);
      fs.utimesSync(m, old, old);
      writeSettled(path.join(P.boardsDir, 'b2.json'), '{"src":"fenmyrmedia://media/pic.png"');
      list();
      assert.ok(!fs.existsSync(path.join(P.boardsDir, 'b2.json')));
      sweepMedia([]);
      assert.ok(fs.existsSync(m));
    },
  ],
  [
    'a corrupt board changed seconds ago, perhaps still being copied in, is skipped and not moved',
    () => {
      fs.writeFileSync(path.join(P.boardsDir, 'b3.json'), '{"id":"b3","na');
      assert.deepStrictEqual(list(), []);
      assert.ok(fs.existsSync(path.join(P.boardsDir, 'b3.json')));
      assert.deepStrictEqual(kept(P.boardsDir, 'b3.json'), []);
    },
  ],
  [
    'an unreadable board is skipped and not moved',
    () => {
      fs.mkdirSync(path.join(P.boardsDir, 'x.json'));
      assert.deepStrictEqual(list(), []);
      assert.ok(fs.statSync(path.join(P.boardsDir, 'x.json')).isDirectory());
      assert.deepStrictEqual(kept(P.boardsDir, 'x.json'), []);
    },
  ],
  [
    'a board with no id is refused and writes no file',
    () => {
      for (const board of [{ name: 'x' }, { id: '', name: 'x' }, { id: 7 }, 'x', null])
        assert.throws(() => save(board), /bad board/);
      assert.deepStrictEqual(fs.readdirSync(P.boardsDir), []);
      assert.strictEqual(save({ id: 'b9', name: 'x' }), true);
      assert.deepStrictEqual(fs.readdirSync(P.boardsDir), ['b9.json']);
    },
  ],
];

for (const [name, run] of checks) {
  reset();
  run();
  console.log(`ok - ${name}`);
}
fs.rmSync(root, { recursive: true, force: true });

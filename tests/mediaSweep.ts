// The sweep that removes media no board mentions, which must never delete a file a board or template may still use: a
// file only a template names stays, and when a board or template can't be read or a folder can't be listed, nothing goes.
// No app runs here; paths.ts reads XDG_DATA_HOME, so it is set before storage.ts is imported.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-sweep-'));
process.env.XDG_DATA_HOME = root;
const { sweepMedia } = await import('../src/host/storage.ts');
const { default: P } = await import('../src/host/paths.ts');

const DAY = 86400 * 1000;
const url = (name: string) => `fenmyrmedia://media/${name}`;
const reset = () => {
  fs.rmSync(P.support, { recursive: true, force: true });
  for (const d of [P.boardsDir, P.templatesDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });
};
const media = (name: string, ageDays: number) => {
  const f = path.join(P.mediaDir, name);
  fs.writeFileSync(f, 'x');
  const t = new Date(Date.now() - ageDays * DAY);
  fs.utimesSync(f, t, t);
};
const holds = (name: string) => fs.existsSync(path.join(P.mediaDir, name));
const put = (dir: string, file: string, src: string) =>
  fs.writeFileSync(path.join(dir, file), JSON.stringify({ id: file, cards: [{ id: 'c', type: 'image', src }] }));

const checks: [string, () => void][] = [
  [
    'a file only a template names survives',
    () => {
      media('tpl.png', 5);
      put(P.templatesDir, 't.json', url('tpl.png'));
      sweepMedia([]);
      assert.ok(holds('tpl.png'));
    },
  ],
  [
    'a file a board names survives',
    () => {
      media('brd.png', 5);
      put(P.boardsDir, 'b.json', url('brd.png'));
      sweepMedia([]);
      assert.ok(holds('brd.png'));
    },
  ],
  [
    'a board that cannot be read means nothing is deleted',
    () => {
      media('keep.png', 5);
      fs.mkdirSync(path.join(P.boardsDir, 'bad.json'));
      sweepMedia([]);
      assert.ok(holds('keep.png'));
    },
  ],
  [
    'a template that cannot be read means nothing is deleted',
    () => {
      media('keep.png', 5);
      fs.mkdirSync(path.join(P.templatesDir, 'bad.json'));
      sweepMedia([]);
      assert.ok(holds('keep.png'));
    },
  ],
  [
    'a missing boards folder means nothing is deleted',
    () => {
      media('keep.png', 5);
      fs.rmSync(P.boardsDir, { recursive: true });
      sweepMedia([]);
      assert.ok(holds('keep.png'));
    },
  ],
  [
    'a missing templates folder means nothing is deleted',
    () => {
      media('keep.png', 5);
      fs.rmSync(P.templatesDir, { recursive: true });
      sweepMedia([]);
      assert.ok(holds('keep.png'));
    },
  ],
  [
    'a file only the page knows of survives, as a copied card does',
    () => {
      media('copied.png', 5);
      media('old.png', 5);
      sweepMedia([url('copied.png')]);
      assert.ok(holds('copied.png'));
      assert.ok(!holds('old.png'));
    },
  ],
  [
    'an old file nothing names is deleted and a new one is kept',
    () => {
      media('old.png', 5);
      media('new.png', 0);
      put(P.boardsDir, 'b.json', url('other.png'));
      sweepMedia([]);
      assert.ok(!holds('old.png'));
      assert.ok(holds('new.png'));
    },
  ],
];

let failed = 0;
for (const [name, run] of checks) {
  reset();
  try {
    run();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${e instanceof Error ? e.message.split('\n')[0] : e}`);
  }
}
fs.rmSync(root, { recursive: true, force: true });
if (failed) process.exit(1);

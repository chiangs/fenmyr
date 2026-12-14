// Paths in a project's repo are built from the table in src/shared/repos.ts. A path written out elsewhere would miss a
// change to the table, and a commit could then leave out files the app writes. Words that mention a path are fine: only
// a string that is a path, or a folder's name given to path.join, counts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS, PROTO_DIR, protoDir, protoSlug, readProto } from '../src/shared/repos.ts';
import { checks } from './support/checks.ts';

const SRC = path.resolve(import.meta.dirname, '../src'),
  TABLE = path.join(SRC, 'shared/repos.ts');
const PATHS = [/(['"`])prototypes\/[^\s'"`]*\1/, /\bjoin\([^;\n]*(['"`])prototypes\1/];

const byHand = (text: string) =>
  text.split('\n').flatMap((line, i) => (!/^\s*\/\//.test(line) && PATHS.some(p => p.test(line)) ? [i + 1] : []));

const c = checks();
await c.check('the finder sees a path and passes over words', () => {
  assert.deepEqual(
    byHand(["path.join(root, 'prototypes', x)", '`prototypes/$' + '{slug}`', "// 'prototypes/one'"].join('\n')),
    [1, 2],
  );
  assert.deepEqual(byHand("'The rules in prototypes/myra.md win'\nconst noun = 'prototypes';"), []);
});
await c.check('no file but the table writes a repo path by hand', () => {
  const found = fs
    .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter(f => /\.tsx?$/.test(f) && path.join(SRC, f) !== TABLE)
    .flatMap(f => byHand(fs.readFileSync(path.join(SRC, f), 'utf8')).map(n => `src/${f}:${n}`));
  assert.equal(
    found.length,
    0,
    `${found.join(', ')}: build these from PROTOTYPES, ASSETS, SHARED or protoDir() in src/shared/repos.ts`,
  );
});
await c.check('no prototype is given the assets folder, whatever its board is called', () => {
  for (const name of ['Assets', 'assets', ' ASSETS! ']) {
    const dir = protoDir(protoSlug(name));
    assert.notEqual(dir, ASSETS);
    assert.match(dir, PROTO_DIR);
  }
  assert.equal(protoSlug('Checkout flow'), 'checkout-flow');
});
await c.check('a board made there before the name was taken keeps its code', () => {
  assert.equal(readProto({ dir: ASSETS, stack: 'react' })?.dir, ASSETS);
});
c.done();

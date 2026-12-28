// Paths in a project's repo are built from the table in src/shared/repos.ts. A path written out elsewhere would miss a
// change to the table, and a commit could then leave out files the app writes. Words that mention a path are fine: only
// a string that is a path, or a folder's name given to path.join, counts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  ASSETS,
  BOARD_HOME,
  boardFile,
  mediaFile,
  PROTO_DIR,
  PROTOTYPES,
  protoDir,
  protoSlug,
  readProto,
  SHARED,
} from '../src/shared/repos.ts';
import { checks } from './support/checks.ts';

const SRC = path.resolve(import.meta.dirname, '../src'),
  TABLE = path.join(SRC, 'shared/repos.ts');
// fenmyr/ alone is also how the library names what is dragged (fenmyr/board), so only the repo's places in it count
const PATHS = [
  /(['"`])prototypes\/[^\s'"`]*\1/,
  /\bjoin\([^;\n]*(['"`])prototypes\1/,
  /(['"`])fenmyr\/(boards|media|project\.json|\.gitattributes)\b/,
  /\bjoin\([^;\n]*(['"`])fenmyr\1\s*,\s*(['"`])(boards|media|project\.json)\2/,
];

const byHand = (text: string) =>
  text.split('\n').flatMap((line, i) => (!/^\s*\/\//.test(line) && PATHS.some(p => p.test(line)) ? [i + 1] : []));

const c = checks();
await c.check('the finder sees a path and passes over words', () => {
  assert.deepEqual(
    byHand(["path.join(root, 'prototypes', x)", '`prototypes/$' + '{slug}`', "// 'prototypes/one'"].join('\n')),
    [1, 2],
  );
  assert.deepEqual(
    byHand(
      ['`fenmyr/boards/$' + '{id}.json`', "path.join(root, 'fenmyr', 'media')", "getData('fenmyr/board')"].join('\n'),
    ),
    [1, 2],
  );
  assert.deepEqual(byHand("'The rules in prototypes/myra.md win'\nconst noun = 'prototypes';"), []);
});
await c.check('no file but the table writes a repo path by hand', () => {
  const found = fs
    .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter(f => /\.tsx?$/.test(f) && path.join(SRC, f) !== TABLE)
    .flatMap(f => byHand(fs.readFileSync(path.join(SRC, f), 'utf8')).map(n => `src/${f}:${n}`));
  assert.equal(found.length, 0, `${found.join(', ')}: build these from the paths in src/shared/repos.ts`);
});
// A folder's path has \ on Windows, so one cut or compared with / is right on the other systems only
// `folder` is left out: here it names a place inside a repo, which has / everywhere
const FOLDER = '(root|base|repo|picked|(repo\\??\\.|folder\\.)path)';
const CUT = [
  new RegExp(`\\b${FOLDER}\\.(split|lastIndexOf)\\('/'\\)`),
  new RegExp(`\\bstartsWith\\(\`\\$\\{([\\w.?]+\\.)?${FOLDER}\\}/\``),
  /\bstartsWith\(`\$\{top\}\/`/,
  new RegExp(`\\bstartsWith\\(([\\w.?]+\\.)?${FOLDER} ?\\+ ?'/'`),
];
// git's paths have / and path.relative gives \ on Windows, which inside.ts turns. The other two never meet git's
const RELATIVE = /\bpath\.relative\(/;
const MAY_RELATIVE = ['host/inside.ts', 'host/repoSuggest.ts', 'host/vault.ts'];
const cutHere = (text: string, relativeToo = false) =>
  text
    .split('\n')
    .flatMap((line, i) => (CUT.some(p => p.test(line)) || (relativeToo && RELATIVE.test(line)) ? [i + 1] : []));
await c.check('no folder’s path is cut or compared with /', () => {
  const cut = [
    "root.split('/').pop()",
    "p.repo?.path.split('/')",
    "picked.split('/')",
    "s.root.lastIndexOf('/')",
    'f.startsWith(`$' + '{base}/`)',
    'f.startsWith(`$' + '{p.repo.path}/`)',
    "f.startsWith(s.root + '/')",
    'f.startsWith(`$' + '{top}/`)',
  ];
  for (const line of cut) assert.deepEqual(cutHere(line), [1], line);
  assert.deepEqual(cutHere("file.split('/')\nf.startsWith(`$" + '{scope.dir}/`)'), []);
  assert.deepEqual(cutHere('path.relative(root, file)', true), [1]);
  const found = fs
    .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter(f => /\.tsx?$/.test(f))
    .map(f => f.split(path.sep).join('/'))
    .flatMap(f =>
      cutHere(fs.readFileSync(path.join(SRC, f), 'utf8'), !MAY_RELATIVE.includes(f)).map(n => `src/${f}:${n}`),
    );
  assert.equal(found.length, 0, `${found.join(', ')}: use folderName or placeIn (repos.ts), or isInside (inside.ts)`);
});
await c.check('everything of Fenmyr’s in a repo is in prototypes/ or fenmyr/', () => {
  const all = [
    ASSETS,
    ...Object.values(SHARED),
    protoDir('x'),
    ...Object.values(BOARD_HOME),
    boardFile('b'),
    mediaFile('m.png'),
  ];
  const outside = all.filter(p => ![PROTOTYPES, 'fenmyr'].includes(p.split('/')[0] ?? ''));
  assert.deepEqual(outside, []);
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

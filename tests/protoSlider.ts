// The slider every React prototype gets, with no window. Its component and stylesheet compile; the React starter holds both
// files and the plain HTML one holds neither; the ensure step writes what is missing, leaves a file someone edited as it
// is and changes nothing on a second run; and a build runs it for a React prototype made before the slider, before the
// builder starts, without the files showing as the build's change.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { transform } from 'esbuild';
import type { CodeAgent } from '../src/host/codeAgent.ts';
import { SLIDER_FILES } from '../src/host/protoSlider.ts';
import { STARTERS } from '../src/host/protoStarter.ts';
import { ensureUiFiles, UI_FILES } from '../src/host/protoUi.ts';
import type { BuildEvent } from '../src/shared/build.ts';

const TSX = 'src/ui/Slider.tsx',
  CSS = 'src/ui/slider.css';
assert.deepStrictEqual(Object.keys(SLIDER_FILES).toSorted(), [CSS, TSX].toSorted(), 'the slider is these two files');
const tsx = SLIDER_FILES[TSX] ?? '',
  css = SLIDER_FILES[CSS] ?? '';

// what a prototype's bundler gets
await transform(tsx, { loader: 'tsx', jsx: 'automatic' });
await transform(css, { loader: 'css' });
assert.match(tsx, /import '\.\/slider\.css'/, 'the component brings its stylesheet');
assert.match(css, /::-moz-range-thumb/, 'the stylesheet draws the handle in Firefox too');
assert.match(css, /@property --_press/, 'and registers the press, so the browser can animate it');

const react = STARTERS.react('Checkout');
assert.equal(react[TSX], tsx, 'a new React prototype starts with the component');
assert.equal(react[CSS], css, 'and its stylesheet');
assert.deepStrictEqual(
  Object.keys(STARTERS.html('Checkout')).filter(f => f.startsWith('src/')),
  [],
  'a plain HTML prototype has neither',
);

// every file in a folder with its text and modified time, to see that nothing was touched
const state = (root: string): Record<string, string> =>
  Object.fromEntries(
    fs
      .readdirSync(root, { recursive: true, withFileTypes: true })
      .filter(e => e.isFile())
      .map(e => {
        const f = path.join(e.parentPath, e.name);
        return [path.relative(root, f), `${fs.statSync(f).mtimeMs}:${fs.readFileSync(f, 'utf8')}`];
      }),
  );

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-proto-slider-')));
const fresh = path.join(work, 'fresh');
fs.mkdirSync(fresh);
ensureUiFiles(fresh);
assert.equal(fs.readFileSync(path.join(fresh, TSX), 'utf8'), tsx, 'a folder without them gets the component');
assert.equal(fs.readFileSync(path.join(fresh, CSS), 'utf8'), css, 'and the stylesheet');

// an edited component stays; the missing stylesheet comes back beside it
const edited = path.join(work, 'edited');
fs.mkdirSync(path.join(edited, 'src/ui'), { recursive: true });
fs.writeFileSync(path.join(edited, TSX), '// mine\n');
ensureUiFiles(edited);
assert.equal(fs.readFileSync(path.join(edited, TSX), 'utf8'), '// mine\n', 'an edited component is left as it is');
assert.equal(fs.readFileSync(path.join(edited, CSS), 'utf8'), css, 'while the missing stylesheet is written');

// a second run changes no file
for (const root of [fresh, edited]) {
  const before = state(root);
  ensureUiFiles(root);
  assert.deepStrictEqual(state(root), before, 'a second run changes no file and no modified time');
}

// a folder that can't be written to is logged, and nothing throws
const blocked = path.join(work, 'blocked');
fs.mkdirSync(blocked);
fs.writeFileSync(path.join(blocked, 'src'), 'a file where the folder should be');
const warned: string[] = [];
const warn = console.warn;
console.warn = (m: unknown) => void warned.push(String(m));
try {
  ensureUiFiles(blocked);
} finally {
  console.warn = warn;
}
assert.equal(warned.length, Object.keys(UI_FILES).length, 'a file that can’t be written is logged, once for each');

// A build of a prototype made before the slider: the files are there when the builder starts, they are not in the
// build's changed files, and a plain HTML prototype gets none.
process.env.XDG_DATA_HOME = work;
const { startBuild } = await import('../src/host/build.ts');
const repo = path.join(work, 'acme');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
const made = (dir: string, files: Record<string, string>) => {
  for (const [f, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, dir, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, dir, f), body);
  }
};
fs.mkdirSync(repo);
git('init', '-q', '-b', 'main');
const older = Object.fromEntries(Object.entries(STARTERS.react('Older')).filter(([f]) => !(f in SLIDER_FILES)));
made('prototypes/older', older);
made('prototypes/plain', STARTERS.html('Plain'));
git('add', '-A');
git('commit', '-qm', 'Start');

async function built(dir: string, stack: 'react' | 'html') {
  const end = Promise.withResolvers<BuildEvent>();
  let there: string[] = [];
  const agent: CodeAgent = async ({ cwd }) => {
    there = [TSX, CSS].filter(f => fs.existsSync(path.join(cwd, f)));
    return 'Done.\nCARDS: none\nNEXT: none';
  };
  const send = (e: BuildEvent) => {
    if (e.type === 'done' || e.type === 'error') end.resolve(e);
  };
  assert.equal(startBuild({ root: repo, dir, stack, request: 'Add a volume slider' }, send, agent).kind, 'started');
  const last = await end.promise;
  assert(last.type === 'done', `the build ends well: ${last.type === 'error' ? last.text : last.type}`);
  return { there, files: last.files.map(f => f.path) };
}

const olderBuild = await built('prototypes/older', 'react');
assert.deepStrictEqual(
  olderBuild.there.toSorted(),
  [CSS, TSX].toSorted(),
  'a React prototype has the slider when the builder starts',
);
assert.deepStrictEqual(olderBuild.files, [], 'and the build counts no file as changed');
const plainBuild = await built('prototypes/plain', 'html');
assert.deepStrictEqual(plainBuild.there, [], 'a plain HTML prototype gets no slider');

fs.rmSync(work, { recursive: true, force: true });
console.log('proto slider: ok');

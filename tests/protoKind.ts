// A prototype's kind, with no window. A board keeps it as it reads it, and a process is always React. Making a process
// writes the kit's files over the starter's, finding says which folders are processes, and bringing a folder back puts
// the kit back too, from the last commit when there is one and from a fresh start when there is not.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readProto } from '../src/shared/repos.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-proto-kind-')));
process.env.XDG_DATA_HOME = work;
const { create, find, restore } = await import('../src/host/prototypes.ts');

const dir = 'prototypes/a';
assert.deepStrictEqual(readProto({ dir, stack: 'react', kind: 'process' }), { dir, stack: 'react', kind: 'process' });
assert.deepStrictEqual(
  readProto({ dir, stack: 'html', kind: 'process' }),
  { dir, stack: 'react', kind: 'process' },
  'a process is React, whatever the file says',
);
assert.deepStrictEqual(
  readProto({ dir, stack: 'html', kind: 'flowchart' }),
  { dir, stack: 'html', newer: { kind: { was: 'flowchart' } } },
  'another kind is screens here, and kept for the build that wrote it',
);
assert.deepStrictEqual(readProto({ dir, stack: 'react' }), { dir, stack: 'react' }, 'no kind is screens');
assert.deepStrictEqual(
  readProto({ dir, stack: 'react', kind: 'process', spec: 'abc123' }),
  { dir, stack: 'react', kind: 'process', spec: 'abc123' },
  'a board keeps the card its spec is on',
);
assert.deepStrictEqual(readProto({ dir, stack: 'react', spec: 7 }), { dir, stack: 'react' }, 'and only an id');

const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
git('init', '-q', '-b', 'main');

const kit = {
  'src/App.tsx': 'export const App = () => null;\n',
  'src/flow.json': '{}\n',
  'src/engine/parse.ts': 'export {};\n',
};
const has = (d: string, file: string) => fs.existsSync(path.join(repo, d, file));
const text = (d: string, file: string) => fs.readFileSync(path.join(repo, d, file), 'utf8');

const made = await create(repo, 'Leave flow', 'react', kit);
assert.deepStrictEqual(made, { dir: 'prototypes/leave-flow', stack: 'react', kind: 'process' });
assert.equal(text(made.dir, 'src/App.tsx'), kit['src/App.tsx'], 'the kit’s App is in place of the starter’s');
assert.ok(has(made.dir, 'src/main.tsx') && has(made.dir, 'src/tweaks.json'), 'the rest is the React starter');
assert.ok(has(made.dir, 'src/engine/parse.ts') && has(made.dir, 'src/flow.json'), 'and the kit is in src/');

const screens = await create(repo, 'Landing', 'react');
assert.deepStrictEqual(screens, { dir: 'prototypes/landing', stack: 'react' }, 'screens carry no kind');
assert.ok(!has(screens.dir, 'src/flow.json') && !has(screens.dir, 'src/engine'), 'and none of the kit');
assert.match(text(screens.dir, 'src/App.tsx'), /Select cards on the board/, 'they keep the starter’s App');

const plain = await create(repo, 'Plain', 'html');
assert.deepStrictEqual(plain, { dir: 'prototypes/plain', stack: 'html' });

assert.deepStrictEqual(
  (await find(repo)).map(f => [f.dir, f.stack, f.kind ?? 'screens']).sort(),
  [
    ['prototypes/landing', 'react', 'screens'],
    ['prototypes/leave-flow', 'react', 'process'],
    ['prototypes/plain', 'html', 'screens'],
  ],
  'finding says which folders are processes',
);

// never committed: a fresh start, with the kit
fs.rmSync(path.join(repo, made.dir, 'src/engine'), { recursive: true });
assert.equal(await restore(repo, made.dir, 'Leave flow', 'react', kit), 'fresh');
assert.ok(has(made.dir, 'src/engine/parse.ts'), 'the engine is back from a fresh start');

// committed: as the last commit had it
git('add', made.dir);
git('commit', '-q', '-m', 'Leave flow');
fs.rmSync(path.join(repo, made.dir), { recursive: true });
assert.equal(await restore(repo, made.dir, 'Leave flow', 'react', kit), 'restored');
assert.ok(
  kit['src/App.tsx'] === text(made.dir, 'src/App.tsx') && has(made.dir, 'src/engine/parse.ts'),
  'and as committed',
);

fs.rmSync(work, { recursive: true, force: true });
console.log('PROTO KIND OK');

import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { affectedSince, EVERYTHING, type Facts, pick } from '../tools/affected-tests.ts';

const root = path.join(import.meta.dirname, '..');
const runTests = (...args: string[]) =>
  spawnSync(process.execPath, ['tools/run-tests.ts', ...args], {
    cwd: root,
    encoding: 'utf8',
  });

for (const bad of [['--repeat', '0'], ['--repeat', 'x'], ['--repeat'], ['--repeat=2.5'], ['--repeat', '-1']]) {
  const r = runTests(...bad);
  assert.notStrictEqual(r.status, 0, `run-tests ${bad.join(' ')} stops`);
  assert.match(
    r.stderr,
    /--repeat takes a whole number of runs such as 5/,
    `run-tests ${bad.join(' ')} says what to write`,
  );
}

const noRef = runTests('--changed');
assert.notStrictEqual(noRef.status, 0, '--changed with no ref stops');
assert.match(noRef.stderr, /--changed takes a git ref/, '--changed says what to write');

const noSuchRef = runTests('--list', '--changed', 'no-such-ref-anywhere');
assert.notStrictEqual(noSuchRef.status, 0, 'a ref git does not know stops');
assert.match(noSuchRef.stderr, /git diff against no-such-ref-anywhere failed/, 'and says which ref');

// HEAD...HEAD is empty, so nothing is added or changed whatever the checkout holds
const listed = runTests('--list', '--changed', 'HEAD');
assert.strictEqual(listed.status, 0, `--list --changed HEAD works: ${listed.stderr}`);
assert.strictEqual(listed.stdout, '', '--list --changed HEAD prints nothing');

const empty = runTests('--changed', 'HEAD', '--repeat', '5', '--lag', '50', '--host-lag', '150');
assert.strictEqual(empty.status, 0, `--changed HEAD exits 0: ${empty.stderr}`);
assert.strictEqual(
  empty.stdout.trim(),
  'No test files added or changed since HEAD.',
  'and says there is nothing to run',
);

for (const bad of [['--jobs', '0'], ['--jobs', 'x'], ['--jobs'], ['--jobs=1.5']]) {
  const r = runTests(...bad);
  assert.notStrictEqual(r.status, 0, `run-tests ${bad.join(' ')} stops`);
  assert.match(r.stderr, /--jobs takes a whole number of files/, `run-tests ${bad.join(' ')} says what to write`);
}

// two files at once: each one's output comes whole, under its own heading, and both are counted
const two = runTests('--jobs', '2', 'askFirst', 'boardFormat');
assert.strictEqual(two.status, 0, `--jobs 2 passes two plain tests: ${two.stdout}${two.stderr}`);
assert.match(two.stdout, /Passed 2, failed 0/, '--jobs 2 counts both');
for (const file of ['askFirst', 'boardFormat'])
  assert.match(two.stdout, new RegExp(`tests/${file}\\.ts passed in [\\d.]+s`), `and says ${file} passed`);

// a part in CI says how long it took beside what the recorded times predicted for it, so parts drifting apart show
const inCi = spawnSync(process.execPath, ['tools/run-tests.ts', '--jobs', '2', '--shard', '1/1', 'askFirst'], {
  cwd: root,
  encoding: 'utf8',
  env: { ...process.env, GITHUB_ACTIONS: 'true' },
});
assert.match(
  inCi.stdout,
  /^::notice title=Part 1\/1::took \d+ s; tools\/test-times\.json predicted \d+ s for it and \d+ to \d+ s for the 1 parts$/m,
  `a shard run in CI ends with its time and the prediction: ${inCi.stdout}`,
);
// this test itself runs in CI, so the run outside it clears what CI sets
const outsideCi = spawnSync(process.execPath, ['tools/run-tests.ts', '--jobs', '2', '--shard', '1/1', 'askFirst'], {
  cwd: root,
  encoding: 'utf8',
  env: { ...process.env, GITHUB_ACTIONS: '' },
});
assert.doesNotMatch(outsideCi.stdout, /::notice/, 'and only in CI');

// each of n parts' predicted seconds, and the slowest and fastest
const predicted = runTests('--list', '--predict', '3', '--jobs', '2');
assert.strictEqual(predicted.status, 0, `--list --predict 3 works: ${predicted.stderr}`);
assert.match(
  predicted.stdout,
  /^3 parts, 2 files at a time, by tools\/test-times\.json \(\d+ of \d+ files untimed\):\n( {2}part \d: \d+ s, \d+ files\n){3}slowest \d+ s, fastest \d+ s\n$/,
  `--predict prints a line a part: ${predicted.stdout}`,
);

// --affected: which files a change can break. A fixed project, so no repo or app is needed.
const edge = (from: string, to: string, typeOnly = false) => ({ from, to, typeOnly });
const project: Facts = {
  tests: [
    'tests/plain.ts',
    'tests/chain.ts',
    'tests/typesOnly.ts',
    'tests/win.ts',
    'tests/kanbanDrag.ts',
    'tests/spawns.ts',
    'tests/lone.ts',
  ],
  graph: {
    edges: [
      edge('tests/plain.ts', 'src/shared/rule.ts'),
      edge('tests/chain.ts', 'tests/support/helper.ts'),
      edge('tests/support/helper.ts', 'src/shared/deep.ts'),
      edge('tests/typesOnly.ts', 'src/shared/shape.ts', true),
      edge('tests/win.ts', 'tests/support/launch.ts'),
      edge('tests/kanbanDrag.ts', 'tests/support/launch.ts'),
      edge('tests/lone.ts', 'tests/support/launch.ts'),
      edge('tests/support/launch.ts', 'src/shared/onTheWay.ts'),
      edge('tests/lone.ts', 'src/shared/direct.ts'),
    ],
    external: new Map([['playwright', new Set(['tests/support/launch.ts'])]]),
  },
  sources: {
    'tests/win.ts': "await page.locator('.panel').click();",
    'tests/spawns.ts': "spawnSync(process.execPath, [path.join(root, 'tools/thing.ts')]);",
    'tests/lone.ts': "console.log('nothing about a panel'); // the panel here is only a comment",
  },
  tracked: ['src/shared/rule.ts', 'tools/thing.ts', 'docs/guide.md', 'src/web/cards/kanban.ts', 'src/web/ui/panel.ts'],
  descriptions: {
    'tests/kanbanDrag.ts': 'Drags a card between the kanban columns and back.',
    'tests/lone.ts': 'Checks the tests run.',
  },
  diff: '',
  markup: [],
  withNode: false,
};
const panelDiff = [
  'diff --git a/src/web/ui/panel.ts b/src/web/ui/panel.ts',
  '--- a/src/web/ui/panel.ts',
  '+++ b/src/web/ui/panel.ts',
  '@@ -1,1 +1,1 @@',
  "-el.className = 'panel old';",
  "+el.className = 'panel';",
].join('\n');
const picked = (changed: string[], facts: Facts = project): string[] => {
  const p = pick(changed, facts);
  assert.strictEqual(p.kind, 'some', `${changed.join(', ')} does not run everything`);
  return p.kind === 'some' ? [...p.reasons.keys()] : [];
};

assert.deepStrictEqual(picked(['tests/plain.ts']), ['tests/plain.ts'], 'a changed test file picks itself');
assert.deepStrictEqual(picked(['src/shared/rule.ts']), ['tests/plain.ts'], 'a test is picked by a file it imports');
assert.deepStrictEqual(picked(['src/shared/deep.ts']), ['tests/chain.ts'], 'and by one a helper of its imports');
assert.deepStrictEqual(picked(['tests/support/helper.ts']), ['tests/chain.ts'], 'and by a helper under tests/support');
assert.deepStrictEqual(
  picked(['src/shared/shape.ts']),
  [],
  'a type-only import costs nothing at run time, so it picks nothing',
);
assert.deepStrictEqual(
  picked(['tools/thing.ts']),
  ['tests/spawns.ts'],
  'a test that names a tool picks up a change to it',
);
assert.deepStrictEqual(picked(['docs/guide.md']), [], 'a file no test names picks nothing');
assert.deepStrictEqual(
  picked(['src/web/ui/panel.ts'], { ...project, diff: panelDiff }),
  ['tests/win.ts'],
  'a class on a changed line picks a test that names it',
);
assert.deepStrictEqual(
  picked(['src/web/cards/kanban.ts']),
  ['tests/kanbanDrag.ts'],
  'a source file picks the test its words describe',
);
assert.deepStrictEqual(picked(['tools/kanban.ts']), ['tests/kanbanDrag.ts'], 'and so does a tool');
assert.deepStrictEqual(picked(['tools/run-tests.ts']), [], 'nor does one named with the words every description has');
assert.deepStrictEqual(picked(['src/web/cards/index.ts']), [], 'a name as bare as index says nothing about a test');

const none = pick(['docs/guide.md', 'src/web/cards/render.ts'], project);
assert.deepStrictEqual(
  none.kind === 'some' ? none.unmatched : null,
  ['docs/guide.md', 'src/web/cards/render.ts'],
  'a change no test is linked to is listed as unmatched',
);
const named = pick(['tools/thing.ts'], project);
assert.deepStrictEqual(
  named.kind === 'some' ? named.reasons.get('tests/spawns.ts') : null,
  ['names tools/thing.ts'],
  'and each pick says why',
);

// The process kit reaches an Electron test only as the copy a process prototype is made with, so a change to it picks
// every Electron test that makes one, by its own words or a helper's, and no screens prototype's test
const kitProject: Facts = {
  ...project,
  tests: [...project.tests, 'tests/processSimulate.ts', 'tests/processKitUpdate.ts', 'tests/screensProto.ts'],
  graph: {
    ...project.graph,
    edges: [
      ...project.graph.edges,
      edge('tests/processSimulate.ts', 'tests/support/simWorld.ts'),
      edge('tests/support/simWorld.ts', 'tests/support/launch.ts'),
      edge('tests/support/simWorld.ts', 'src/kit/process/views/simBars.ts'),
      edge('tests/processKitUpdate.ts', 'tests/support/launch.ts'),
      edge('tests/screensProto.ts', 'tests/support/prototype.ts'),
      edge('tests/support/prototype.ts', 'tests/support/launch.ts'),
      edge('tests/plain.ts', 'src/kit/process/engine/flow.ts'),
    ],
  },
  sources: {
    ...project.sources,
    'tests/plain.ts': "const proto = { kind: 'process' };",
    'tests/support/simWorld.ts': "await window.Fenmyr.protoCreate({ root, name, stack: 'react', kind: 'process' });",
    'tests/processKitUpdate.ts': "await openPrototype(page, repo, { kind: 'process' });",
    'tests/screensProto.ts': 'await openPrototype(page, repo);',
    'tests/support/prototype.ts':
      "type Made = { kind?: 'process' };\nfs.writeFileSync(path.join(repo, dir, 'src/flow.json'), flow);",
  },
};
const kitPicks = pick(['src/kit/process/views/simBars.ts'], kitProject);
assert.deepStrictEqual(
  kitPicks.kind === 'some' ? [...kitPicks.reasons] : null,
  [
    ['tests/processKitUpdate.ts', ['runs a process prototype, whose kit changed']],
    ['tests/processSimulate.ts', ['runs a process prototype, whose kit changed']],
  ],
  'a kit file picks the Electron tests that make a process prototype, and not a screens one or a Node test not importing it',
);
assert.deepStrictEqual(
  picked(['src/kit/process/kit.json'], kitProject),
  ['tests/processKitUpdate.ts', 'tests/processSimulate.ts'],
  'and so does a kit file no code imports',
);
assert.deepStrictEqual(
  picked(['src/kit/process/engine/flow.ts'], kitProject),
  ['tests/plain.ts', 'tests/processKitUpdate.ts', 'tests/processSimulate.ts'],
  'a Node test is still picked by the kit file it imports',
);
assert.deepStrictEqual(
  picked(['src/shared/rule.ts', 'src/kit/other/view.ts'], kitProject),
  ['tests/plain.ts'],
  'a change outside the process kit picks no process test by it',
);

assert.deepStrictEqual(
  picked([], { ...project, withNode: true }),
  ['tests/chain.ts', 'tests/plain.ts', 'tests/spawns.ts', 'tests/typesOnly.ts'],
  'with the node tests added, every test that starts no window is picked and the Electron ones are not',
);

for (const [file, why] of Object.entries(EVERYTHING)) {
  const all = pick(['docs/guide.md', file], project);
  assert.deepStrictEqual(
    all.kind === 'all' ? [all.file, all.why] : null,
    [file, why],
    `${file} runs the whole suite and says why`,
  );
}

// A real repository, for what git decides: the three dots, and a renamed file. The ref moves on after the branch leaves
// it, and the change it gains is no part of the branch's.
const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-affected-')));
const git = (...args: string[]) => {
  const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
};
const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  fs.writeFileSync(path.join(repo, file), text);
};
try {
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  put('src/shared/rule.ts', 'export const rule = 1;\n');
  put('src/shared/other.ts', 'export const other = 1;\n');
  put('tests/plain.ts', "import { rule } from '../src/shared/rule.ts';\nconsole.log(rule);\n");
  put('tests/second.ts', "import { other } from '../src/shared/other.ts';\nconsole.log(other);\n");
  put('tests/old.ts', 'console.log("an old name for a test of its own");\n');
  git('add', '.');
  git('commit', '-q', '-m', 'start');
  git('switch', '-q', '-c', 'branch');
  put('src/shared/rule.ts', 'export const rule = 2;\n');
  git('mv', 'tests/old.ts', 'tests/renamed.ts');
  git('add', '.');
  git('commit', '-q', '-m', 'change a rule and rename a test');
  git('switch', '-q', 'main');
  put('src/shared/other.ts', 'export const other = 2;\n');
  git('commit', '-q', '-a', '-m', 'main moves on');
  git('switch', '-q', 'branch');
  const found = affectedSince(repo, 'main', ['tests/plain.ts', 'tests/second.ts', 'tests/renamed.ts'], false);
  assert.deepStrictEqual(
    found.kind === 'some' ? [...found.reasons.keys()] : null,
    ['tests/plain.ts', 'tests/renamed.ts'],
    'the branch picks what it changed or renamed, not what its ref gained after it left',
  );
  const nothing = affectedSince(repo, 'branch', ['tests/plain.ts'], false);
  assert.deepStrictEqual(
    nothing.kind === 'some' ? nothing.reasons.size : null,
    0,
    'no change since the branch itself picks nothing',
  );
} finally {
  fs.rmSync(repo, { recursive: true, force: true });
}

const noAffected = runTests('--affected');
assert.notStrictEqual(noAffected.status, 0, '--affected with no ref stops');
assert.match(noAffected.stderr, /--affected takes a git ref/, '--affected says what to write');

const both = runTests('--list', '--affected', 'HEAD', '--changed', 'HEAD');
assert.notStrictEqual(both.status, 0, '--changed and --affected together stop');
assert.match(both.stderr, /two ways to pick/, 'and say to use one');

for (const [args, said] of [
  [['--list', '--with-node'], /--with-node adds to what --affected picks/],
  [['--why'], /--why, --parts and --predict only go with --list/],
  [['--list', '--affected', 'HEAD', '--parts', '--shard', '1/2'], /--parts counts the whole pick/],
  [['--list', '--predict', '2', '--shard', '1/2'], /--predict counts the whole pick/],
  [['--list', '--predict', '0'], /--predict takes a whole number of parts/],
] as const) {
  const r = runTests(...args);
  assert.notStrictEqual(r.status, 0, `run-tests ${args.join(' ')} stops`);
  assert.match(r.stderr, said, `run-tests ${args.join(' ')} says why`);
}

const noRefAffected = runTests('--list', '--affected', 'no-such-ref-anywhere');
assert.notStrictEqual(noRefAffected.status, 0, '--affected with a ref git does not know stops');
assert.match(noRefAffected.stderr, /git diff against no-such-ref-anywhere failed/, 'and says which ref');

// HEAD...HEAD is empty, so nothing changed whatever the checkout holds
const affectedNone = runTests('--list', '--affected', 'HEAD');
assert.strictEqual(affectedNone.status, 0, `--list --affected HEAD works: ${affectedNone.stderr}`);
assert.strictEqual(affectedNone.stdout, '', '--list --affected HEAD prints nothing');
const affectedRun = runTests('--affected', 'HEAD');
assert.strictEqual(affectedRun.status, 0, `--affected HEAD exits 0: ${affectedRun.stderr}`);
assert.match(
  affectedRun.stdout,
  /No test files affected by the changes since HEAD\./,
  'and says there is nothing to run',
);

// plain Node tests are the ones that start no window: this file is one, and the app's own tests are not
const withNode = runTests('--list', '--affected', 'HEAD', '--with-node');
assert.match(withNode.stdout, /^tests\/runTests\.ts$/m, '--with-node lists a plain Node test');
assert.doesNotMatch(withNode.stdout, /^tests\/smoke\.ts$/m, 'and not one that starts the app');
const parts = runTests('--list', '--affected', 'HEAD', '--with-node', '--parts');
assert.match(parts.stdout, /^[1-8]\n$/, '--parts gives a whole number of parts, 1 to 8');
const noParts = runTests('--list', '--affected', 'HEAD', '--parts');
assert.strictEqual(noParts.stdout, '0\n', 'and 0 for a pick with no file in it');

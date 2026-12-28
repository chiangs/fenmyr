// A change build on a process prototype must look like the build before it, so a process build changes src/flow.json and
// src/tweaks.json and nothing else, whatever the builder does. With a stand-in builder in a temp repo: a file it edits,
// adds or deletes outside those two is put back as the snapshot had it (a file added is removed, with the folders it
// leaves empty), the event and the record name them, and the files the build reports are the ones it kept. src/board.json
// holds the cards the builder was sent, in order, and is written after the snapshot, so it is part of the build's change
// and Undo this build takes it away. A screens build keeps what it changes. A file that can't go back fails the build in
// words that name it, and the call with a code.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CodeAgent } from '../src/host/codeAgent.ts';
import type { BuildEvent } from '../src/shared/build.ts';
import { HostError } from '../src/shared/hostError.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-keep-')));
// the host keeps its own files under XDG_DATA_HOME, read when its modules load
process.env.XDG_DATA_HOME = work;
const { startBuild } = await import('../src/host/build.ts');
const { PROCESS_FILES } = await import('../src/host/processFiles.ts');
const { putBackExcept, undo } = await import('../src/host/prototypes.ts');

const dir = 'prototypes/leave';
// the flow a prototype has once a build has written it, and the same with another name: a build that leaves a flow as it is
// is checked against it, and one that changes it keeps the change. The kit's own flow is blank, which a build must not leave.
const FLOW = fs.readFileSync('tests/fixtures/flow/leave.flow.json', 'utf8');
const RENAMED = FLOW.replace('"name": "Leave request"', '"name": "Time off"');
assert.notStrictEqual(RENAMED, FLOW, 'the fixture is named Leave request');
const APP = 'export const App = () => null;\n';

// A repo with a prototype as one is when it is made: its files committed, and the kit's engine not committed yet. Each
// check has a repo of its own, so none starts from what another left.
let made = 0;
function repoWith() {
  const repo = path.join(work, `acme${++made}`),
    folder = path.join(repo, dir);
  const write = (file: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    fs.writeFileSync(path.join(folder, file), body);
  };
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
  fs.mkdirSync(folder, { recursive: true });
  git('init', '-q', '-b', 'main');
  write('src/flow.json', FLOW);
  write('src/tweaks.json', '{}\n');
  write('src/App.tsx', APP);
  write('src/old.ts', 'x\ny\n');
  write('src/[odd].ts', 'odd\n');
  write('.gitignore', 'secret.env\n');
  git('add', '-A');
  git('commit', '-qm', 'Start');
  write('src/engine/run.ts', 'export const run = 1;\n');
  write('secret.env', 'KEY=1\n');
  return {
    repo,
    read: (file: string) => fs.readFileSync(path.join(folder, file), 'utf8'),
    there: (file: string) => fs.existsSync(path.join(folder, file)),
  };
}

const CARDS = [
  { id: 'submit', type: 'note', title: 'Submit', wires: [{ to: 'pay', arrow: 'end', label: 'under £100' }] },
  { id: 'pay', type: 'note', title: 'Pay' },
];
// the page sends each card's brief as its text, which the builder is given as one list
const sentCards = CARDS.map(card => ({ id: card.id, text: JSON.stringify(card) }));

async function build(repo: string, agent: CodeAgent, kind?: 'process', cards: unknown = sentCards) {
  const events: BuildEvent[] = [],
    ended = Promise.withResolvers<BuildEvent[]>(),
    accesses: string[] = [];
  const watched: CodeAgent = (job, edited) => {
    accesses.push(job.access);
    return agent(job, edited);
  };
  const started = startBuild(
    { root: repo, dir, stack: 'react', request: 'Change the leave flow', cards, ...(kind ? { kind } : {}) },
    e => {
      events.push(e);
      if (e.type === 'done' || e.type === 'error') ended.resolve(events);
    },
    watched,
  );
  assert.equal(started.kind, 'started');
  const all = await ended.promise;
  return { events: all, end: all.at(-1), accesses };
}

const c = checks();

await c.check('a process build is run with the process access, and a screens build with the edit access', async () => {
  const quiet: CodeAgent = async () => 'Done.';
  assert.deepStrictEqual((await build(repoWith().repo, quiet, 'process')).accesses, ['process']);
  assert.deepStrictEqual((await build(repoWith().repo, quiet)).accesses, ['edit']);
});

await c.check('what a process build changes outside its flow goes back, and the flow’s change stays', async () => {
  const p = repoWith();
  const agent: CodeAgent = async ({ cwd }) => {
    const put = (file: string, body: string) => {
      fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
      fs.writeFileSync(path.join(cwd, file), body);
    };
    put('src/flow.json', RENAMED);
    put('src/tweaks.json', '{"a":1}\n');
    put('src/App.tsx', 'changed\n');
    put('src/extra.ts', 'added\n');
    put('src/extra/deeper/more.ts', 'added\n');
    fs.rmSync(path.join(cwd, 'src/old.ts'));
    put('src/[odd].ts', 'changed\n');
    // in the kit and never committed, but saved with the snapshot
    put('src/engine/run.ts', 'export const run = 2;\n');
    // ignored by git, so not saved with it, and never touched
    put('secret.env', 'KEY=2\n');
    return 'I built the flow.\nCARDS: src/flow.json=submit\nNEXT: none';
  };
  const { end } = await build(p.repo, agent, 'process');
  assert(end?.type === 'done', 'the build ended well');
  assert.strictEqual(p.read('src/flow.json'), RENAMED, 'the flow’s change stays');
  assert.strictEqual(p.read('src/tweaks.json'), '{"a":1}\n', 'and the controls’');
  assert.strictEqual(p.read('src/App.tsx'), APP, 'a file it edited is as it was');
  assert.strictEqual(p.read('src/old.ts'), 'x\ny\n', 'a file it deleted is back');
  assert.strictEqual(p.read('src/[odd].ts'), 'odd\n', 'a file named with brackets goes back as itself');
  assert.strictEqual(p.read('src/engine/run.ts'), 'export const run = 1;\n', 'so does a file no commit holds yet');
  assert(!p.there('src/extra.ts'), 'a file it added is gone');
  assert(!p.there('src/extra'), 'with the folders it left empty');
  assert(p.there('src'), 'but not the folders that are not');
  assert.strictEqual(p.read('secret.env'), 'KEY=2\n', 'a file git ignores is never touched');
  assert.deepStrictEqual(
    end.putBack.toSorted(),
    [
      'src/App.tsx',
      'src/[odd].ts',
      'src/engine/run.ts',
      'src/extra.ts',
      'src/extra/deeper/more.ts',
      'src/old.ts',
    ].toSorted(),
    'the event names each',
  );
  assert.deepStrictEqual(
    end.files.map(f => f.path).toSorted(),
    ['src/board.json', 'src/flow.json', 'src/tweaks.json'],
    'and the files it reports are the ones it kept, with the board it was sent',
  );
  assert.strictEqual(end.text, 'I built the flow.', 'her words are as she wrote them');
});

await c.check('a build that changes only its flow puts nothing back', async () => {
  const p = repoWith();
  const { end } = await build(
    p.repo,
    async ({ cwd }) => {
      fs.writeFileSync(path.join(cwd, 'src/flow.json'), RENAMED);
      return 'Done.';
    },
    'process',
  );
  assert(end?.type === 'done');
  assert.deepStrictEqual(end.putBack, []);
});

await c.check('src/board.json holds the cards the builder was sent, in the order they were sent', async () => {
  const p = repoWith();
  const seen: string[] = [];
  const { end } = await build(
    p.repo,
    async ({ cwd, prompt }) => {
      seen.push(prompt, fs.readFileSync(path.join(cwd, 'src/board.json'), 'utf8'));
      // a builder that writes there anyway
      fs.writeFileSync(path.join(cwd, 'src/board.json'), '{"v": 1, "cards": []}');
      return 'Done.';
    },
    'process',
    [...sentCards].reverse(),
  );
  assert(end?.type === 'done');
  const [prompt = '', board = ''] = seen;
  assert.deepStrictEqual(JSON.parse(board), { v: 1, cards: [...CARDS].reverse() }, 'written before the run');
  assert(prompt.includes('src/board.json is the board as it was sent to you'), 'and the builder is told what it is');
  assert.strictEqual(p.read('src/board.json'), board, 'and it stays as it was sent, even when the builder wrote there');
});

await c.check(
  'with no cards the board holds none, and cards that can’t be read fail the build before it runs',
  async () => {
    const p = repoWith();
    await build(p.repo, async () => 'Done.', 'process', []);
    assert.deepStrictEqual(JSON.parse(p.read('src/board.json')), { v: 1, cards: [] });
    let ran = false;
    const { end } = await build(
      repoWith().repo,
      async () => {
        ran = true;
        return 'Done.';
      },
      'process',
      [{ id: 'n1', text: 'not json' }],
    );
    assert(end?.type === 'error', 'the build fails');
    assert.strictEqual(end.text, 'The cards for this build couldn’t be read.', 'in words that say why');
    assert(!ran, 'and the builder never runs');
  },
);

await c.check('Undo this build takes the board it wrote away with the rest of the build', async () => {
  const p = repoWith();
  const { events } = await build(p.repo, async () => 'Done.', 'process');
  const [start] = events;
  assert(start?.type === 'start');
  assert(p.there('src/board.json'), 'the build wrote the board');
  await undo(p.repo, dir, start.snapshot);
  assert(!p.there('src/board.json'), 'and the snapshot, taken before it, has none');
});

await c.check('a screens build keeps what it changes, and puts nothing back', async () => {
  const p = repoWith();
  const agent: CodeAgent = async ({ cwd }) => {
    fs.writeFileSync(path.join(cwd, 'src/App.tsx'), 'a screen\n');
    fs.writeFileSync(path.join(cwd, 'src/extra.ts'), 'added\n');
    return 'Done.';
  };
  const { end } = await build(p.repo, agent);
  assert(end?.type === 'done');
  assert.strictEqual(p.read('src/App.tsx'), 'a screen\n', 'its edit stays');
  assert(p.there('src/extra.ts'), 'and its new file');
  assert(!p.there('src/board.json'), 'a screens build is sent no board file');
  assert.deepStrictEqual(end.putBack, []);
  assert.deepStrictEqual(end.files.map(f => f.path).toSorted(), ['src/App.tsx', 'src/extra.ts'], 'both are its change');
});

// a folder nobody may write into holds a file that can't be removed, which the user running this can't do as root, and
// which chmod can't make on Windows, where it changes nothing but a file's read-only flag
await c.check('a file that can’t be put back fails the build, naming it, and the call with a code', async () => {
  if (process.getuid?.() === 0 || process.platform === 'win32') return;
  const p = repoWith(),
    locked = path.join(p.repo, dir, 'src/locked');
  try {
    const { end, events } = await build(
      p.repo,
      async ({ cwd }) => {
        fs.mkdirSync(path.join(cwd, 'src/locked'));
        fs.writeFileSync(path.join(cwd, 'src/locked/a.ts'), 'added\n');
        fs.chmodSync(path.join(cwd, 'src/locked'), 0o555);
        return 'Done.';
      },
      'process',
    );
    assert(end?.type === 'error', 'the build fails, with no pretence that it kept to the flow');
    assert.strictEqual(end.text, 'src/locked/a.ts couldn’t be put back.');
    assert(end.snapshot && events[0]?.type === 'start', 'with its snapshot, so Undo this build still works');
    assert(
      end.files.some(f => f.path === 'src/locked/a.ts'),
      'and the file it couldn’t put back is listed',
    );
    await assert.rejects(
      putBackExcept(p.repo, dir, end.snapshot, PROCESS_FILES),
      (e: unknown) => e instanceof HostError && e.code === 'failed' && e.message === end.text,
    );
  } finally {
    fs.chmodSync(locked, 0o755);
  }
});

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('PROCESS KEEP OK');

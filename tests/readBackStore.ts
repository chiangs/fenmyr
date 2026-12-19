// Where a process prototype keeps the readings of its board the person said are right, with no app: checks/read-back.json
// in its folder, outside the files a build may change and outside src/, so no build can write it and no kit update touches
// it. A process build that writes, rewrites or deletes it finds it put back as it was, and named among what went back; a
// yes sent while a build runs in the repo is answered busy, with nothing written. The keys are kept sorted and once each,
// a file that is missing or doesn't read has none, a key that is not one is refused, and a folder that is gone is missing.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CodeAgent } from '../src/host/codeAgent.ts';
import type { BuildEvent } from '../src/shared/build.ts';
import { HostError } from '../src/shared/hostError.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-read-back-')));
// the host keeps its own files under XDG_DATA_HOME, read when its modules load
process.env.XDG_DATA_HOME = work;
const { startBuild, unlessBuilding } = await import('../src/host/build.ts');
const { CHECKS_DIR, PROCESS_FILES, READ_BACK_FILE } = await import('../src/host/processFiles.ts');
const { readBackYes, writeReadBackYes } = await import('../src/host/processChecks.ts');
const { kitPlan, readKit } = await import('../src/host/kitPlan.ts');

const dir = 'prototypes/pilots';
const FLOW = fs.readFileSync('tests/fixtures/flow/pilots.flow.json', 'utf8');

let made = 0;
function repoWith() {
  const repo = path.join(work, `acme${++made}`),
    folder = path.join(repo, dir);
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  git('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(folder, 'src/flow.json'), FLOW);
  fs.writeFileSync(path.join(folder, 'src/tweaks.json'), '{}\n');
  git('add', '-A');
  git('commit', '-qm', 'Start');
  return { repo, file: path.join(folder, READ_BACK_FILE) };
}

async function build(repo: string, agent: CodeAgent) {
  const ended = Promise.withResolvers<Extract<BuildEvent, { type: 'done' | 'error' }>>();
  const started = startBuild(
    { root: repo, dir, stack: 'react', request: 'Change the triage', cards: [], kind: 'process' },
    e => {
      if (e.type === 'done' || e.type === 'error') ended.resolve(e);
    },
    agent,
  );
  assert.strictEqual(started.kind, 'started');
  return ended.promise;
}

const c = checks();

await c.check('the file is outside what a build may change and outside src/', () => {
  assert.strictEqual(READ_BACK_FILE, 'checks/read-back.json');
  assert.ok(READ_BACK_FILE.startsWith(`${CHECKS_DIR}/`));
  assert.ok(!PROCESS_FILES.includes(READ_BACK_FILE), 'a build’s change to it is put back');
  assert.ok(!READ_BACK_FILE.startsWith('src/'), 'the kit never brings one and the preview never bundles it');
});

await c.check('the keys are kept sorted and once each, and read back as they were kept', async () => {
  const { repo, file } = repoWith();
  assert.deepStrictEqual(await readBackYes(repo, dir), [], 'none before any is said');
  assert.deepStrictEqual(await writeReadBackYes(repo, dir, ['b2', 'a1', 'b2']), { kind: 'written' });
  assert.strictEqual(fs.readFileSync(file, 'utf8'), '{\n  "yes": [\n    "a1",\n    "b2"\n  ]\n}\n');
  assert.deepStrictEqual(await readBackYes(repo, dir), ['a1', 'b2']);
  await writeReadBackYes(repo, dir, ['c3']);
  assert.deepStrictEqual(await readBackYes(repo, dir), ['c3'], 'the list sent is the whole list');
  fs.writeFileSync(file, '{"yes": ["ok", 5, "../x", "NOT"]');
  assert.deepStrictEqual(await readBackYes(repo, dir), [], 'a file that doesn’t read has none');
  fs.writeFileSync(file, '{"yes": ["ok", 5, "../x", "NOT"]}');
  assert.deepStrictEqual(await readBackYes(repo, dir), ['ok'], 'and a key that is not one is left out');
});

await c.check('a key that is not one is refused, and a prototype that is gone is missing', async () => {
  const { repo } = repoWith();
  await assert.rejects(
    writeReadBackYes(repo, dir, ['../../x']),
    (e: unknown) => e instanceof HostError && e.code === 'bad-args',
  );
  await assert.rejects(
    writeReadBackYes(repo, 'prototypes/gone', ['a1']),
    (e: unknown) => e instanceof HostError && e.code === 'missing',
  );
  assert.ok(!fs.existsSync(path.join(repo, 'prototypes/gone')), 'and no folder is made for it');
});

await c.check('a process build that writes the file finds it put back as it was, and named', async () => {
  const { repo, file } = repoWith();
  await writeReadBackYes(repo, dir, ['a1']);
  const kept = fs.readFileSync(file, 'utf8');
  const end = await build(repo, async ({ cwd }) => {
    fs.writeFileSync(path.join(cwd, READ_BACK_FILE), '{"yes": ["builder"]}\n');
    return 'Done.';
  });
  assert.ok(end.type === 'done', 'the build ended well');
  assert.strictEqual(fs.readFileSync(file, 'utf8'), kept);
  assert.deepStrictEqual(end.putBack, [READ_BACK_FILE]);
});

await c.check('a process build that deletes the file, or makes one where there was none, is put back too', async () => {
  const deleted = repoWith();
  await writeReadBackYes(deleted.repo, dir, ['a1']);
  const end = await build(deleted.repo, async ({ cwd }) => {
    fs.rmSync(path.join(cwd, CHECKS_DIR), { recursive: true });
    return 'Done.';
  });
  assert.ok(end.type === 'done');
  assert.deepStrictEqual(await readBackYes(deleted.repo, dir), ['a1'], 'a deleted one is back');
  const none = repoWith();
  await build(none.repo, async ({ cwd }) => {
    fs.mkdirSync(path.join(cwd, CHECKS_DIR));
    fs.writeFileSync(path.join(cwd, READ_BACK_FILE), '{"yes": ["builder"]}\n');
    return 'Done.';
  });
  assert.ok(!fs.existsSync(none.file), 'one it made is gone');
  assert.ok(!fs.existsSync(path.dirname(none.file)), 'with the folder it made');
});

await c.check('a yes sent while a build runs in the repo is answered busy, with nothing written', async () => {
  const { repo, file } = repoWith();
  const going = Promise.withResolvers<void>();
  const ran = Promise.withResolvers<void>();
  const ended = build(repo, async () => {
    ran.resolve();
    await going.promise;
    return 'Done.';
  });
  await ran.promise;
  let wrote = false;
  const answer = await unlessBuilding('protoWriteReadBack', { root: repo }, () => {
    wrote = true;
    return writeReadBackYes(repo, dir, ['a1']);
  });
  assert.deepStrictEqual(answer, { kind: 'busy' });
  assert.ok(!wrote && !fs.existsSync(file));
  going.resolve();
  await ended;
  assert.deepStrictEqual(await unlessBuilding('protoWriteReadBack', { root: repo }, () => ({ kind: 'written' })), {
    kind: 'written',
  });
});

await c.check('a kit update neither writes nor removes it', () => {
  const kit = readKit(path.resolve('src/kit/process'));
  const { write, remove } = kitPlan(kit, [READ_BACK_FILE, 'src/flow.json']);
  assert.ok(!write.includes(READ_BACK_FILE) && !remove.includes(READ_BACK_FILE));
});

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('READ BACK STORE OK');

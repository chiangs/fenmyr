// Where a process prototype keeps the person's own cases with the ends they expect, with no app: checks/cases.json in its
// folder, beside read-back.json, outside the files a build may change and outside src/, so no build can write it and no kit
// update touches it. A process build that writes, deletes or makes it finds it put back as it was; a list sent while a build
// runs in the repo is answered busy, with nothing written. A list is kept whole only when every case in it reads, a file
// that is missing, too big or doesn't read has none, a case in it that doesn't read is left out, and a folder that is gone
// is missing.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CodeAgent } from '../src/host/codeAgent.ts';
import type { BuildEvent } from '../src/shared/build.ts';
import { HostError } from '../src/shared/hostError.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-own-cases-')));
// the host keeps its own files under XDG_DATA_HOME, read when its modules load
process.env.XDG_DATA_HOME = work;
const { startBuild, unlessBuilding } = await import('../src/host/build.ts');
const { CHECKS_DIR, OWN_CASES_FILE, PROCESS_FILES } = await import('../src/host/processFiles.ts');
const { ownCases, writeOwnCases } = await import('../src/host/processChecks.ts');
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
  return { repo, file: path.join(folder, OWN_CASES_FILE) };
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

const SMALL = { id: 'own-1', name: 'Small claim', values: { amount: 40 }, expect: { end: 'paid', name: 'Paid' } };
const kept = (k: Record<string, unknown>) => ({
  values: {},
  choices: {},
  takes: {},
  cards: [],
  keepsRules: false,
  ...k,
});
const refusedAs = (code: string) => (e: unknown) => e instanceof HostError && e.code === code;

await c.check('the file is beside read-back.json, outside what a build may change and outside src/', () => {
  assert.strictEqual(OWN_CASES_FILE, 'checks/cases.json');
  assert.ok(OWN_CASES_FILE.startsWith(`${CHECKS_DIR}/`));
  assert.ok(!PROCESS_FILES.includes(OWN_CASES_FILE), 'a build’s change to it is put back');
  assert.ok(!OWN_CASES_FILE.startsWith('src/'), 'the kit never brings one and the preview never bundles it');
});

await c.check('the list is kept whole and read back as it was kept', async () => {
  const { repo, file } = repoWith();
  assert.deepStrictEqual(await ownCases(repo, dir), [], 'none before any is written');
  assert.deepStrictEqual(await writeOwnCases(repo, dir, JSON.stringify([SMALL])), { kind: 'written' });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { cases: [kept(SMALL)] });
  assert.deepStrictEqual(await ownCases(repo, dir), [kept(SMALL)]);
  await writeOwnCases(repo, dir, '[]');
  assert.deepStrictEqual(await ownCases(repo, dir), [], 'the list sent is the whole list');
});

await c.check('a list with a case that doesn’t read is refused whole, and nothing is written', async () => {
  const { repo, file } = repoWith();
  await writeOwnCases(repo, dir, JSON.stringify([SMALL]));
  const before = fs.readFileSync(file, 'utf8');
  for (const bad of [
    'not json',
    '{"cases": []}',
    JSON.stringify([SMALL, { id: '../x', name: 'Bad' }]),
    JSON.stringify([SMALL, SMALL]),
    JSON.stringify([{ ...SMALL, expect: { end: 'paid' } }]),
    JSON.stringify(Array.from({ length: 201 }, (_, i) => ({ id: `own-${i}`, name: `Case ${i}` }))),
    `[${' '.repeat(1_000_001)}]`,
  ])
    await assert.rejects(writeOwnCases(repo, dir, bad), refusedAs('bad-args'), bad.slice(0, 40));
  assert.strictEqual(fs.readFileSync(file, 'utf8'), before);
  await assert.rejects(writeOwnCases(repo, 'prototypes/gone', '[]'), refusedAs('missing'));
  assert.ok(!fs.existsSync(path.join(repo, 'prototypes/gone')), 'and no folder is made for it');
});

await c.check(
  'a file that doesn’t read or is too big has none, and a case in it that doesn’t read is left out',
  async () => {
    const { repo, file } = repoWith();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{"cases": [');
    assert.deepStrictEqual(await ownCases(repo, dir), []);
    fs.writeFileSync(file, JSON.stringify({ cases: [SMALL, { id: 'x y', name: 'Bad' }, 5] }));
    assert.deepStrictEqual(await ownCases(repo, dir), [kept(SMALL)]);
    fs.writeFileSync(file, JSON.stringify({ cases: [SMALL], pad: 'x'.repeat(1_000_001) }));
    assert.deepStrictEqual(await ownCases(repo, dir), [], 'one past a million bytes is not read');
  },
);

await c.check('a process build that writes the file finds it put back as it was, and named', async () => {
  const { repo, file } = repoWith();
  await writeOwnCases(repo, dir, JSON.stringify([SMALL]));
  const was = fs.readFileSync(file, 'utf8');
  const end = await build(repo, async ({ cwd }) => {
    fs.writeFileSync(
      path.join(cwd, OWN_CASES_FILE),
      JSON.stringify({ cases: [{ ...SMALL, expect: { end: 'x', name: 'X' } }] }),
    );
    return 'Done.';
  });
  assert.ok(end.type === 'done', 'the build ended well');
  assert.strictEqual(fs.readFileSync(file, 'utf8'), was);
  assert.deepStrictEqual(end.putBack, [OWN_CASES_FILE]);
});

await c.check('a process build that deletes the file, or makes one where there was none, is put back too', async () => {
  const deleted = repoWith();
  await writeOwnCases(deleted.repo, dir, JSON.stringify([SMALL]));
  const end = await build(deleted.repo, async ({ cwd }) => {
    fs.rmSync(path.join(cwd, OWN_CASES_FILE));
    return 'Done.';
  });
  assert.ok(end.type === 'done');
  assert.deepStrictEqual(await ownCases(deleted.repo, dir), [kept(SMALL)], 'a deleted one is back');
  const none = repoWith();
  await build(none.repo, async ({ cwd }) => {
    fs.mkdirSync(path.join(cwd, CHECKS_DIR));
    fs.writeFileSync(path.join(cwd, OWN_CASES_FILE), JSON.stringify({ cases: [SMALL] }));
    return 'Done.';
  });
  assert.ok(!fs.existsSync(none.file), 'one it made is gone');
});

await c.check('a list sent while a build runs in the repo is answered busy, with nothing written', async () => {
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
  const answer = await unlessBuilding('protoWriteOwnCases', { root: repo }, () => {
    wrote = true;
    return writeOwnCases(repo, dir, JSON.stringify([SMALL]));
  });
  assert.deepStrictEqual(answer, { kind: 'busy' });
  assert.ok(!wrote && !fs.existsSync(file));
  going.resolve();
  await ended;
});

await c.check('a kit update neither writes nor removes it', () => {
  const kit = readKit(path.resolve('src/kit/process'));
  const { write, remove } = kitPlan(kit, [OWN_CASES_FILE, 'src/flow.json']);
  assert.ok(!write.includes(OWN_CASES_FILE) && !remove.includes(OWN_CASES_FILE));
});

await c.check('the builder is told to read the person’s cases and never write them', async () => {
  const { buildProcess } = await import('../src/host/processPrompt.ts');
  const told = buildProcess({
    request: 'Build it.',
    purpose: '',
    cards: '',
    errors: '',
    design: '',
    myra: '',
    boardDesign: '',
    boardRules: '',
    ignoreRepo: { rules: false, design: false },
    pictures: '',
  });
  assert.match(told, /checks\/cases\.json, when there is one, holds cases the person wrote/);
  assert.match(told, /read them and never write the file/);
  assert.match(told, /never to make one of their cases pass/);
});

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('OWN CASES STORE OK');

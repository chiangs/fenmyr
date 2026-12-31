// A local choice never runs on Claude. Every call that carries Myra's model is made with a local one, whole and damaged,
// next to a stand-in Claude Code that writes down each time it is started: it never is, and the call fails with the code
// that says why. No window: the rule is the host's, whatever the page sends.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HostError } from '../src/shared/hostError.ts';
import { isLocalJob, LOCAL_JOBS, type MyraJob } from '../src/shared/localJobs.ts';
import { checks } from './support/checks.ts';
import { claudeStandIn } from './support/claudeStandIn.ts';
import { SONNET } from './support/modelNames.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-local-never-')));
const started = path.join(work, 'started');
claudeStandIn(
  work,
  `require('node:fs').appendFileSync(${JSON.stringify(started)}, 'x');
console.log(JSON.stringify({ type: 'result', is_error: false, result: 'ok' }));
`,
);
const claude = await import('../src/host/claude.ts');
const { startBuild } = await import('../src/host/build.ts');
const { explainCode } = await import('../src/host/explain.ts');

const repo = path.join(work, 'acme'),
  dir = 'prototypes/checkout';
fs.mkdirSync(path.join(repo, dir), { recursive: true });
fs.writeFileSync(path.join(repo, dir, 'index.html'), '<h1>Hi</h1>\n');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], { encoding: 'utf8' });
git('init', '-q', '-b', 'main');
git('add', '-A');
git('commit', '-qm', 'Start');

// ended when the build is, so a run of Claude Code it starts has happened by then
const build = (myraModel: unknown) =>
  new Promise<void>((ended, failed) => {
    const ask = { root: repo, dir, stack: 'react', request: 'Add a total', myraModel };
    startBuild(ask, e => {
      if (e.type === 'done') ended();
      if (e.type === 'error') failed(new Error(e.text));
    });
  });
// a job with no call here doesn't compile
const calls: Record<MyraJob, (myraModel: unknown) => Promise<unknown>> = {
  ask: myraModel => claude.ask({ prompt: 'Hi', board: {}, myraModel }),
  rewrite: myraModel => claude.rewrite({ text: 'Hi', myraModel }),
  drawFill: myraModel => claude.drawFill({ images: [], myraModel }),
  higgsQuote: myraModel => claude.higgsQuote({ myraModel }),
  higgsMake: myraModel => claude.higgsMake({ images: [], myraModel }),
  protoBuild: build,
  protoExplain: myraModel => explainCode({ root: repo, dir, files: [], myraModel }),
};
const jobs = Object.keys(LOCAL_JOBS).filter((job): job is MyraJob => Object.hasOwn(calls, job));
const local: Record<string, unknown> = {
  'a local model': { provider: 'ollama', id: 'm' },
  'one with an effort': { provider: 'ollama', id: 'm', effort: 'high' },
  'one that names no model': { provider: 'ollama' },
  'one whose id is a number': { provider: 'ollama', id: 5 },
  'one with a field no version knows': { provider: 'ollama', id: 'm', more: { a: 1 } },
  'one of a provider only a later version knows': { provider: 'llamacpp', id: 'm' },
  'one whose provider is damaged': { provider: ['ollama'], id: 'm' },
  'one that names a model of Claude’s': { provider: 'ollama', id: SONNET.id },
};

const c = checks();
await c.check(
  'the stand-in is started by each call on a choice of Claude’s, so its silence means something',
  async () => {
    for (const job of jobs) {
      fs.rmSync(started, { force: true });
      await calls[job]({ provider: 'claude-code', id: SONNET.id });
      assert.ok(fs.existsSync(started), job);
    }
  },
);
git('add', '-A');
git('commit', '-qm', 'Built', '--allow-empty');
for (const job of jobs)
  await c.check(`${job} never starts Claude Code for a local choice, and says why`, async () => {
    fs.rmSync(started, { force: true });
    for (const [what, myraModel] of Object.entries(local)) {
      const e = await calls[job](myraModel).then(
        () => assert.fail(`${what} was answered`),
        (e: unknown) => e,
      );
      assert.ok(e instanceof HostError, `${what}: ${String(e)}`);
      assert.strictEqual(e.code, isLocalJob(job) ? 'no-server' : 'not-local', what);
    }
    assert.ok(!fs.existsSync(started), 'nothing went to Claude');
    assert.strictEqual(git('status', '--porcelain'), '', 'and nothing was written in the repo');
  });
fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('LOCAL NEVER CLAUDE OK');

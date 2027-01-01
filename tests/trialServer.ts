// The trial of local models on a server of its own: started with nothing that was set for another, and gone when the run is
// over, however it ends. A stand-in is started in place of Ollama, and no graphics card is asked.
import assert from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { plainEnv, spilled } from '../tools/local-trial/plainServer.ts';
import { openRaw } from '../tools/local-trial/raw.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-trial-server-')));
const bin = path.join(work, 'bin'),
  models = path.join(work, 'models'),
  list = path.join(work, 'models.json'),
  ROOT = path.resolve(import.meta.dirname, '..');
fs.mkdirSync(bin);
fs.mkdirSync(path.join(models, 'blobs'), { recursive: true });
fs.writeFileSync(list, JSON.stringify([{ tag: 'small:4b', family: 'a', class: '4b', quant: '4bit' }]));
const program = (name: string, text: string) =>
  fs.writeFileSync(path.join(bin, name), `#!${process.execPath}\n${text}`, { mode: 0o755 });
program('nvidia-smi', 'process.exit(1);');
program(
  'ollama',
  `const fs = require('node:fs');
fs.writeFileSync(process.env.STAND_IN_PID, String(process.pid));
if (process.env.STAND_IN === 'deaf') process.on('SIGTERM', () => {});
if (process.env.STAND_IN === 'spills')
  console.log('starting llama-server\\nprojected to use 30 MiB\\ncannot meet free memory target of 1 MiB');
if (process.env.STAND_IN === 'silent') setInterval(() => {}, 1000);
else import(${JSON.stringify(path.join(ROOT, 'tests/support/ollamaStandIn.ts'))}).then(async m => {
  const s = await m.ollamaStandIn(Number(process.env.OLLAMA_HOST.split(':')[1]));
  s.models([{ tag: 'small:4b', window: 40000, leaves: 600 }]);
  s.reply('Hello there', { pause: process.env.STAND_IN === 'slow' ? 3000 : 0 });
});`,
);

type Started = { isUp: () => boolean; pid: () => number };
const started: Started[] = [];
let runs = 0;
function start(how = '', ...more: string[]) {
  const into = path.join(work, `into-${++runs}`),
    pid = path.join(work, `pid-${runs}`),
    args = ['tools/local-trial.ts', 'run', '--pilot', '--models', list, '--into', into, ...more],
    child = spawn(process.execPath, args, {
      cwd: ROOT,
      env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, STAND_IN: how, STAND_IN_PID: pid },
    });
  let said = '';
  child.stdout.on('data', (d: Buffer) => {
    said += d.toString();
  });
  child.stderr.on('data', (d: Buffer) => {
    said += d.toString();
  });
  // one that never ends is an end too, so that what is wrong is said
  const limit = setTimeout(() => child.kill('SIGKILL'), 20_000);
  const code = new Promise<number | string | null>(resolve => child.once('close', (n, how) => resolve(n ?? how)));
  void code.then(() => clearTimeout(limit));
  const isUp = () => {
    if (!fs.existsSync(pid)) return false;
    try {
      return process.kill(Number(fs.readFileSync(pid, 'utf8')), 0);
    } catch {
      return false;
    }
  };
  const one = { into, child, code, isUp, pid: () => Number(fs.readFileSync(pid, 'utf8')), said: () => said };
  started.push(one);
  return one;
}
const folderIn = (into: string) => path.join(into, fs.readdirSync(into)[0] ?? assert.fail('no run was begun'));

const c = checks();

await c.check('the trial’s own server has nothing that was set for another', () => {
  const env = { PATH: '/bin', OLLAMA_KV_CACHE_TYPE: 'q4_0', OLLAMA_CONTEXT_LENGTH: '57344', LLAMA_ARG_FIT: 'off' };
  assert.deepStrictEqual(plainEnv(env, '127.0.0.1:5', '/models', '/home'), {
    PATH: '/bin',
    HOME: '/home',
    OLLAMA_HOST: '127.0.0.1:5',
    OLLAMA_MODELS: '/models',
    OLLAMA_NOPRUNE: '1',
    LLAMA_ARG_CACHE_RAM: '0',
  });
});

await c.check('a run on it says how it was set, and leaves no server behind', async () => {
  const r = start('', '--serve', models);
  assert.strictEqual(await r.code, 0, r.said());
  const raw = openRaw(folderIn(r.into));
  assert.ok(raw.runs.length > 1 && raw.runs.every(k => k.outcome.kind === 'answered'));
  assert.match(raw.about()?.starts[0]?.machine.settings ?? '', /no prompts kept/);
  assert.strictEqual(r.isUp(), false);
  const file = path.join(raw.dir, 'runs.jsonl');
  fs.copyFileSync(file, `${file}.whole`);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll(/"asked":"\w+"/g, '"asked":"another"'));
  const old = spawnSync(process.execPath, ['tools/local-trial.ts', 'score', raw.dir], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(old.status, 1);
  assert.match(old.stderr, /changed since this was run/);
  fs.renameSync(`${file}.whole`, file);
  const without = start('', '--into', r.into);
  assert.strictEqual(await without.code, 1);
  assert.match(without.said(), /begun with --serve/);
});

await c.check('a model that doesn’t fit on the card is left out of a run on it', async () => {
  const r = start('spills', '--serve', models);
  assert.strictEqual(await r.code, 1);
  assert.match(r.said(), /small:4b doesn't fit on the graphics card.*Not run: small:4b at 16000/s);
  assert.deepStrictEqual(openRaw(folderIn(r.into)).runs, []);
});

await c.check('it is gone too when the run is stopped, however that is done', async () => {
  const stops = (['SIGINT', 'SIGTERM', 'SIGHUP'] as const).map(async how => {
    const r = start('slow', '--serve', models);
    await eventually(() => /loaded in/.test(r.said()), true);
    r.child.kill(how);
    // again, while the model is being let go
    setTimeout(() => r.child.kill(how), 200);
    assert.strictEqual(await r.code, 1, how);
    assert.match(r.said(), /Stopped\. Start it again/);
    assert.strictEqual(r.isUp(), false, how);
  });
  await Promise.all(stops);
});

await c.check('also while it is starting, and when it won’t listen', async () => {
  const silent = start('silent', '--serve', models),
    deaf = start('deaf', '--serve', models);
  await eventually(silent.isUp, true);
  silent.child.kill('SIGINT');
  const from = performance.now();
  assert.strictEqual(await silent.code, 1);
  assert.ok(performance.now() - from < 8_000, 'without waiting for all the time it may take to start');
  assert.match(silent.said(), /Stopped/);
  assert.strictEqual(await deaf.code, 0, deaf.said());
  assert.deepStrictEqual([silent.isUp(), deaf.isUp()], [false, false]);
});

await c.check('two servers, or a folder without models, are refused before anything is started', async () => {
  const both = start('', '--serve', models, '--server', 'http://127.0.0.1:9'),
    none = start('', '--serve', work);
  assert.deepStrictEqual(await Promise.all([both.code, none.code]), [1, 1]);
  assert.match(both.said(), /not both/);
  assert.match(none.said(), /no models of Ollama's/);
  assert.ok(!fs.existsSync(both.into));
});

await c.check('a model that had to leave a part of itself off the card is known by the server’s log', () => {
  const fits =
      'starting llama-server\nprojected to use 5 MiB\nwill leave 9 >= 1 MiB of free device memory, no changes needed\n',
    not = 'starting llama-server\nprojected to use 30 MiB\ncannot meet free memory target of 1 MiB, need to reduce\n';
  assert.deepStrictEqual([fits, not, fits + not, not + fits, 'starting llama-server\n', ''].map(spilled), [
    false,
    true,
    true,
    false,
    false,
    false,
  ]);
});

for (const one of started) if (one.isUp()) process.kill(one.pid(), 'SIGKILL');
fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('TRIAL SERVER OK');

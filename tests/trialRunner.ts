// The trial of local models is run against a stand-in server: what each call sends and keeps, a run that is picked up where
// it stopped, one that won't start beside another model, and the person's own usage left alone.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isRecord } from '../src/shared/model.ts';
import { loadHost } from '../tools/local-trial/host.ts';
import type { Call } from '../tools/local-trial/matrix.ts';
import { openRaw, type Raw } from '../tools/local-trial/raw.ts';
import { runCalls } from '../tools/local-trial/runner.ts';
import { checks } from './support/checks.ts';
import { ollamaStandIn } from './support/ollamaStandIn.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-trial-runner-')));
const own = path.join(work, 'own');
process.env.XDG_DATA_HOME = own;
const server = await ollamaStandIn();
server.models([
  { tag: 'small:4b', window: 40_000 },
  { tag: 'other:4b', window: 40_000 },
  { tag: 'narrow:4b', window: 6_000 },
]);
const host = await loadHost(path.join(work, 'data'));
await host.setServer(server.address);

const call = (task: string, more: Partial<Call> = {}): Call => ({
  tag: 'small:4b',
  window: 16_000,
  prompt: 'short',
  think: false,
  temperature: 0.2,
  job: task.includes('/') ? 'ask' : 'rewrite',
  task,
  run: 1,
  ...more,
});
let folders = 0;
const fresh = () => openRaw(path.join(work, `runs-${++folders}`));
const run = (raw: Raw, calls: Call[], after: (line: string) => void | Promise<void> = () => {}) => {
  const from = server.sent().length,
    lines: string[] = [];
  const say = (line: string) => {
    lines.push(line);
    void after(line);
  };
  return {
    lines,
    done: runCalls(calls, { host, raw, say }),
    bodies: () =>
      server
        .sent()
        .slice(from)
        .flatMap(s => (s.path === '/api/chat' && isRecord(s.body) ? [s.body] : [])),
  };
};
const sentText = (b: Record<string, unknown>) =>
  Array.isArray(b.messages) && isRecord(b.messages[0]) ? b.messages[0].content : undefined;
const isWork = (b: Record<string, unknown>) => Array.isArray(b.messages) && b.messages.length > 0;

const c = checks({
  after: async () => {
    await server.mode('ok');
    server.reply('Hello there');
  },
});

await c.check('a call is sent as the app sends it, and everything about its answer is kept', async () => {
  server.reply('{"add":[]}', { read: 900, wrote: 7, cut: true });
  const raw = fresh(),
    r = run(raw, [call('add/small'), call('shorten', { think: true, temperature: 0.7 })]);
  await r.done;
  const [edit, rewrite] = r.bodies().filter(isWork);
  assert.ok(edit && rewrite);
  assert.deepStrictEqual(edit.options, { num_ctx: 16_000, num_predict: 2_000, temperature: 0.2 });
  assert.strictEqual(edit.think, false);
  assert.ok(isRecord(edit.format));
  assert.match(JSON.stringify(edit.messages), /You change a board of cards.*Bouncy castle/s);
  assert.deepStrictEqual(rewrite.options, { num_ctx: 16_000, num_predict: 5_500, temperature: 0.7 });
  assert.strictEqual(rewrite.think, true);
  assert.ok(!('format' in rewrite));
  const [kept] = openRaw(raw.dir).runs;
  assert.ok(kept?.outcome.kind === 'answered' && kept.loaded);
  const { ms, ...said } = kept.outcome;
  assert.deepStrictEqual(said, {
    kind: 'answered',
    text: '{"add":[]}',
    cut: true,
    read: 900,
    cached: 0,
    wrote: 7,
  });
  assert.ok(ms.total >= ms.first && ms.first >= 0 && kept.chars === String(sentText(edit)).length);
  assert.deepStrictEqual([kept.loaded.bytes, kept.loaded.onCard], [1_000_000_000, 1_000_000_000]);
});

await c.check('a model is loaded before its calls and let go before the next window', async () => {
  const r = run(fresh(), [call('tone'), call('add/small'), call('tone', { window: 8_000 })]);
  await r.done;
  assert.deepStrictEqual(
    r.bodies().map(b => (isWork(b) ? 'ask' : b.keep_alive === 0 ? 'let go' : JSON.stringify(b.options))),
    ['{"num_ctx":16000}', 'ask', 'ask', 'let go', '{"num_ctx":8000}', 'ask', 'let go'],
  );
});

await c.check('a run that is started again makes only the calls it hasn’t made', async () => {
  const raw = fresh(),
    calls = [call('tone'), call('grammar'), call('add/small')];
  await run(raw, calls.slice(0, 2)).done;
  // the power went in the middle of a line
  fs.appendFileSync(path.join(raw.dir, 'runs.jsonl'), '{"tag":"small:4b","win');
  const again = openRaw(raw.dir),
    r = run(again, calls);
  await r.done;
  assert.strictEqual(r.bodies().filter(isWork).length, 1);
  assert.match(r.lines[0] ?? '', /^1 calls to make, and 2 already made/);
  assert.deepStrictEqual(
    openRaw(raw.dir).runs.map(r => r.task),
    ['tone', 'grammar', 'add/small'],
  );
  const last = run(openRaw(raw.dir), calls);
  await last.done;
  assert.strictEqual(last.bodies().length, 0, 'not even a model is loaded');
});

await c.check('an answer that fails is kept as that, and the run goes on', async () => {
  const raw = fresh(),
    modes = ['drop', 'no-memory', 'too-long', 'ok'] as const,
    tasks = ['tone', 'grammar', 'numbers', 'norwegian', 'shorten'];
  await run(
    raw,
    tasks.map(t => call(t)),
    line => {
      const n = Number(/^(\d+) of/.exec(line)?.[1]),
        mode = modes[n - 1];
      return mode && server.mode(mode);
    },
  ).done;
  assert.deepStrictEqual(
    raw.runs.map(r => (r.outcome.kind === 'refused' ? `refused by the ${r.outcome.by}` : r.outcome.kind)),
    ['answered', 'failed', 'failed', 'refused by the server', 'answered'],
  );
});

await c.check('one the app would not send is kept as refused, and not sent', async () => {
  const raw = fresh(),
    r = run(raw, [call('sort/long-notes', { window: 3_000 })]);
  await r.done;
  assert.deepStrictEqual(raw.runs[0]?.outcome, { kind: 'refused', by: 'app' });
  assert.strictEqual(r.bodies().filter(isWork).length, 0);
});

await c.check('a server that has gone ends the run, and its call is made again', async () => {
  const raw = fresh(),
    calls = [call('tone'), call('grammar'), call('numbers')];
  await assert.rejects(
    run(raw, calls, line => (line.startsWith('1 of') ? server.mode('off') : undefined)).done,
    /doesn't answer any more/,
  );
  assert.deepStrictEqual(
    raw.runs.map(r => r.outcome.kind),
    ['answered'],
  );
  await server.mode('ok');
  server.free('small:4b');
  await run(raw, calls).done;
  assert.strictEqual(raw.runs.length, 3);
});

await c.check('nothing is run beside another model, before or meanwhile', async () => {
  server.hold('other:4b');
  const before = run(fresh(), [call('tone')]);
  await assert.rejects(before.done, /has other:4b loaded/);
  assert.strictEqual(before.bodies().length, 0);
  server.free('other:4b');
  const raw = fresh(),
    during = run(raw, [call('tone'), call('grammar')], line => {
      if (line.includes('loaded in')) server.hold('other:4b');
    });
  await assert.rejects(during.done, /has other:4b loaded/);
  assert.strictEqual(raw.runs.length, 0, 'and a figure it may have spoilt isn’t kept');
  server.free('other:4b');
});

await c.check(
  'a model that isn’t there, or can’t have the window, ends the run before it is asked anything',
  async () => {
    const gone = run(fresh(), [call('tone'), call('tone', { tag: 'gone:4b' })]);
    await assert.rejects(gone.done, /doesn't have gone:4b/);
    const narrow = run(fresh(), [call('tone', { tag: 'narrow:4b' })]);
    await assert.rejects(narrow.done, /narrow:4b was loaded with a window of 6000, not 16000/);
    assert.deepStrictEqual([...gone.bodies(), ...narrow.bodies()].filter(isWork), []);
    server.free('narrow:4b');
  },
);

await c.check('the calls are counted in the trial’s folder, and the host is loaded from no other', async () => {
  assert.ok(fs.existsSync(path.join(work, 'data', 'fenmyr', 'usage.json')));
  assert.ok(!fs.existsSync(own), 'nothing in the person’s');
  assert.strictEqual(process.env.XDG_DATA_HOME, own, 'whose folder is put back');
  await assert.rejects(loadHost(path.join(work, 'elsewhere')), /loaded before/);
});

await server.close();
fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('TRIAL RUNNER OK');

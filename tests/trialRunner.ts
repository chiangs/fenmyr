// The trial of local models is run against a stand-in server: what each call sends and keeps, a run that is picked up where
// it stopped, one that won't start beside another model, and the person's own usage left alone.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isRecord } from '../src/shared/model.ts';
import { loadHost } from '../tools/local-trial/host.ts';
import { type OnCard, takenBy } from '../tools/local-trial/machine.ts';
import type { Call } from '../tools/local-trial/matrix.ts';
import { openRaw, type Raw } from '../tools/local-trial/raw.ts';
import { installed, runCalls } from '../tools/local-trial/runner.ts';
import { askedOf } from '../tools/local-trial/sent.ts';
import { checks } from './support/checks.ts';
import { ollamaStandIn, type StandInModel } from './support/ollamaStandIn.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-trial-runner-')));
const own = path.join(work, 'own');
process.env.XDG_DATA_HOME = own;
const server = await ollamaStandIn();
const MODELS: StandInModel[] = [
  { tag: 'small:4b', window: 40_000, onCard: 600_000_000, loads: 60, leaves: 150 },
  { tag: 'other:4b', window: 40_000 },
  { tag: 'narrow:4b', window: 6_000 },
  { tag: 'heavy:32b', window: 40_000, heavy: true },
];
server.models(MODELS);
const host = await loadHost(path.join(work, 'data'));
await host.setServer(server.address);

const call = (task: string, more: Partial<Call> = {}): Call => ({
  tag: 'small:4b',
  window: 16_000,
  prompt: 'short',
  think: false,
  temperature: 0.2,
  job: task.includes('/') ? 'ask' : task.startsWith('says-') ? 'line' : 'rewrite',
  task,
  run: 1,
  ...more,
});
let folders = 0;
const fresh = () => openRaw(path.join(work, `runs-${++folders}`));
const start = { at: 'now', commit: 'abc', machine: { card: '', processor: '', memoryGB: 1, system: '', server: '' } };
const WAITS = { plain: 5, thinking: 5, load: 5, unload: 5, other: 5 };
type More = { signal?: AbortSignal; plain?: number; onTheCard?: () => OnCard | undefined; spilled?: () => boolean };
const run = (
  raw: Raw,
  calls: Call[],
  after: (line: string) => void | Promise<void> = () => {},
  { signal, plain = 5, onTheCard = () => undefined, spilled }: More = {},
) => {
  const from = server.sent().length,
    lines: string[] = [];
  const say = (line: string) => {
    lines.push(line);
    void after(line);
  };
  return {
    lines,
    done: runCalls(calls, {
      host,
      raw,
      say,
      signal,
      begin: async () => raw.begin('stage-1', start),
      onTheCard,
      spilled,
      waits: { ...WAITS, plain },
    }),
    bodies: () =>
      server
        .sent()
        .slice(from)
        .flatMap(s => (s.path === '/api/chat' && isRecord(s.body) ? [s.body] : [])),
  };
};
// after the system message, which is empty
const sentText = (b: Record<string, unknown>) =>
  Array.isArray(b.messages) && isRecord(b.messages[1]) ? b.messages[1].content : undefined;
const isWork = (b: Record<string, unknown>) => Array.isArray(b.messages) && b.messages.length > 1;
const kinds = (bodies: Record<string, unknown>[]) =>
  bodies.map(b =>
    isWork(b)
      ? 'ask'
      : Array.isArray(b.messages) && b.messages.length
        ? 'forget'
        : b.keep_alive === 0
          ? 'let go'
          : 'load',
  );

const c = checks({
  after: async () => {
    await server.mode('ok');
    server.reply('Hello there');
  },
});

await c.check('a call is sent as the app sends it, and everything about its answer is kept', async () => {
  server.reply('{"add":[]}', { read: 900, cached: 300, wrote: 7, cut: true, pause: 80 });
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
    cached: 300,
    wrote: 7,
    spent: { reading: 190, writing: 34 },
  });
  assert.strictEqual(ms.load, 121);
  assert.ok(ms.total - ms.first >= 70, `${ms.first} to ${ms.total}`);
  assert.ok(kept.loaded.ms >= 60, `loaded in ${kept.loaded.ms}`);
  assert.strictEqual(kept.chars, String(sentText(edit)).length);
  assert.strictEqual(kept.asked, askedOf(String(sentText(edit))));
  assert.deepStrictEqual([kept.loaded.bytes, kept.loaded.onCard], [1_000_000_000, 600_000_000]);
});

await c.check('a model is loaded before its calls and let go before the next window', async () => {
  const r = run(fresh(), [call('tone'), call('add/small'), call('tone', { window: 8_000 })]);
  await r.done;
  // before each call another prompt, so that none finds its own still there
  const once = ['forget', 'ask'];
  assert.deepStrictEqual(kinds(r.bodies()), ['load', ...once, ...once, 'let go', 'load', ...once, 'let go']);
  assert.deepStrictEqual(
    r.bodies().flatMap(b => (isRecord(b.options) ? [b.options.num_ctx] : [])),
    [16_000, 16_000, 16_000, 16_000, 16_000, 8_000, 8_000, 8_000],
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

await c.check('a call whose prompt has changed since is made again, and only that one', async () => {
  const raw = fresh(),
    calls = [call('tone'), call('grammar')],
    file = path.join(raw.dir, 'runs.jsonl');
  await run(raw, calls).done;
  const [first = '', ...rest] = fs.readFileSync(file, 'utf8').split('\n');
  fs.writeFileSync(file, [first.replace(/"asked":"\w+"/, '"asked":"another"'), ...rest].join('\n'));
  const again = openRaw(raw.dir);
  assert.deepStrictEqual(again.outdated(), ['tone']);
  const r = run(again, calls);
  await r.done;
  assert.strictEqual(r.bodies().filter(isWork).length, 1);
  const last = openRaw(raw.dir);
  assert.deepStrictEqual([last.outdated(), last.runs.map(k => k.task)], [[], ['grammar', 'tone']]);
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

await c.check('today’s prompt for Claude and a temperature of 0 are sent when they are asked for', async () => {
  const r = run(fresh(), [call('add/small', { prompt: 'full', window: 32_000, temperature: 0 })]);
  await r.done;
  const [sent] = r.bodies().filter(isWork);
  assert.ok(sent && isRecord(sent.options));
  assert.strictEqual(sent.options.temperature, 0);
  const text = String(sentText(sent));
  assert.ok(text.startsWith(host.persona.slice(0, 40)) || text.includes(host.persona), 'who Myra is');
  assert.match(text, /Bouncy castle/);
  assert.match(text, /what to do if it rains/);
  assert.doesNotMatch(text, /You change a board of cards/);
});

await c.check('a line in Myra’s voice is asked for and kept', async () => {
  const raw = fresh(),
    r = run(raw, [call('says-empty')]);
  await r.done;
  assert.match(String(sentText(r.bodies().filter(isWork)[0] ?? {})), /cloudberry.*first board/s);
  assert.strictEqual(raw.runs[0]?.outcome.kind, 'answered');
});

await c.check('a model that isn’t there ends the run before anything is asked or written', async () => {
  const raw = fresh(),
    gone = run(raw, [call('tone'), call('tone', { tag: 'gone:4b' })]);
  await assert.rejects(gone.done, /doesn't have gone:4b/);
  assert.deepStrictEqual([gone.bodies(), raw.about()], [[], undefined]);
});

await c.check('a model that can’t be run is let go and named, and the others get their turn', async () => {
  const raw = fresh(),
    tags = ['narrow:4b', 'heavy:32b', 'other:4b'],
    r = run(
      raw,
      tags.flatMap(tag => [call('tone', { tag }), call('grammar', { tag })]),
    );
  await assert.rejects(r.done, /Everything else is done. Not run: narrow:4b at 16000, heavy:32b at 16000/);
  assert.deepStrictEqual(
    raw.runs.map(k => `${k.tag} ${k.task}`),
    ['other:4b tone', 'other:4b grammar'],
  );
  assert.ok(r.lines.some(l => /narrow:4b.*window of 6000, not 16000/.test(l)));
  assert.ok(r.lines.some(l => /heavy:32b.*more system memory/.test(l)));
  await run(raw, [call('numbers')]).done;
});

await c.check('a model that was deleted meanwhile is left out, and that isn’t kept as its failure', async () => {
  const raw = fresh(),
    calls = [call('tone'), call('grammar'), call('numbers'), call('tone', { tag: 'other:4b' })];
  const r = run(raw, calls, line => {
    if (line.startsWith('1 of')) server.models(MODELS.slice(1));
  });
  await assert.rejects(r.done, /Not run: small:4b/);
  server.models(MODELS);
  server.free('small:4b');
  assert.deepStrictEqual(
    raw.runs.map(k => `${k.tag} ${k.outcome.kind}`),
    ['small:4b answered', 'other:4b answered'],
  );
});

await c.check('a model that was loaded again inside a call is loaded apart, and the call is made again', async () => {
  const raw = fresh(),
    r = run(raw, [call('tone'), call('grammar')], line => {
      if (line.startsWith('1 of')) server.replies({ text: 'Hi', goes: true });
    });
  await r.done;
  assert.ok(r.lines.some(l => /loaded again in the middle of grammar/.test(l)));
  const once = ['forget', 'ask'];
  assert.deepStrictEqual(kinds(r.bodies()), ['load', ...once, ...once, 'let go', 'load', ...once, 'let go']);
  assert.deepStrictEqual(
    raw.runs.map(k => k.outcome.kind === 'answered' && k.outcome.ms.load),
    [121, 121],
  );
});

await c.check('an answer that never comes is kept as a failure, and the run goes on', async () => {
  const raw = fresh();
  // its first words come at once, and then nothing
  server.replies({ text: 'Hi' }, { text: 'Hello' }, { text: 'Hi' }, { text: 'Hello there', pause: 5_000 });
  await run(raw, [call('tone'), call('grammar'), call('numbers')], () => {}, { plain: 0.3 }).done;
  assert.deepStrictEqual(
    raw.runs.map(k => k.outcome.kind),
    ['answered', 'failed', 'answered'],
  );
});

await c.check('a run that is stopped lets its model go, and loses only the call it was in', async () => {
  const raw = fresh(),
    stop = new AbortController(),
    calls = [call('tone'), call('grammar'), call('numbers')];
  const r = run(
    raw,
    calls,
    async line => {
      if (!line.startsWith('1 of')) return;
      await server.mode('stuck');
      setTimeout(() => stop.abort(new Error('Stopped.')), 50);
    },
    { signal: stop.signal },
  );
  await assert.rejects(r.done, /^Error: Stopped\.$/);
  assert.strictEqual(raw.runs.length, 1);
  assert.strictEqual(r.bodies().at(-1)?.keep_alive, 0);
  await server.mode('ok');
  const between = new AbortController(),
    next = fresh(),
    b = run(next, calls, line => (line.startsWith('1 of') ? between.abort(new Error('Stopped.')) : undefined), {
      signal: between.signal,
    });
  await assert.rejects(b.done, /^Error: Stopped\.$/);
  assert.strictEqual(b.bodies().filter(isWork).length, 1);
  server.models([{ tag: 'small:4b', window: 40_000, loads: 400 }]);
  const loading = new AbortController(),
    l = run(fresh(), calls, () => {}, { signal: loading.signal });
  setTimeout(() => loading.abort(new Error('Stopped.')), 150);
  await assert.rejects(l.done, /^Error: Stopped\.$/, 'also while a model is loading');
  server.models(MODELS);
});

await c.check('the memory a model takes is what the card says, once whatever was there before is gone', async () => {
  const raw = fresh(),
    none = { models: 0, bytes: 0 },
    one = (bytes: number) => ({ models: 1, bytes }),
    // what was let go a moment ago, twice, and then the model, which takes more once it is asked
    said = [one(5), one(5), none, one(7_000_000_000), one(8_000_000_000)];
  await run(raw, [call('tone')], () => {}, { onTheCard: () => said.shift() }).done;
  assert.strictEqual(raw.runs[0]?.loaded?.card, 8_000_000_000);
  assert.deepStrictEqual(said, []);
  const later = [none, one(7_000_000_000), one(7_000_000_000), { models: 2, bytes: 7_300_000_000 }],
    two = fresh(),
    during = run(two, [call('tone'), call('grammar')], () => {}, { onTheCard: () => later.shift() });
  await assert.rejects(during.done, /Another Ollama has loaded a model/);
  assert.strictEqual(two.runs.length, 1, 'and the figure it may have spoilt isn’t kept');
  const beside = run(fresh(), [call('tone')], () => {}, { onTheCard: () => one(5) });
  await assert.rejects(beside.done, /Another Ollama has a model on the graphics card/);
  assert.deepStrictEqual(kinds(beside.bodies()), []);
});

await c.check('a model that doesn’t fit on the card is left out, and named', async () => {
  const raw = fresh(),
    answers = [true, false],
    r = run(raw, [call('tone'), call('tone', { tag: 'other:4b' })], () => {}, {
      spilled: () => answers.shift() ?? false,
    });
  await assert.rejects(r.done, /Not run: small:4b at 16000/);
  assert.deepStrictEqual(
    raw.runs.map(k => k.tag),
    ['other:4b'],
  );
  assert.ok(r.lines.some(l => /small:4b doesn't fit on the graphics card/.test(l)));
});

await c.check('a server that keeps its prompts all the same is said to, once', async () => {
  server.reply('Hello there', { read: 900, cached: 880 });
  const r = run(fresh(), [call('tone'), call('grammar')]);
  await r.done;
  assert.strictEqual(r.lines.filter(l => /keeps the prompts.*--serve/.test(l)).length, 1);
});

await c.check('a server that is slow to list its models is asked again, and one that is off is named', async () => {
  let asked = 0;
  const slow = { ...host, listLocal: async () => (++asked < 3 ? [] : host.listLocal()) };
  assert.strictEqual((await installed(slow)).length, MODELS.length);
  await assert.rejects(installed({ ...host, listLocal: async () => [] }), /lists no models at http.*Is it running/);
});

await c.check('each start is written down with what it ran on, and only once it may run', async () => {
  const raw = fresh();
  server.hold('other:4b');
  await assert.rejects(run(raw, [call('tone')]).done);
  server.free('other:4b');
  assert.strictEqual(raw.about(), undefined);
  await run(raw, [call('tone')]).done;
  await run(raw, [call('tone')]).done;
  assert.deepStrictEqual(raw.about(), { v: 1, stage: 'stage-1', starts: [start] }, 'none for one with nothing to do');
  await run(raw, [call('grammar')]).done;
  assert.strictEqual(raw.about()?.starts.length, 2);
});

await c.check('of what is on the card only Ollama’s is counted', () => {
  const list = '/usr/bin/shell, 1748\n/usr/lib/ollama/llama-server --model /a,b, 5226\n/opt/editor --type=gpu, 136';
  assert.deepStrictEqual(takenBy(list), { models: 1, bytes: 5226 * 1024 * 1024 });
  assert.deepStrictEqual(takenBy('/usr/bin/shell, 1748'), { models: 0, bytes: 0 });
});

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

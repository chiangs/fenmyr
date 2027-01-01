// The client of an Ollama server: what a chat sends, how its stream is read, one chat at a time, stopping, errors with
// their codes, and no redirect followed. Against stand-ins on this computer, with no window.
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { type ErrorCode, HostError } from '../src/shared/hostError.ts';
import { LOCAL_FIGURES } from '../src/shared/localFigures.ts';
import { isRecord } from '../src/shared/model.ts';
import type { ModelEntry } from '../src/shared/models.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { textIfThere } from './support/fileText.ts';
import { ollamaStandIn } from './support/ollamaStandIn.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-ollama-client-')));
process.env.HOME = work;
process.env.USERPROFILE = work;
process.env.XDG_DATA_HOME = work;
type StandIn = Awaited<ReturnType<typeof ollamaStandIn>>;
const opened: StandIn[] = [];
const tag = 'qwen:27b';
async function standIn() {
  const s = await ollamaStandIn();
  s.models([{ tag, window: 32_000 }]);
  opened.push(s);
  return s;
}
const first = await standIn();
fs.mkdirSync(path.join(work, 'fenmyr'), { recursive: true });
fs.writeFileSync(path.join(work, 'fenmyr', 'local-server.json'), JSON.stringify({ address: first.address }));

const { chat, get, post, inCloud } = await import('../src/host/ollama.ts');
const { default: P } = await import('../src/host/paths.ts');

const model: ModelEntry = { id: tag, name: tag, efforts: [], context: 8_000 };
const messages = [{ role: 'user' as const, content: 'Hi' }];
type Options = Parameters<typeof chat>[3];
type Told = Parameters<NonNullable<Options['tell']>>[0];
const ask = (s: { address: string }, more: Partial<Options> = {}, entry = model) =>
  chat(new URL(s.address), entry, messages, { job: 'rewrite', cap: 100, ...more });
const limit = () => AbortSignal.timeout(10_000);
const chats = (s: StandIn) => s.sent().filter(one => one.path === '/api/chat');
const received = (s: StandIn, count: number) => eventually(() => chats(s).length, count, { label: 'chats received' });
const coded = (code: ErrorCode) => (e: unknown) => {
  assert.ok(e instanceof HostError, String(e));
  assert.strictEqual(e.code, code, e.message);
  return true;
};
// fails in place of waiting for ever
async function within<T>(work: Promise<T>, ms: number): Promise<T> {
  const over = new AbortController();
  // sleeps on purpose: the limit itself is what is tested
  const late = pause(ms, undefined, { signal: over.signal }).then(() => assert.fail(`still waiting after ${ms} ms`));
  try {
    return await Promise.race([work, late]);
  } finally {
    over.abort();
  }
}

// a server that writes exactly the bytes a test gives it, which the stand-in does not
async function rawServer(status: number, parts: Buffer[]) {
  const server = http.createServer((req, res) => {
    res.shouldKeepAlive = false;
    req.resume();
    req.on('end', async () => {
      if (req.url !== '/api/chat') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"models":[]}');
        return;
      }
      res.writeHead(status, { 'content-type': 'application/x-ndjson' });
      for (const part of parts) {
        res.write(part);
        // sleeps on purpose: so each part reaches the client as a chunk of its own
        await pause(40);
      }
      res.end();
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const at = server.address();
  assert.ok(at !== null && typeof at === 'object');
  return {
    address: `http://127.0.0.1:${at.port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

const c = checks();
await c.check('get and post give the parsed answer', async () => {
  const s = await standIn(),
    at = new URL(s.address);
  assert.deepStrictEqual(await get(at, '/api/version', limit()), { version: '0.40.26' });
  const shown = await post(at, '/api/show', { model: tag }, limit());
  assert.ok(typeof shown === 'object' && shown !== null && 'capabilities' in shown);
  assert.deepStrictEqual(shown.capabilities, ['completion']);
  assert.deepStrictEqual(s.sent().at(-1), { path: '/api/show', method: 'POST', body: { model: tag } });
});
await c.check('get and post reject when refused, broken or aborted', async () => {
  const s = await standIn(),
    at = new URL(s.address);
  await s.mode('off');
  await assert.rejects(get(at, '/api/version', limit()));
  await assert.rejects(post(at, '/api/show', { model: tag }, limit()));
  await s.mode('drop');
  await assert.rejects(post(at, '/api/chat', { model: tag }, limit()));
  await s.mode('hang');
  for (const call of [
    (signal: AbortSignal) => get(at, '/api/tags', signal),
    (signal: AbortSignal) => post(at, '/api/show', { model: tag }, signal),
  ]) {
    const gone = new AbortController(),
      from = s.sent().length,
      over = assert.rejects(call(gone.signal));
    await eventually(() => s.sent().length, from + 1);
    gone.abort();
    await within(over, 1_000);
  }
});
await c.check('a name or a record of the cloud is in the cloud', () => {
  assert.strictEqual(inCloud('gpt-oss:cloud'), true);
  assert.strictEqual(inCloud('gpt-oss:120b-cloud'), true);
  assert.strictEqual(inCloud('plain:7b', { remote_host: 'https://ollama.com:443' }), true);
  assert.strictEqual(inCloud('plain:7b', { remote_model: 'gpt-oss:120b' }), true);
  for (const name of ['qwen:27b', 'cloud', 'cloudy:7b', 'cloud-chat:7b', 'my-cloud:7b'])
    assert.strictEqual(inCloud(name), false, name);
  assert.strictEqual(inCloud('qwen:27b', { name: 'qwen:27b', size: 5 }), false);
});
await c.check('a chat sends the model, the messages and its options, and never keep_alive', async () => {
  const s = await standIn();
  const format = { type: 'object', properties: { text: { type: 'string' } } };
  await ask(s, { job: 'rewrite', cap: 321, format });
  await ask(s, { job: 'ask', cap: 55 });
  const sent = chats(s).map(({ body }) => body);
  const body = (job: 'ask' | 'rewrite', num_predict: number) => ({
    model: tag,
    // or Ollama adds the one the model's maker wrote
    messages: [{ role: 'system', content: '' }, ...messages],
    stream: true,
    think: false,
    truncate: false,
    options: { num_ctx: 8_000, num_predict, temperature: LOCAL_FIGURES.jobs[job].temperature },
  });
  assert.deepStrictEqual(sent, [{ ...body('rewrite', 321), format }, body('ask', 55)]);
  const own = [{ role: 'system' as const, content: 'Be brief.' }, ...messages];
  await chat(new URL(s.address), model, own, { job: 'ask', cap: 55 });
  assert.deepStrictEqual(chats(s).at(-1)?.body, { ...body('ask', 55), messages: own });
});
await c.check('the text is every piece together, with the server’s counts', async () => {
  const s = await standIn();
  s.reply('One two three four five six', { read: 71, wrote: 9 });
  const got = await ask(s);
  assert.deepStrictEqual(
    { text: got.text, cut: got.cut, read: got.read, wrote: got.wrote },
    { text: 'One two three four five six', cut: false, read: 71, wrote: 9 },
  );
  for (const [name, ms] of Object.entries(got.ms)) assert.ok(Number.isFinite(ms) && ms >= 0, `${name}: ${ms}`);
  assert.deepStrictEqual(Object.keys(got.ms).sort(), ['first', 'load', 'total']);
  s.reply('Half of', { cut: true });
  assert.strictEqual((await ask(s)).cut, true);
});
await c.check('a letter split between two pieces of the stream is whole', async () => {
  const text = 'Café 😀 €5';
  const lines = Buffer.from(
    `${JSON.stringify({ model: tag, message: { role: 'assistant', content: text }, done: false })}\n` +
      `${JSON.stringify({ model: tag, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 1, eval_count: 1, load_duration: 1, total_duration: 2 })}\n`,
  );
  // inside é, inside the emoji and inside €
  const cuts = [lines.indexOf('é') + 1, lines.indexOf('😀') + 2, lines.indexOf('€') + 1];
  const s = await rawServer(
    200,
    [0, ...cuts].map((from, i) => lines.subarray(from, cuts[i] ?? lines.length)),
  );
  try {
    assert.strictEqual((await ask(s)).text, text);
  } finally {
    s.close();
  }
});
await c.check('one chat at a time, whatever the callers do', async () => {
  const s = await standIn();
  await s.mode('loading');
  const all = Promise.all([ask(s), ask(s), ask(s)]);
  for (const count of [1, 2, 3]) {
    await received(s, count);
    // sleeps on purpose: a second chat that didn't wait its turn would arrive within this
    await pause(200);
    assert.strictEqual(chats(s).length, count);
    s.letGo();
  }
  await within(all, 5_000);
  assert.strictEqual(s.atOnce(), 1);
});
await c.check('a chat that fails doesn’t stop the next', async () => {
  const s = await standIn();
  const gone = ask(s, {}, { ...model, id: 'gone:1b' }),
    next = ask(s);
  await assert.rejects(within(gone, 5_000), coded('no-model'));
  assert.strictEqual((await within(next, 5_000)).text, 'Hello there');
  await s.mode('drop');
  const broken = assert.rejects(ask(s), coded('failed'));
  await within(broken, 5_000);
  await s.mode('ok');
  assert.strictEqual((await within(ask(s), 5_000)).text, 'Hello there');
});
await c.check('tell says loading then ready for a model that isn’t loaded as asked, and else nothing', async () => {
  const s = await standIn();
  const told: Told[] = [],
    tell = (one: Told) => void told.push(one);
  const both = [
    { state: 'loading', model: tag },
    { state: 'ready', model: tag },
  ];
  await ask(s, { tell });
  assert.deepStrictEqual(told.splice(0), both, 'not loaded');
  await ask(s, { tell });
  assert.deepStrictEqual(told.splice(0), [], 'loaded as asked');
  await ask(s, { tell }, { ...model, context: 16_000 });
  assert.deepStrictEqual(told.splice(0), both, 'loaded with another window');
});
await c.check('loading is followed by ready when the call fails', async () => {
  const s = await standIn();
  await s.mode('no-memory');
  const told: Told[] = [];
  await assert.rejects(ask(s, { tell: one => void told.push(one) }), coded('failed'));
  assert.deepStrictEqual(
    told.map(one => one.state),
    ['loading', 'ready'],
  );
});
await c.check('a refused connection is no-server', async () => {
  const s = await standIn();
  await s.mode('off');
  await assert.rejects(ask(s), coded('no-server'));
});
await c.check('a model the server hasn’t is no-model', async () => {
  const s = await standIn();
  await s.mode('lost-model');
  await assert.rejects(ask(s), coded('no-model'));
});
await c.check('a prompt longer than the window is not-sent, in our words', async () => {
  const s = await standIn();
  await s.mode('too-long');
  await assert.rejects(ask(s), (e: unknown) => {
    coded('not-sent')(e);
    assert.ok(String(e).includes('too long') && !String(e).includes('context length'), String(e));
    return true;
  });
});
await c.check('a name in the cloud is no-model, and is never sent', async () => {
  const s = await standIn();
  for (const id of ['gpt-oss:120b-cloud', 'gpt-oss:cloud']) {
    s.models([{ tag: id, cloud: true }]);
    await assert.rejects(ask(s, {}, { ...model, id }), coded('no-model'), id);
    assert.ok(!JSON.stringify(s.sent()).includes(id), id);
  }
  assert.strictEqual(chats(s).length, 0);
});
await c.check('a broken stream, one with no done line and the server’s own error are failed', async () => {
  const s = await standIn();
  for (const [mode, words] of [
    ['drop', ''],
    ['cut-clean', ''],
    ['late-error', 'CUDA out of memory'],
    ['no-memory', 'requires more system memory'],
  ] as const) {
    await s.mode(mode);
    await assert.rejects(within(ask(s), 5_000), (e: unknown) => {
      coded('failed')(e);
      assert.ok(String(e).includes(words), `${mode}: ${String(e)}`);
      return true;
    });
  }
});
await c.check('at most 200 characters of the server’s error are in the message', async () => {
  const error = Buffer.from(`${JSON.stringify({ error: '§'.repeat(1_000) })}\n`);
  for (const status of [500, 200]) {
    const s = await rawServer(status, [error]);
    try {
      await assert.rejects(ask(s), (e: unknown) => {
        coded('failed')(e);
        const kept = String(e).split('§').length - 1;
        assert.ok(kept > 0 && kept <= 200, `status ${status}: ${kept} characters of it`);
        return true;
      });
    } finally {
      s.close();
    }
  }
});
for (const mode of ['loading', 'hang'] as const)
  await c.check(`stopping a chat that is waiting (${mode}) ends it within a second`, async () => {
    const s = await standIn();
    await s.mode(mode);
    const gone = new AbortController(),
      over = assert.rejects(ask(s, { signal: gone.signal }), coded('failed'));
    await eventually(() => s.sent().length > 0, true);
    // with the server holding the chat itself, where it gets as far as sending one
    if (mode === 'loading') await received(s, 1);
    gone.abort();
    await within(over, 1_000);
    if (mode === 'loading') await eventually(s.stopped, 1, { label: 'chats hung up on' });
    s.letGo();
  });
await c.check('a chat stopped before its turn is never sent', async () => {
  const s = await standIn();
  await s.mode('loading');
  const running = ask(s);
  await received(s, 1);
  const gone = new AbortController(),
    over = assert.rejects(ask(s, { signal: gone.signal }), coded('failed'));
  gone.abort();
  s.letGo();
  await within(running, 5_000);
  await within(over, 5_000);
  await s.mode('ok');
  await within(ask(s), 5_000);
  assert.strictEqual(chats(s).length, 2, 'the first and the one after');
  await assert.rejects(within(ask(s, { signal: AbortSignal.abort() }), 5_000), coded('failed'));
  assert.strictEqual(chats(s).length, 2, 'nor one stopped before it was made');
});
await c.check(
  'an answer leaves one line in the log and one row in the tally, with its counts and none of the words',
  async () => {
    const s = await standIn(),
      file = path.join(P.support, 'logs', 'fenmyr.log'),
      before = (textIfThere(file) ?? '').length;
    s.reply('THE ANSWER', { read: 321, wrote: 45 });
    const { ms } = await chat(new URL(s.address), model, [{ role: 'user', content: 'THE QUESTION' }], {
      job: 'rewrite',
      cap: 100,
      estimate: 400,
    });
    const written = (textIfThere(file) ?? '').slice(before),
      line: unknown = JSON.parse(written);
    assert.ok(isRecord(line));
    const { t, ...rest } = line;
    assert.strictEqual(typeof t, 'string');
    assert.deepStrictEqual(rest, {
      kind: 'local-call',
      provider: 'ollama',
      model: tag,
      load: ms.load,
      first: ms.first,
      ms: ms.total,
      estimate: 400,
      read: 321,
      wrote: 45,
    });
    assert.doesNotMatch(written, /THE (ANSWER|QUESTION)/);
    const rows: unknown = JSON.parse(fs.readFileSync(P.usageFile, 'utf8'));
    assert.ok(Array.isArray(rows));
    const row: unknown = rows.at(-1);
    assert.ok(Array.isArray(row));
    assert.deepStrictEqual(row.slice(1), [321, 45, 0, 'ollama']);
    await s.mode('no-memory');
    await assert.rejects(ask(s), coded('failed'));
    assert.strictEqual((textIfThere(file) ?? '').slice(before), written, 'one that failed is not counted as an answer');
  },
);
await c.check('a redirect is never followed', async () => {
  const s = await standIn(),
    at = new URL(s.address);
  await s.mode('redirect');
  await assert.rejects(within(ask(s), 5_000), (e: unknown) => e instanceof HostError);
  await get(at, '/api/tags', limit()).catch(() => 'refused is fine');
  await post(at, '/api/show', { model: tag }, limit()).catch(() => 'refused is fine');
  assert.ok(s.sent().length >= 3);
  assert.strictEqual(s.redirected(), 0);
});
for (const s of opened) await s.close();
fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('OLLAMA CLIENT OK');

// The stand-in for an Ollama server does what each of its modes says, so a test that uses it can't pass on a mode that
// did nothing.
import assert from 'node:assert';
import { setTimeout as pause } from 'node:timers/promises';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { ollamaStandIn } from './support/ollamaStandIn.ts';

const server = await ollamaStandIn();
const tag = 'qwen:27b';
const models = () => server.models([{ tag, bytes: 17, params: '27.3B', quant: 'Q4_K_M', window: 8_000 }]);

// a call that should have been answered and never is would leave the test waiting for ever
const limit = () => AbortSignal.timeout(10_000);
const get = (path: string, init: RequestInit = {}) => fetch(`${server.address}${path}`, { signal: limit(), ...init });
const post = (path: string, body: object, init: RequestInit = {}) =>
  get(path, { method: 'POST', body: JSON.stringify(body), ...init });
const chat = (init: RequestInit = {}, model = tag) => post('/api/chat', { model, stream: true }, init);
const json = async (res: Response): Promise<unknown> => res.json();
const lines = async (res: Response) =>
  (await res.text())
    .trim()
    .split('\n')
    .map((line): unknown => JSON.parse(line));
const words = (all: unknown[]) =>
  all
    .map(line => {
      assert.ok(typeof line === 'object' && line !== null);
      if (!('message' in line)) return '';
      const { message } = line;
      assert.ok(typeof message === 'object' && message !== null && 'content' in message);
      return String(message.content);
    })
    .join('');
const last = (all: unknown[]) => {
  const line = all.at(-1);
  assert.ok(typeof line === 'object' && line !== null);
  return line;
};
const field = (value: unknown, name: string): unknown => {
  assert.ok(typeof value === 'object' && value !== null, `no ${name} to read`);
  return Object.entries(value).find(([key]) => key === name)?.[1];
};
const names = async (path: string) => {
  const found = field(await json(await get(path)), 'models');
  assert.ok(Array.isArray(found));
  return found.map(model => field(model, 'name'));
};

const received = (count: number) => eventually(() => server.sent().length, count, { label: 'requests received' });
const stillWaiting = async (work: Promise<unknown>) => {
  let settled = false;
  const mark = () => {
    settled = true;
  };
  void work.then(mark, mark);
  // sleeps on purpose: an answer that is not held arrives well within this
  await pause(200);
  assert.ok(!settled, 'it was answered');
};

const c = checks({
  before: async () => {
    await server.mode('ok');
    models();
    server.reply('Hello there, how are you?');
  },
  after: () => server.letGo(),
});

await c.check('it starts with no models', async () => {
  server.models([]);
  assert.deepStrictEqual(await names('/api/tags'), []);
});
await c.check('models() sets what tags and show answer', async () => {
  const tags = field(await json(await get('/api/tags')), 'models');
  assert.ok(Array.isArray(tags));
  assert.strictEqual(field(tags[0], 'name'), tag);
  assert.strictEqual(field(tags[0], 'size'), 17);
  assert.strictEqual(field(field(tags[0], 'details'), 'parameter_size'), '27.3B');
  assert.strictEqual(field(field(tags[0], 'details'), 'quantization_level'), 'Q4_K_M');
  assert.deepStrictEqual(field(tags[0], 'capabilities'), ['completion']);
  const show = await json(await post('/api/show', { model: tag }));
  const info = field(show, 'model_info');
  assert.strictEqual(field(info, `${String(field(info, 'general.architecture'))}.context_length`), 8_000);
  server.models([{ tag, can: ['embedding'] }]);
  assert.deepStrictEqual(field(await json(await post('/api/show', { model: tag })), 'capabilities'), ['embedding']);
});
await c.check('an unknown model is not found, and the version is told', async () => {
  for (const res of [await post('/api/show', { model: 'nope' }), await chat({}, 'nope')]) {
    assert.strictEqual(res.status, 404);
    assert.deepStrictEqual(await json(res), { error: "model 'nope' not found" });
  }
  assert.deepStrictEqual(await json(await get('/api/version')), { version: '0.40.26' });
});
await c.check('ps lists the models a chat has been answered on', async () => {
  server.models([{ tag: 'fresh', bytes: 5 }]);
  assert.deepStrictEqual(await names('/api/ps'), []);
  await (await chat({}, 'fresh')).text();
  assert.deepStrictEqual(await names('/api/ps'), ['fresh']);
});
await c.check('reply() is streamed in several pieces, with its counts', async () => {
  server.reply('One two three four', { read: 7, wrote: 9 });
  const res = await chat();
  assert.strictEqual(res.headers.get('content-type'), 'application/x-ndjson');
  const all = await lines(res);
  assert.ok(all.length > 2, `${all.length} lines`);
  assert.strictEqual(words(all), 'One two three four');
  const end = last(all);
  assert.strictEqual(field(end, 'done'), true);
  assert.strictEqual(field(end, 'done_reason'), 'stop');
  assert.strictEqual(field(end, 'prompt_eval_count'), 7);
  assert.strictEqual(field(end, 'eval_count'), 9);
  for (const name of ['load_duration', 'total_duration', 'prompt_eval_duration', 'eval_duration'])
    assert.strictEqual(typeof field(end, name), 'number', name);
  server.reply('Cut', { cut: true });
  assert.strictEqual(field(last(await lines(await chat())), 'done_reason'), 'length');
});
await c.check('sent() has every request in order with its body', async () => {
  const from = server.sent().length;
  await (await get('/api/version')).text();
  await (await post('/api/show', { model: tag })).text();
  await (await get('/api/show', { method: 'POST', body: 'not json' })).text();
  assert.deepStrictEqual(server.sent().slice(from), [
    { path: '/api/version', method: 'GET', body: undefined },
    { path: '/api/show', method: 'POST', body: { model: tag } },
    { path: '/api/show', method: 'POST', body: undefined },
  ]);
});
await c.check('off refuses connections, and back on it uses the same port', async () => {
  await (await get('/api/version')).text();
  await server.mode('off');
  await assert.rejects(get('/api/version'), (e: Error) => field(e.cause, 'code') === 'ECONNREFUSED');
  await server.mode('ok');
  assert.strictEqual((await get('/api/version')).status, 200);
});
await c.check('hang answers nothing on any path, and stopped() counts the chat given up on', async () => {
  await server.mode('hang');
  const from = server.sent().length;
  const before = server.stopped();
  const gone = new AbortController();
  const all = Promise.any([
    get('/api/version', { signal: gone.signal }),
    get('/api/tags', { signal: gone.signal }),
    chat({ signal: gone.signal }),
  ]);
  const over = assert.rejects(all);
  await received(from + 3);
  await stillWaiting(all);
  gone.abort();
  await over;
  await eventually(server.stopped, before + 1, { label: 'chats hung up on' });
});
await c.check('slow answers after letGo(), and atOnce() counts the chats open together', async () => {
  await server.mode('slow');
  const from = server.sent().length;
  const stopped = server.stopped();
  const both = Promise.all([chat(), chat()]);
  await received(from + 2);
  await stillWaiting(both);
  assert.strictEqual(server.atOnce(), 2);
  server.letGo();
  for (const res of await both) assert.strictEqual(words(await lines(res)), 'Hello there, how are you?');
  assert.strictEqual(server.atOnce(), 2);
  assert.strictEqual(server.stopped(), stopped, 'a chat that ended was not hung up on');
  const tags = get('/api/tags');
  await received(from + 3);
  await stillWaiting(tags);
  server.letGo();
  assert.strictEqual((await tags).status, 200);
});
await c.check('drop breaks the connection halfway through a chat', async () => {
  await server.mode('drop');
  const before = server.stopped();
  const reader = (await chat()).body?.getReader();
  assert.ok(reader);
  let got = '';
  await assert.rejects(async () => {
    for (let next = await reader.read(); !next.done; next = await reader.read())
      got += Buffer.from(next.value).toString();
  });
  assert.ok(got.includes('Hello') && !got.includes('"done":true'), got);
  assert.strictEqual(server.stopped(), before, 'the stand-in broke it, not the caller');
  assert.deepStrictEqual(await names('/api/tags'), [tag]);
});
await c.check('cut-clean ends the stream normally with no done line', async () => {
  await server.mode('cut-clean');
  const all = await lines(await chat());
  assert.ok(all.every(line => field(line, 'done') === false));
  const said = words(all);
  assert.ok(said !== '' && said.length < 'Hello there, how are you?'.length, said);
});
await c.check('lost-model lists a model that chat cannot find', async () => {
  await server.mode('lost-model');
  assert.deepStrictEqual(await names('/api/tags'), [tag]);
  assert.strictEqual((await post('/api/show', { model: tag })).status, 200);
  const res = await chat();
  assert.strictEqual(res.status, 404);
  assert.deepStrictEqual(await json(res), { error: `model '${tag}' not found` });
});
await c.check('too-long refuses the chat with a 400', async () => {
  await server.mode('too-long');
  const res = await chat();
  assert.strictEqual(res.status, 400);
  assert.deepStrictEqual(await json(res), {
    error: 'the prompt is longer than the context length currently available to the model; shorten the prompt',
  });
});
await c.check('no-memory fails the chat with a 500', async () => {
  await server.mode('no-memory');
  const res = await chat();
  assert.strictEqual(res.status, 500);
  assert.deepStrictEqual(await json(res), {
    error: 'model requires more system memory (18.2 GiB) than is available (9.1 GiB)',
  });
});
await c.check('late-error sends a piece and then an error line', async () => {
  await server.mode('late-error');
  const all = await lines(await chat());
  assert.strictEqual(all.length, 2);
  assert.ok(words(all) !== '');
  assert.deepStrictEqual(last(all), {
    error: 'an error was encountered while running the model: CUDA out of memory',
  });
});
await c.check('loading lists nothing and holds the first word until letGo()', async () => {
  await (await chat()).text();
  await server.mode('loading');
  assert.deepStrictEqual(await names('/api/ps'), []);
  const from = server.sent().length;
  const res = chat();
  await received(from + 1);
  await stillWaiting(res);
  server.letGo();
  assert.strictEqual(words(await lines(await res)), 'Hello there, how are you?');
});
await c.check('redirect sends every path to a second server, which redirected() counts', async () => {
  await server.mode('redirect');
  const before = server.redirected();
  const res = await get('/api/tags', { redirect: 'manual' });
  assert.strictEqual(res.status, 307);
  const to = new URL(res.headers.get('location') ?? '');
  assert.strictEqual(to.pathname, '/api/tags');
  assert.strictEqual(to.hostname, '127.0.0.1');
  assert.notStrictEqual(to.origin, server.address);
  assert.strictEqual(server.redirected(), before);
  assert.strictEqual((await chat()).status, 200);
  assert.strictEqual(server.redirected(), before + 1);
});
await c.check('huge never ends tags or show', async () => {
  await server.mode('huge');
  for (const read of [() => get('/api/tags'), () => post('/api/show', { model: tag })]) {
    const reader = (await read()).body?.getReader();
    assert.ok(reader);
    let size = 0;
    let start = '';
    while (size < 2_000_000) {
      const next = await reader.read();
      assert.ok(!next.done, `it ended after ${size} bytes`);
      start ||= Buffer.from(next.value).toString().slice(0, 1);
      size += next.value.length;
    }
    assert.strictEqual(start, '{');
    await reader.cancel();
  }
});
await c.check('close() ends open connections and refuses new ones', async () => {
  const own = await ollamaStandIn();
  await own.mode('hang');
  const hung = assert.rejects(fetch(`${own.address}/api/chat`, { method: 'POST', body: '{}', signal: limit() }), {
    name: 'TypeError',
  });
  await eventually(() => own.sent().length, 1);
  await own.close();
  await hung;
  await assert.rejects(fetch(`${own.address}/api/version`, { signal: limit() }));
});

await server.close();
c.done();
console.log('OLLAMA STAND-IN OK');

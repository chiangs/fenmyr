// What keeps a local model's words on this computer, and what keeps its server from filling the memory: no look-up of
// localhost, no proxy, no other machine, no answer from Ollama's cloud, and no answer that never ends. Each against a
// server of the test's own, with no window.
import assert from 'node:assert';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { type ErrorCode, HostError } from '../src/shared/hostError.ts';
import { LOCAL_FIGURES } from '../src/shared/localFigures.ts';
import type { ModelEntry } from '../src/shared/models.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-ollama-guards-')));
process.env.HOME = work;
process.env.USERPROFILE = work;
process.env.XDG_DATA_HOME = work;

type Answer = (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void;
const opened: http.Server[] = [];
async function serve(answer: Answer) {
  const server = http.createServer((req, res) => {
    res.shouldKeepAlive = false;
    let body = '';
    req.on('data', part => {
      body += String(part);
    });
    req.on('end', () => answer(req, res, body));
  });
  opened.push(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const at = server.address();
  assert.ok(at !== null && typeof at === 'object');
  return { port: at.port, url: `http://127.0.0.1:${at.port}` };
}
const json = (res: http.ServerResponse, value: unknown) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(value));
};

// the server every host call without one of its own is pointed at: its list is what a check puts here
let tags: Record<string, unknown>[] = [];
let shown: Record<string, Record<string, unknown>> = {};
const listed = await serve((req, res, body) => {
  if (req.url === '/api/tags') return json(res, { models: tags });
  const asked: unknown = JSON.parse(body || '{}');
  const name = typeof asked === 'object' && asked !== null && 'model' in asked ? String(asked.model) : '';
  json(res, { capabilities: ['completion'], ...shown[name] });
});
fs.mkdirSync(path.join(work, 'fenmyr'), { recursive: true });
fs.writeFileSync(path.join(work, 'fenmyr', 'local-server.json'), JSON.stringify({ address: listed.url }));

const { chat, get, post, inCloud } = await import('../src/host/ollama.ts');
const { listLocal, serverAddress } = await import('../src/host/localModels.ts');
assert.strictEqual(serverAddress().origin, listed.url, 'a server of the test’s own, never a real one');
// long, so that only the size of an answer ends it here and never the time
LOCAL_FIGURES.jobs.rewrite.seconds = { load: 60, first: 60, done: 60 };

const model: ModelEntry = { id: 'm', name: 'm', efforts: [], context: 8_000 };
const limit = (ms = 30_000) => AbortSignal.timeout(ms);
const ask = (url: string, signal = limit()) =>
  chat(new URL(url), model, [{ role: 'user', content: 'Hi' }], { job: 'rewrite', cap: 100, signal });
const coded = (code: ErrorCode) => (e: unknown) => {
  assert.ok(e instanceof HostError, String(e));
  assert.strictEqual(e.code, code, e.message);
  return true;
};
const plainGet = (url: string) =>
  new Promise<string>((resolve, reject) => {
    http
      .get(url, res => {
        let body = '';
        res.on('data', part => {
          body += String(part);
        });
        res.on('end', () => resolve(body));
      })
      .on('error', reject);
  });

const MB = 1_000_000;
/** An answer of about `bytes`, whole and well formed at its end, so a client that reads all of it succeeds. */
function pour(res: http.ServerResponse, head: string, one: string, bytes: number, tail: string) {
  res.writeHead(200, { 'content-type': 'application/json' });
  const block = one.repeat(Math.ceil(65_536 / one.length));
  function* parts() {
    yield head;
    for (let sent = 0; sent < bytes; sent += block.length) yield block;
    yield tail;
  }
  // ignores on purpose: the client hanging up part way is what is tested
  void pipeline(parts(), res).catch(() => {});
}
const DONE = `${JSON.stringify({ message: { content: '' }, done: true, done_reason: 'stop' })}\n`;
const chatServer = (answer: (res: http.ServerResponse) => void) =>
  serve((req, res) => (req.url === '/api/chat' ? answer(res) : json(res, { models: [] })));

const c = checks();
await c.check('localhost is never looked up', async () => {
  const s = await serve((_req, res) => json(res, { here: true }));
  const url = `http://localhost:${s.port}`;
  const real = dns.lookup;
  Reflect.set(dns, 'lookup', (name: string, ...rest: unknown[]) => {
    const done = rest.at(-1);
    if (name === 'localhost' && typeof done === 'function') done(new Error('localhost was looked up'));
    else Reflect.apply(real, dns, [name, ...rest]);
  });
  try {
    await assert.rejects(plainGet(url), /looked up/, 'the set-up: an ordinary request looks it up');
    assert.deepStrictEqual(await get(new URL(url), '/api/version', limit(5_000)), { here: true });
  } finally {
    Reflect.set(dns, 'lookup', real);
  }
});
await c.check('no proxy is used', async () => {
  let proxied = 0;
  const proxy = await serve((_req, res) => {
    proxied++;
    json(res, { proxied: true });
  });
  const s = await serve((_req, res) => json(res, { here: true }));
  const real = http.globalAgent;
  Reflect.set(http, 'globalAgent', new http.Agent({ proxyEnv: { HTTP_PROXY: proxy.url, http_proxy: proxy.url } }));
  try {
    assert.strictEqual(await plainGet(s.url), '{"proxied":true}', 'the set-up: an ordinary request is proxied');
    proxied = 0;
    assert.deepStrictEqual(await get(new URL(s.url), '/api/version', limit(5_000)), { here: true });
    assert.deepStrictEqual(await post(new URL(s.url), '/api/show', { model: 'm' }, limit(5_000)), { here: true });
    assert.strictEqual(proxied, 0);
  } finally {
    Reflect.set(http, 'globalAgent', real);
  }
});
await c.check('a URL of another machine is bad-args at once, and nothing is sent to it', async () => {
  const away = 'http://192.0.2.1:11434';
  const calls: [string, () => Promise<unknown>][] = [
    ['get', () => get(new URL(away), '/api/tags', limit(3_000))],
    ['post', () => post(new URL(away), '/api/show', { model: 'm' }, limit(3_000))],
    ['chat', () => ask(away, limit(3_000))],
  ];
  for (const [what, call] of calls) {
    const from = Date.now();
    await assert.rejects(call(), coded('bad-args'), what);
    assert.ok(Date.now() - from < 1_000, what);
  }
});
await c.check('a whole answer of 12 MB is read, and one of 24 MB is given up on', async () => {
  for (const [size, reads] of [
    [12, true],
    [24, false],
  ] as const) {
    const s = await serve((_req, res) => pour(res, '{"models":[', '{"name":"more"},', size * MB, '{}]}'));
    const signal = limit();
    const answer = get(new URL(s.url), '/api/tags', signal);
    if (reads) await answer;
    else await assert.rejects(answer);
    assert.ok(!signal.aborted, 'by its size, not by the time');
  }
});
await c.check('a chat of short lines that goes on past 16 MB is given up on', async () => {
  const line = `${JSON.stringify({ message: { content: '' }, done: false })}\n`;
  const s = await chatServer(res => pour(res, '', line, 24 * MB, DONE));
  await assert.rejects(ask(s.url), coded('failed'));
});
await c.check('one line is read at 500 KB and given up on at 2 MB', async () => {
  for (const [size, reads] of [
    [MB / 2, true],
    [2 * MB, false],
  ] as const) {
    const s = await chatServer(res => {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.end(`${JSON.stringify({ message: { content: 'a'.repeat(size) }, done: true, done_reason: 'stop' })}\n`);
    });
    if (reads) assert.strictEqual((await ask(s.url)).text.length, size);
    else await assert.rejects(ask(s.url), coded('failed'));
  }
});
for (const field of ['remote_host', 'remote_model'])
  await c.check(`an answer line that carries ${field} is refused, and its words are not given`, async () => {
    const s = await chatServer(res => {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      const said = { message: { content: 'from the cloud' }, done: true, done_reason: 'stop', [field]: 'elsewhere' };
      res.end(`${JSON.stringify(said)}\n`);
    });
    await assert.rejects(ask(s.url), (e: unknown) => {
      coded('failed')(e);
      assert.ok(!String(e).includes('from the cloud'));
      return true;
    });
  });
await c.check('a cloud name with a space after it is in the cloud', () => {
  assert.strictEqual(inCloud('a:cloud '), true);
});
await c.check('a model is left out when only the list or only its page says it is remote', async () => {
  tags = [{ name: 'here:1b' }, { name: 'listed:1b', remote_host: 'https://ollama.com' }, { name: 'shown:1b' }];
  shown = { 'shown:1b': { remote_model: 'gpt-oss:120b' } };
  assert.deepStrictEqual(
    (await listLocal()).map(m => m.id),
    ['here:1b'],
  );
});

for (const s of opened) {
  s.closeAllConnections();
  s.close();
}
fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('OLLAMA GUARDS OK');

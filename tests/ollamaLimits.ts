// A slow or broken local server never holds a call for ever: the time a chat is allowed, a server that asks to speak
// something else, an answer that isn't JSON, stopping a chat that waits its turn, and a chat that fails leaving the next
// one its turn. Against a server of the test's own, with no window.
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { type ErrorCode, HostError } from '../src/shared/hostError.ts';
import { LOCAL_FIGURES } from '../src/shared/localFigures.ts';
import type { ModelEntry } from '../src/shared/models.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-ollama-limits-')));
process.env.HOME = work;
process.env.USERPROFILE = work;
process.env.XDG_DATA_HOME = work;
const { chat, get, post } = await import('../src/host/ollama.ts');
const { localRewrite } = await import('../src/host/localRewrite.ts');

const opened: http.Server[] = [];
async function serve(answer: (req: http.IncomingMessage, res: http.ServerResponse) => void) {
  const server = http.createServer((req, res) => {
    res.shouldKeepAlive = false;
    req.resume();
    req.on('end', () => answer(req, res));
  });
  opened.push(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const at = server.address();
  assert.ok(at !== null && typeof at === 'object');
  return `http://127.0.0.1:${at.port}`;
}

const head = (res: http.ServerResponse) => res.writeHead(200, { 'content-type': 'application/x-ndjson' });
const line = (content: string, done: boolean) => `${JSON.stringify({ message: { content }, done })}\n`;
const good = (res: http.ServerResponse) => {
  head(res);
  res.end(line('Hello', true));
};
// what the server does with a chat, and how many it has been sent
let onChat = good;
let chats = 0;
const address = await serve((req, res) => {
  if (req.url !== '/api/chat') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"models":[]}');
    return;
  }
  chats++;
  onChat(res);
});

fs.mkdirSync(path.join(work, 'fenmyr'), { recursive: true });
fs.writeFileSync(path.join(work, 'fenmyr', 'local-server.json'), JSON.stringify({ address }));

const model: ModelEntry = { id: 'm', name: 'm', efforts: [], context: 8_000 };
type Options = Parameters<typeof chat>[3];
// every chat has a limit of its own, far past the one tested, so a protection that is gone fails and doesn't hang
const ask = (more: Partial<Options> = {}, at = address) =>
  chat(new URL(at), model, [{ role: 'user', content: 'Hi' }], {
    job: 'ask',
    cap: 100,
    signal: AbortSignal.timeout(5_000),
    ...more,
  });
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
async function short(run: () => Promise<void>) {
  const kept = LOCAL_FIGURES.jobs.ask.seconds;
  LOCAL_FIGURES.jobs.ask.seconds = { load: 0.2, first: 0.1, done: 0.8 };
  try {
    await run();
  } finally {
    LOCAL_FIGURES.jobs.ask.seconds = kept;
  }
}

const c = checks({
  before: () => {
    onChat = good;
  },
});
for (const [what, silent] of [
  ['no headers', () => {}],
  ['headers and no line', (res: http.ServerResponse) => void head(res).flushHeaders()],
] as const)
  await c.check(`no answer within load and first (${what}) is no-server`, () =>
    short(async () => {
      onChat = silent;
      const from = Date.now();
      await assert.rejects(within(ask(), 8_000), coded('no-server'));
      const took = Date.now() - from;
      assert.ok(took < 2_000, `${took} ms`);
    }),
  );
await c.check('a first word and then silence past done is failed', () =>
  short(async () => {
    onChat = res => {
      head(res);
      res.write(line('Hel', false));
    };
    const from = Date.now();
    await assert.rejects(within(ask(), 8_000), coded('failed'));
    const took = Date.now() - from;
    // past load and first together, so it is `done` that ended it
    assert.ok(took > 600 && took < 2_500, `${took} ms`);
  }),
);
await c.check('a call that may take longer than its job usually does is waited for', () =>
  short(async () => {
    onChat = res => {
      head(res);
      res.write(line('Hel', false));
      // sleeps on purpose: the answer has to end after the job's own limit
      setTimeout(() => res.end(line('lo', true)), 1_200);
    };
    const { text } = await within(ask({ finish: 5 }), 8_000);
    assert.strictEqual(text, 'Hello');
  }),
);
// the rewrite itself, on this server, whose answer begins and then takes its time
const rewriteLong = (signal?: AbortSignal) =>
  localRewrite(
    model,
    { text: 'Some words. '.repeat(60), how: 'shorter', title: '', before: '', after: '' },
    { signal },
  );
const SHORTER = 'Far fewer words than that, but enough of them to be an answer.';
await c.check('a rewrite of a long selection is given the longer time', async () => {
  const kept = LOCAL_FIGURES.jobs.rewrite.seconds;
  LOCAL_FIGURES.jobs.rewrite.seconds = { load: 2, first: 2, done: 0.3 };
  onChat = res => {
    head(res);
    res.write(line(SHORTER, false));
    // sleeps on purpose: the answer has to end after the time a short one is given
    setTimeout(() => res.end(line('', true)), 1_000);
  };
  try {
    assert.strictEqual(await within(rewriteLong(), 8_000), SHORTER);
  } finally {
    LOCAL_FIGURES.jobs.rewrite.seconds = kept;
  }
});
await c.check('a rewrite stopped while it answers hangs up, and is not tried again', async () => {
  const stop = new AbortController(),
    from = chats;
  let hungUp = false;
  onChat = res => {
    res.on('close', () => {
      hungUp = !res.writableEnded;
    });
    head(res);
    res.write(line('Far fewer', false), () => stop.abort());
  };
  await assert.rejects(within(rewriteLong(stop.signal), 8_000), coded('failed'));
  await eventually(() => hungUp, true, { label: 'the server was hung up on' });
  assert.strictEqual(chats - from, 1);
});
await c.check('an answer of 200 that isn’t JSON is failed', async () => {
  onChat = res => {
    head(res);
    res.end('not JSON\n');
  };
  await assert.rejects(within(ask(), 8_000), coded('failed'));
});
await c.check('a chat stopped while it waits its turn ends then, and is never sent', async () => {
  onChat = () => {};
  const from = chats;
  const running = new AbortController();
  let over = false;
  // kept as a value, so a chat that ends before it should fails this check and not the whole run
  const first = ask({ job: 'rewrite', signal: running.signal })
    .then(
      () => assert.fail('the held chat was answered'),
      (e: unknown) => e,
    )
    .finally(() => {
      over = true;
    });
  try {
    await eventually(() => chats, from + 1);
    const waiting = new AbortController();
    const second = assert.rejects(ask({ job: 'rewrite', signal: waiting.signal }), coded('failed'));
    waiting.abort();
    await within(second, 500);
    await within(assert.rejects(ask({ job: 'rewrite', signal: AbortSignal.abort() }), coded('failed')), 500);
    assert.strictEqual(over, false, 'the first is still held');
  } finally {
    running.abort();
  }
  coded('failed')(await first);
  onChat = good;
  await within(ask(), 8_000);
  assert.strictEqual(chats, from + 2, 'the first and the one after');
});
await c.check('a chat whose tell throws is refused, and the next one works', async () => {
  const tell: Options['tell'] = one => {
    if (one.state === 'loading') throw new Error('the window has gone');
  };
  await assert.rejects(within(ask({ tell }), 8_000));
  assert.strictEqual((await within(ask(), 8_000)).text, 'Hello');
});
// last, since a chat that is never ended would hold the turn of every chat after it
await c.check('a server that asks to speak something else ends get, post and chat with an error', async () => {
  const other = await serve(req => {
    req.socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: other\r\n\r\n');
  });
  const at = new URL(other);
  for (const [what, call] of [
    ['get', () => get(at, '/api/tags', AbortSignal.timeout(2_000))],
    ['post', () => post(at, '/api/show', { model: 'm' }, AbortSignal.timeout(2_000))],
    ['chat', () => ask({}, other)],
  ] as const)
    await within(assert.rejects(call(), what), 3_000);
  assert.strictEqual((await within(ask(), 8_000)).text, 'Hello');
});

for (const s of opened) {
  s.closeAllConnections();
  s.close();
}
fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('OLLAMA LIMITS OK');

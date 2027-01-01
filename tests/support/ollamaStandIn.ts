import assert from 'node:assert';
import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

export type StandInModel = {
  tag: string;
  bytes?: number;
  /** As Ollama words a parameter count, such as "27.3B". */
  params?: string;
  quant?: string;
  /** The model's own limit on its window, in tokens. */
  window?: number;
  can?: string[];
  /** One that Ollama runs on its own servers, and lists beside the others. */
  cloud?: true;
  /** How much of it is on the graphics card, when that isn't all of it. */
  onCard?: number;
  /** One this computer has too little memory for. */
  heavy?: true;
  /** How long it takes to load, and is still listed after it was let go, in milliseconds. */
  loads?: number;
  leaves?: number;
};

export type Mode =
  | 'ok'
  | 'off'
  | 'hang'
  /** It answers everything but what a model is asked. */
  | 'stuck'
  | 'slow'
  | 'drop'
  | 'cut-clean'
  | 'lost-model'
  | 'no-memory'
  | 'too-long'
  | 'late-error'
  | 'loading'
  | 'redirect'
  | 'huge';

/** `pause`: how long it waits after its first words, in milliseconds. `goes`: the model is gone once it has answered. */
type Reply = {
  text: string;
  cut: boolean;
  read: number;
  wrote: number;
  cached?: number;
  pause?: number;
  goes?: true;
};
type Chat = { res: http.ServerResponse; ours: boolean };

const VERSION = '0.40.26';
const MODIFIED = '2026-11-09T18:33:11.045135256+01:00';
const DIGEST = 'a'.repeat(64);
const FAMILY = 'llama';
const PIECES = 4;

const bytesOf = (m: StandInModel) => m.bytes ?? 1_000_000_000;
const canOf = (m: StandInModel) => m.can ?? ['completion'];

const detailsOf = (m: StandInModel) => ({
  parent_model: '',
  format: 'gguf',
  family: FAMILY,
  families: [FAMILY],
  parameter_size: m.params ?? '',
  quantization_level: m.quant ?? '',
  runner: 'llamacpp',
});

const tagOf = (m: StandInModel) => ({
  name: m.tag,
  model: m.tag,
  modified_at: MODIFIED,
  size: bytesOf(m),
  digest: DIGEST,
  details: { ...detailsOf(m), context_length: m.window, embedding_length: 4096 },
  capabilities: canOf(m),
  ...(m.cloud ? { remote_model: m.tag, remote_host: 'https://ollama.com:443' } : {}),
});

const showOf = (m: StandInModel) => ({
  parameters: 'temperature                    1',
  details: detailsOf(m),
  model_info: {
    'general.architecture': FAMILY,
    ...(m.window === undefined ? {} : { [`${FAMILY}.context_length`]: m.window }),
  },
  capabilities: canOf(m),
  ...(m.cloud ? { remote_model: m.tag, remote_host: 'https://ollama.com:443' } : {}),
  modified_at: MODIFIED,
});

const askedModel = (body: unknown) =>
  typeof body === 'object' && body !== null && 'model' in body && typeof body.model === 'string' ? body.model : '';

const emptyHanded = (body: unknown) =>
  typeof body === 'object' &&
  body !== null &&
  'messages' in body &&
  Array.isArray(body.messages) &&
  !body.messages.length;

const askedWindow = (body: unknown) =>
  typeof body === 'object' &&
  body !== null &&
  'options' in body &&
  typeof body.options === 'object' &&
  body.options !== null &&
  'num_ctx' in body.options &&
  typeof body.options.num_ctx === 'number'
    ? body.options.num_ctx
    : undefined;

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function json(res: http.ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

function endless(res: http.ServerResponse, start: string, more: string) {
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  res.write(start);
  const block = more.repeat(Math.ceil(16_384 / more.length));
  const pump = () => {
    if (res.destroyed) return;
    // a turn of the event loop between blocks, so a caller in this same process gets to read and to hang up
    if (res.write(block)) setImmediate(pump);
    else res.once('drain', pump);
  };
  pump();
}

function listen(server: http.Server, port: number) {
  return new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      const at = server.address();
      assert.ok(at !== null && typeof at === 'object');
      resolve(at.port);
    });
  });
}

function shut(server: http.Server) {
  return new Promise<void>(resolve => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

/** On a port of its own, or on the one that is named. */
export async function ollamaStandIn(named = 0) {
  let mode: Mode = 'ok';
  let list: StandInModel[] = [];
  let answer: Reply = { text: 'Hello there', cut: false, read: 18, wrote: 2 };
  let first: Reply[] = [];
  let held: (() => void)[] = [];
  let most = 0;
  let hungUp = 0;
  let onward = 0;
  const log: { path: string; method: string; body: unknown }[] = [];
  const open = new Set<Chat>();
  // the models a chat has been answered on, with the window each was last asked for
  const loaded = new Map<string, number | undefined>();

  const hold = () => new Promise<void>(resolve => held.push(resolve));

  const running = () =>
    [...loaded].flatMap(([tag, asked]) => {
      const m = list.find(one => one.tag === tag);
      if (!m) return [];
      return [
        {
          name: tag,
          model: tag,
          size: bytesOf(m),
          digest: DIGEST,
          details: detailsOf(m),
          expires_at: '2099-01-01T00:00:00Z',
          size_vram: m.onCard ?? bytesOf(m),
          // one asked for a larger window than it can have gets its own, without a word
          context_length: Math.min(asked ?? m.window ?? 4096, m.window ?? Number.POSITIVE_INFINITY),
        },
      ];
    });

  async function chat(one: Chat, body: unknown, as: Mode) {
    const { res } = one;
    const tag = askedModel(body);
    // one with nothing to say only loads the model, or lets it go
    const model = list.find(m => m.tag === tag);
    if (emptyHanded(body) && (as === 'ok' || as === 'stuck') && model && !model.heavy) {
      const goes = typeof body === 'object' && body !== null && 'keep_alive' in body && body.keep_alive === 0;
      if (!goes) {
        await sleep(model.loads ?? 0);
        // one nobody waits for any more is not loaded after all, as Ollama does it
        if (res.destroyed) return;
        loaded.set(tag, askedWindow(body));
      } else if (model.leaves) setTimeout(() => loaded.delete(tag), model.leaves);
      else loaded.delete(tag);
      open.delete(one);
      return json(res, 200, { model: tag, done: true, done_reason: goes ? 'unload' : 'load' });
    }
    // decided here, so a reply() or mode() made while this chat is held doesn't change it
    const { text, cut, read, wrote, cached = 0, pause = 0, goes: gone } = first.shift() ?? answer;
    if (as === 'stuck') return;
    if (as === 'lost-model' || !model) return json(res, 404, { error: `model '${tag}' not found` });
    if (as === 'no-memory' || model.heavy)
      return json(res, 500, { error: 'model requires more system memory (18.2 GiB) than is available (9.1 GiB)' });
    if (as === 'too-long')
      return json(res, 400, {
        error: 'the prompt is longer than the context length currently available to the model; shorten the prompt',
      });
    if (as === 'loading') await hold();
    if (res.destroyed) return;
    const cold = !loaded.has(tag);
    loaded.set(tag, askedWindow(body));

    const letters = Array.from(text);
    const size = Math.max(1, Math.ceil(letters.length / PIECES));
    const pieces: string[] = [];
    for (let i = 0; i < letters.length; i += size) pieces.push(letters.slice(i, i + size).join(''));

    const line = (value: object) => `${JSON.stringify(value)}\n`;
    const said = (content: string, done: boolean) => ({
      model: tag,
      created_at: new Date().toISOString(),
      message: { role: 'assistant', content },
      done,
    });
    const send = (data: string) =>
      new Promise<void>(resolve => {
        res.write(data, () => setImmediate(resolve));
      });

    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    const short = as === 'drop' || as === 'cut-clean';
    const sending =
      as === 'late-error' ? pieces.slice(0, 1) : pieces.slice(0, short ? Math.ceil(pieces.length / 2) : undefined);
    for (const piece of sending) {
      await send(line(said(piece, false)));
      if (piece === sending[0]) await sleep(pause);
      if (res.destroyed) return;
    }
    if (as === 'drop') {
      one.ours = true;
      res.destroy();
      return;
    }
    if (as === 'late-error')
      res.write(line({ error: 'an error was encountered while running the model: CUDA out of memory' }));
    else if (as !== 'cut-clean')
      res.write(
        line({
          ...said('', true),
          done_reason: cut ? 'length' : 'stop',
          total_duration: 7_999_822_216,
          load_duration: cold ? 7_774_654_316 : 121_000_000,
          prompt_eval_count: read,
          prompt_eval_cached_count: cached,
          prompt_eval_duration: 189_848_000,
          eval_count: wrote,
          eval_duration: 34_107_000,
        }),
      );
    if (gone) loaded.delete(tag);
    // before end(), so a caller that has read the whole reply is never still counted as open
    open.delete(one);
    res.end();
  }

  async function respond(one: Chat, path: string, body: unknown, as: Mode) {
    const { res } = one;
    if (as === 'slow') await hold();
    if (res.destroyed) return;
    if (path === '/api/chat') return chat(one, body, as);
    if (path === '/api/version') return json(res, 200, { version: VERSION });
    if (path === '/api/ps') return json(res, 200, { models: as === 'loading' ? [] : running() });
    if (path === '/api/tags') {
      if (as === 'huge') return endless(res, '{"models":[', `${JSON.stringify(tagOf({ tag: 'more:latest' }))},`);
      return json(res, 200, { models: list.map(tagOf) });
    }
    if (path === '/api/show') {
      if (as === 'huge') return endless(res, '{"parameters":"', 'temperature 1\\n');
      const tag = askedModel(body);
      const m = list.find(found => found.tag === tag);
      return m ? json(res, 200, showOf(m)) : json(res, 404, { error: `model '${tag}' not found` });
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('404 page not found');
  }

  function receive(req: http.IncomingMessage, res: http.ServerResponse, then: (body: unknown) => void) {
    // no connection is kept for the next call, so a call made after mode('off') is refused and not merely reset
    res.shouldKeepAlive = false;
    const parts: Buffer[] = [];
    req.on('data', (part: Buffer) => parts.push(part));
    req.on('end', () => then(parsed(Buffer.concat(parts).toString('utf8'))));
  }

  const server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    const path = new URL(url, 'http://127.0.0.1').pathname;
    const one: Chat = { res, ours: false };
    if (path === '/api/chat') {
      open.add(one);
      most = Math.max(most, open.size);
      res.on('close', () => {
        if (open.delete(one) && !one.ours) hungUp++;
      });
    }
    receive(req, res, body => {
      log.push({ path: url, method: req.method ?? '', body });
      if (mode === 'hang') return;
      if (mode === 'redirect') {
        open.delete(one);
        res.writeHead(307, { location: `${elsewhere}${url}` });
        res.end();
        return;
      }
      void respond(one, path, body, mode);
    });
  });

  // answers as a working server would, so a caller that wrongly follows the redirect appears to succeed
  const other = http.createServer((req, res) => {
    onward++;
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    receive(req, res, body => void respond({ res, ours: false }, path, body, 'ok'));
  });

  const port = await listen(server, named);
  const elsewhere = `http://127.0.0.1:${await listen(other, 0)}`;

  const stop = () => {
    for (const one of open) one.ours = true;
    return shut(server);
  };

  return {
    address: `http://127.0.0.1:${port}`,
    models(next: StandInModel[]) {
      list = next;
    },
    reply(text: string, { cut = false, read = 18, wrote = 2, ...more }: Partial<Omit<Reply, 'text'>> = {}) {
      answer = { text, cut, read, wrote, ...more };
    },
    /** What the next chats are answered with, one each, before the answer above. */
    replies(...next: (Partial<Reply> & { text: string })[]) {
      first = next.map(r => ({ cut: false, read: 18, wrote: 2, ...r }));
    },
    async mode(next: Mode) {
      mode = next;
      if (next === 'off') await stop();
      else if (!server.listening) await listen(server, port);
    },
    letGo() {
      const now = held;
      held = [];
      for (const go of now) go();
    },
    /** As if somebody else had a model loaded, or had let it go. */
    hold(tag: string) {
      loaded.set(tag, undefined);
    },
    free(tag: string) {
      loaded.delete(tag);
    },
    sent: () => [...log],
    atOnce: () => most,
    stopped: () => hungUp,
    redirected: () => onward,
    async close() {
      held = [];
      await Promise.all([stop(), shut(other)]);
    },
  };
}

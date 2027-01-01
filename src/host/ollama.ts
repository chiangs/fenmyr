import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { HostError } from '../shared/hostError.ts';
import { LOCAL_FIGURES } from '../shared/localFigures.ts';
import type { LocalJob } from '../shared/localJobs.ts';
import type { ModelEntry } from '../shared/models.ts';
import type { HostEvents } from '../shared/ops.ts';
import { noteLocal } from './usage.ts';
import { isRecord, text } from './util.ts';

// The only file that talks to an Ollama server. What a local model is sent must not leave this computer, so the address
// is held to it, no redirect is followed, no proxy is used, and a model that Ollama runs in its own cloud is not a local
// one. Node's own http does all three: `fetch` follows redirects and can take a proxy from the environment.

/** Every path that is asked for. Nothing here downloads, changes or removes a model. */
type ApiPath = '/api/version' | '/api/tags' | '/api/show' | '/api/ps' | '/api/chat';

const NOT_HERE = 'Only an address on this computer, such as http://localhost:11434.';

/** The address of a server on this computer, or `bad-args`. Only this computer's own names and numbers: a name that merely
 *  begins with one, and one written before an @, belong to someone else's. */
export function checkAddress(s: string): URL {
  const url = URL.canParse(s.trim()) ? new URL(s.trim()) : undefined;
  const here =
    url &&
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    /^(?:localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(url.hostname) &&
    url.pathname === '/' &&
    !/[?#@]/.test(s);
  if (!here) throw new HostError('bad-args', NOT_HERE);
  return new URL(url.origin);
}

// a computer can be set up to send the name localhost somewhere else, so it is never looked up
const LOOPBACK = [
  { address: '127.0.0.1', family: 4 },
  { address: '::1', family: 6 },
];
const loopback: LookupFunction = (_host, options, done) => {
  if (options.all) done(null, LOOPBACK);
  else done(null, '127.0.0.1', 4);
};

// far more than any list or answer, and little enough to hold
const MOST_BYTES = 16_000_000;

type Request = { at: URL; path: ApiPath; body?: unknown; signal: AbortSignal };
/** Sends one request, and answers when its headers have come. */
function open({ at, path, body, signal }: Request): Promise<http.IncomingMessage> {
  const { protocol, hostname, port } = checkAddress(at.href),
    secure = protocol === 'https:',
    sent = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const r = (secure ? https : http).request(
      {
        protocol,
        hostname: hostname.replace(/^\[|\]$/g, ''),
        port,
        path,
        method: sent === undefined ? 'GET' : 'POST',
        headers:
          sent === undefined ? {} : { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(sent) },
        // one connection for each request, and never the shared agent, which can be given a proxy
        agent: secure ? new https.Agent() : new http.Agent(),
        lookup: loopback,
        signal,
      },
      resolve,
    );
    r.on('error', reject);
    // a server that asks to speak something else ends the request with neither an answer nor an error
    r.on('close', () => reject(new Error('The server closed the connection.')));
    r.end(sent);
  });
}

/** What the server says when it refuses, with its status. */
export class Refused extends Error {
  status: number;
  constructor(status: number, words: string) {
    super(words);
    this.status = status;
  }
}

async function* chunksOf(res: http.IncomingMessage): AsyncGenerator<Buffer> {
  let size = 0;
  for await (const chunk of res) {
    if (!Buffer.isBuffer(chunk)) continue;
    size += chunk.length;
    // leaving the loop closes the connection
    if (size > MOST_BYTES) throw new Error('The answer never ended.');
    yield chunk;
  }
}

async function wholeOf(res: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of chunksOf(res)) chunks.push(chunk);
  const read = Buffer.concat(chunks).toString('utf8');
  try {
    const json: unknown = JSON.parse(read);
    return json;
  } catch {
    return undefined;
  }
}

async function answerOf(res: http.IncomingMessage): Promise<unknown> {
  const answer = await wholeOf(res);
  if (res.statusCode === 200) return answer;
  throw new Refused(res.statusCode ?? 0, isRecord(answer) ? text(answer.error) : '');
}

/** One question and its whole answer, within `signal`. Throws when the server refuses it, and when it doesn't answer. */
export const get = async (at: URL, path: ApiPath, signal: AbortSignal) => answerOf(await open({ at, path, signal }));
export const post = async (at: URL, path: ApiPath, body: unknown, signal: AbortSignal) =>
  answerOf(await open({ at, path, body, signal }));

/** Whether Ollama runs this model on its own servers. It lists such a model beside the ones on this computer, and runs one
 *  by a name that ends in cloud even when it lists none. */
export const inCloud = (tag: string, said: Readonly<Record<string, unknown>> = {}) =>
  /[:-]cloud\s*$/i.test(tag) || !!said.remote_host || !!said.remote_model;

export type Message = { role: 'system' | 'user' | 'assistant'; content: string };
export type ChatOptions = {
  job: LocalJob;
  /** A JSON schema the answer is held to. */
  format?: unknown;
  /** The most it may answer with, in tokens. */
  cap: number;
  /** The longest it may take once it has begun, in seconds, when that isn't what its job is usually held to. */
  finish?: number;
  /** The tokens what it is sent was taken to be, for the log to set beside what the server read. */
  estimate?: number;
  /** Whether it may think first, and how freely it answers, when those aren't what its job is run with. Only the trial of
   *  local models (tools/local-trial.ts) sets them. */
  think?: boolean;
  temperature?: number;
  signal?: AbortSignal;
  /** Told when the model has to be loaded first, and when it has been. */
  tell?: (state: HostEvents['localModel']) => void;
};
/** `cut`: it stopped at the cap. `read` and `wrote` are the server's own count of tokens, and `cached` the ones of `read` that it
 *  still had from the call before. `spent`: the milliseconds the server itself counts for reading and for writing. */
type Answer = {
  text: string;
  cut: boolean;
  read: number;
  cached: number;
  wrote: number;
  ms: { load: number; first: number; total: number };
  spent: { reading: number; writing: number };
};

const NO_SERVER = "The local model's server isn't answering.";
const NO_MODEL = "The local model you chose isn't there any more.";
const STOPPED = 'The call was stopped.';
const failed = (why: string, server = '') =>
  new HostError('failed', server ? `${why} It said: ${server.slice(0, 200)}` : why);

// One call at a time: a second model, or a second answer beside the first, may not fit in the graphics memory.
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const mine = last.then(run, run);
  last = mine;
  return mine;
}

const PS_SECONDS = 1.5;
async function isLoaded(at: URL, { id, context }: ModelEntry, signal?: AbortSignal): Promise<boolean> {
  const late = AbortSignal.timeout(PS_SECONDS * 1000);
  try {
    const answer = await get(at, '/api/ps', signal ? AbortSignal.any([signal, late]) : late),
      models = isRecord(answer) && Array.isArray(answer.models) ? answer.models : [];
    // one that is loaded with another window is loaded again
    return models.some(m => isRecord(m) && m.name === id && (m.context_length ?? context) === context);
  } catch {
    // the call itself says what is wrong
    return true;
  }
}

const number = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);

// Sent when a call has no system message of its own. Without one, some models get their maker's, which Ollama adds: who made
// them and how to behave, in hundreds of tokens that no count of the prompt here knows of.
const NO_SYSTEM: Message = { role: 'system', content: '' };

const MOST_LINE = 1_000_000;
async function* linesOf(res: http.IncomingMessage): AsyncGenerator<Record<string, unknown>> {
  const decoder = new TextDecoder();
  let rest = '';
  for await (const chunk of chunksOf(res)) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
    rest = lines.pop() ?? '';
    // no line of an answer is near so long, and looking for its end again with each piece takes ever longer
    if (rest.length > MOST_LINE) throw new Error('The answer never ended.');
    for (const line of lines) if (line.trim()) yield lineOf(line);
  }
  if (rest.trim()) yield lineOf(rest);
}
function lineOf(line: string): Record<string, unknown> {
  const json: unknown = JSON.parse(line);
  if (!isRecord(json)) throw new Error('The answer was not one of its own.');
  return json;
}

/** Asks a local model, and answers with all it said. Throws `no-server` when there is no answer in the time the job allows,
 *  `no-model` when the server has no such model, `not-sent` when what it is asked is longer than its window, and `failed` for
 *  the rest. */
export function chat(at: URL, model: ModelEntry, messages: readonly Message[], opts: ChatOptions): Promise<Answer> {
  const { signal } = opts,
    answer = inTurn(() => chatNow(at, model, messages, opts));
  if (!signal) return answer;
  // one that is stopped while it waits its turn ends then, not after the call before it
  const stopped = new Promise<never>((_, reject) => {
    const stop = () => reject(failed(STOPPED));
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
  return Promise.race([answer, stopped]);
}

async function chatNow(at: URL, model: ModelEntry, messages: readonly Message[], opts: ChatOptions): Promise<Answer> {
  const { job, format, cap, estimate, signal, tell, think = false } = opts,
    { seconds, temperature: usual } = LOCAL_FIGURES.jobs[job],
    temperature = opts.temperature ?? usual,
    finish = opts.finish ?? seconds.done;
  if (signal?.aborted) throw failed(STOPPED);
  if (inCloud(model.id)) throw new HostError('no-model', NO_MODEL);
  const late = new AbortController(),
    from = performance.now(),
    since = () => Math.round(performance.now() - from);
  let timer = setTimeout(() => late.abort(), (seconds.load + seconds.first) * 1000),
    first: number | undefined,
    answered = false,
    loading = false,
    said = '';
  // its first word, or its first thought from one that thinks whatever it is told
  const begun = () => {
    first = since();
    clearTimeout(timer);
    timer = setTimeout(() => late.abort(), finish * 1000);
    if (loading) tell?.({ state: 'ready', model: model.id });
  };
  try {
    loading = !(await isLoaded(at, model, signal));
    if (loading) tell?.({ state: 'loading', model: model.id });
    const res = await open({
      at,
      path: '/api/chat',
      body: {
        model: model.id,
        messages: messages.some(m => m.role === 'system') ? messages : [NO_SYSTEM, ...messages],
        stream: true,
        think,
        // one that is too long is refused, and not cut without a word
        truncate: false,
        ...(format === undefined ? {} : { format }),
        options: { ...(model.context ? { num_ctx: model.context } : {}), num_predict: cap, temperature },
      },
      signal: signal ? AbortSignal.any([signal, late.signal]) : late.signal,
    });
    answered = true;
    if (res.statusCode !== 200) await answerOf(res);
    for await (const line of linesOf(res)) {
      if (line.error) throw new Refused(500, text(line.error));
      if (inCloud(model.id, line))
        throw failed('Ollama ran this model on its own servers, so its answer was not used.');
      if (first === undefined) begun();
      if (isRecord(line.message)) said += text(line.message.content);
      if (line.done !== true) continue;
      const counts = {
        read: number(line.prompt_eval_count),
        wrote: number(line.eval_count),
        ms: { load: Math.round(number(line.load_duration) / 1e6), first: first ?? since(), total: since() },
      };
      noteLocal({ provider: 'ollama', model: model.id, estimate, ...counts });
      const ms = (nanoseconds: unknown) => Math.round(number(nanoseconds) / 1e6);
      return {
        text: said,
        cut: line.done_reason === 'length',
        cached: number(line.prompt_eval_cached_count),
        spent: { reading: ms(line.prompt_eval_duration), writing: ms(line.eval_duration) },
        ...counts,
      };
    }
    throw failed('The local model stopped before it had finished.');
  } catch (e) {
    if (signal?.aborted) throw failed(STOPPED);
    if (e instanceof HostError) throw e;
    if (e instanceof Refused) {
      if (e.status === 404) throw new HostError('no-model', NO_MODEL);
      // the server has no code for this one, only its words
      if (e.status === 400 && /context (?:length|size|window)/i.test(e.message))
        throw new HostError('not-sent', `That's too long for ${model.name}.`);
      throw failed("The local model's server couldn't run it.", e.message);
    }
    if (!answered || (late.signal.aborted && first === undefined)) throw new HostError('no-server', NO_SERVER);
    throw failed(
      late.signal.aborted ? 'The local model took too long.' : 'The local model stopped before it had finished.',
    );
  } finally {
    clearTimeout(timer);
    if (loading && first === undefined) tell?.({ state: 'ready', model: model.id });
  }
}

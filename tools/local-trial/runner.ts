// Makes the trial's calls, one at a time, through the app's own client, so its times are the app's. A model is loaded by a
// call of its own, before the ones that are timed, and let go before the next.
import { setTimeout as pause } from 'node:timers/promises';
import { HostError } from '../../src/shared/hostError.ts';
import { isRecord } from '../../src/shared/model.ts';
import { type Host, wordsOf } from './host.ts';
import type { OnCard } from './machine.ts';
import type { Call } from './matrix.ts';
import { isKept, type Raw, RELOADED, type Run } from './raw.ts';
import { askedOf, sentFor } from './sent.ts';

/** The longest to wait, in seconds. Far longer than the app waits for an answer, since a slow one is a figure too, and one that
 *  runs over this has failed. */
const WAITS = { plain: 120, thinking: 300, load: 600, unload: 30, other: 10 };
const LOADED_FOR = '30m';

type Loaded = NonNullable<Run['loaded']>;
type Going = { tag: string; window: number; bytes: number; onCard: number };
const number = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const within = (seconds: number, signal: AbortSignal | undefined) => {
  const late = AbortSignal.timeout(seconds * 1000);
  return signal ? AbortSignal.any([signal, late]) : late;
};

/** The models the server has. A server that is slow to list them, or that is off, is not one without any. */
export async function installed(host: Pick<Host, 'listLocal' | 'serverAddress'>) {
  for (let tries = 0; tries < 3; tries++) {
    const models = await host.listLocal();
    if (models.length) return models;
    await pause(500);
  }
  throw new Error(`Ollama lists no models at ${host.serverAddress().origin}. Is it running?`);
}

export type Running = {
  host: Host;
  raw: Raw;
  signal?: AbortSignal;
  say: (line: string) => void;
  /** Called once nothing stands in the way of the run, before anything is loaded. */
  begin: () => Promise<void>;
  /** What every model that is loaded takes of the graphics card, on any server. Undefined where that can't be known. */
  onTheCard: () => OnCard | undefined;
  /** Whether the model loaded last didn't fit on it, for a server that says so. */
  spilled?: () => boolean;
  waits?: typeof WAITS;
};

export async function runCalls(
  calls: readonly Call[],
  { host, raw, signal, say, begin, onTheCard, spilled, waits = WAITS }: Running,
) {
  const at = host.serverAddress(),
    words = wordsOf(host),
    todo = calls.filter(call => !raw.has(call));

  const going = async (until = within(waits.other, signal)): Promise<Going[]> => {
    const answer = await host.get(at, '/api/ps', until),
      models = isRecord(answer) && Array.isArray(answer.models) ? answer.models.filter(isRecord) : [];
    return models.map(m => ({
      tag: String(m.name),
      window: number(m.context_length),
      bytes: number(m.size),
      onCard: number(m.size_vram),
    }));
  };
  // another model takes the memory and the time of the one that is measured
  const nothingElse = async (ours?: string) => {
    const all = await going(),
      others = all.filter(m => m.tag !== ours).map(m => m.tag);
    if (others.length)
      throw new Error(
        `Ollama has ${others.join(', ')} loaded, which would spoil the figures. Stop it and run this again.`,
      );
    return all.find(m => m.tag === ours);
  };
  // a server that has gone would make every call after this one look like the model's fault
  const alive = () =>
    host.get(at, '/api/version', within(waits.other, signal)).catch(() => {
      throw new Error("Ollama doesn't answer any more. Once it can, run this again to go on from here.");
    });

  async function load(tag: string, window: number): Promise<Loaded> {
    const from = performance.now(),
      body = { model: tag, messages: [], stream: false, options: { num_ctx: window }, keep_alive: LOADED_FOR };
    await host.post(at, '/api/chat', body, within(waits.load, signal));
    const ms = Math.round(performance.now() - from),
      m = (await going()).find(m => m.tag === tag);
    if (!m) throw new Error(`${tag} was asked for and isn't loaded.`);
    // a model that can't have so large a window gets a smaller one without a word
    if (m.window !== window) throw new Error(`${tag} was loaded with a window of ${m.window}, not ${window}.`);
    if (spilled?.()) throw new Error(`${tag} doesn't fit on the graphics card beside what else is on it.`);
    const card = onTheCard()?.bytes;
    if (card === 0) say(`${tag} isn't on the graphics card at all, so its memory is what Ollama says it is.`);
    return { ms, bytes: m.bytes, onCard: m.onCard, ...(card ? { card } : {}) };
  }
  // the card gives the memory back a moment after the server says the model is gone
  async function cardIsFree() {
    for (let tries = 0; onTheCard()?.models; tries++) {
      if (tries === 20)
        throw new Error(
          'Another Ollama has a model on the graphics card, which would spoil the figures. Stop it first.',
        );
      await pause(250, undefined, { signal });
    }
  }
  // A question of no matter, which takes the place of the prompt before it. Each task is asked several times, and a prompt the
  // server still has is read in no time.
  const forget = (tag: string, window: number) =>
    host
      .post(
        at,
        '/api/chat',
        {
          model: tag,
          messages: [{ role: 'user', content: 'Hi' }],
          stream: false,
          options: { num_ctx: window, num_predict: 1 },
          keep_alive: LOADED_FOR,
        },
        within(waits.plain, signal),
      )
      // ignores on purpose: what is wrong with the model or the server is wrong with the call after it too, which says so
      .catch(() => {});
  async function letGo(tag: string) {
    // also after a stop, so none of this listens to the run's own signal
    const late = AbortSignal.timeout(waits.unload * 1000),
      there = async () => (await going(late)).some(m => m.tag === tag);
    // one that isn't loaded might be, to be told to go
    if (!(await there())) return;
    await host.post(at, '/api/chat', { model: tag, messages: [], stream: false, keep_alive: 0 }, late);
    while (await there()) await pause(100, undefined, { signal: late });
  }

  async function answerTo(call: Call): Promise<Pick<Run, 'chars' | 'asked' | 'outcome'>> {
    const sent = sentFor(call, words);
    if (!sent) return { chars: 0, asked: askedOf(), outcome: { kind: 'refused', by: 'app' } };
    const { prompt, format, cap, estimate } = sent,
      about = { chars: prompt.length, asked: askedOf(prompt) },
      { tag, window, job, think, temperature } = call;
    try {
      const said = await host.chat(
        at,
        { id: tag, name: tag, efforts: [], context: window },
        [{ role: 'user', content: prompt }],
        {
          // a line has no job of its own in the app yet, and is as short as a rewrite
          job: job === 'line' ? 'rewrite' : job,
          cap,
          estimate,
          format,
          think,
          temperature,
          signal,
          finish: waits[think ? 'thinking' : 'plain'],
        },
      );
      return { ...about, outcome: { kind: 'answered', ...said } };
    } catch (e) {
      // what the one who stopped it says, and not the client
      signal?.throwIfAborted();
      if (!(e instanceof HostError)) throw e;
      if (e.code === 'not-sent') return { ...about, outcome: { kind: 'refused', by: 'server' } };
      await alive();
      return { ...about, outcome: { kind: 'failed', code: e.code, why: e.message } };
    }
  }

  const there = new Set(todo.length ? (await installed(host)).map(m => m.id) : []),
    missing = [...new Set(todo.map(c => c.tag))].filter(tag => !there.has(tag));
  if (missing.length) throw new Error(`Ollama doesn't have ${missing.join(', ')}.`);
  await nothingElse();
  say(`${todo.length} calls to make, and ${calls.length - todo.length} already made.`);
  if (todo.length) await begin();

  // the ones that can't be run, and why. The rest of the night is theirs who can.
  const unfit = new Map<string, string>(),
    nameOf = ({ tag, window }: Call) => `${tag} at ${window}`,
    again = new Set<Call>();
  const leaveOut = (call: Call, why: string) => {
    unfit.set(nameOf(call), why);
    say(`${nameOf(call)} can't be run, and its calls are left out: ${why}`);
  };
  let now: { tag: string; window: number; loaded: Loaded } | undefined,
    warned = false;
  const ready = async (call: Call) => {
    if (now?.tag === call.tag && now.window === call.window) return now;
    if (now) await letGo(now.tag);
    now = undefined;
    await cardIsFree();
    try {
      now = { tag: call.tag, window: call.window, loaded: await load(call.tag, call.window) };
      say(`${nameOf(call)}, loaded in ${Math.round(now.loaded.ms / 1000)} s`);
    } catch (e) {
      signal?.throwIfAborted();
      await alive();
      await letGo(call.tag);
      leaveOut(call, e instanceof Error ? e.message : String(e));
    }
    return now;
  };
  try {
    for (const queue = [...todo]; queue.length; ) {
      signal?.throwIfAborted();
      const [call] = queue,
        on = call && !unfit.has(nameOf(call)) ? await ready(call) : undefined;
      if (!call || !on) {
        queue.shift();
        continue;
      }
      await forget(call.tag, call.window);
      signal?.throwIfAborted();
      const said = await answerTo(call),
        { outcome } = said;
      if (!warned && outcome.kind === 'answered' && isKept(outcome)) {
        warned = true;
        say(
          'This server keeps the prompts it has read, so this has no time of its own. One that --serve starts keeps none.',
        );
      }
      // one that was asked for by somebody else meanwhile may have slowed this call
      const still = await nothingElse(call.tag);
      if (still?.window !== call.window) now = undefined;
      // and so may one on another server, which only the card knows of
      const card = onTheCard();
      if (card && card.models > 1)
        throw new Error(
          'Another Ollama has loaded a model on the graphics card, which would spoil the figures. Stop it and run this again.',
        );
      // it may take more of it once it has been asked something long
      if (card && on.loaded.card) on.loaded = { ...on.loaded, card: Math.max(on.loaded.card, card.bytes) };
      if (outcome.kind === 'answered' && outcome.ms.load > RELOADED && !again.has(call)) {
        again.add(call);
        say(`${call.tag} was loaded again in the middle of ${call.task}, which is asked again.`);
        await letGo(call.tag);
        now = undefined;
        continue;
      }
      queue.shift();
      // one that was deleted meanwhile says nothing of how well it does
      if (outcome.kind === 'failed' && outcome.code === 'no-model') {
        leaveOut(call, outcome.why);
        await letGo(call.tag);
        now = undefined;
        continue;
      }
      raw.add({ ...call, at: new Date().toISOString(), loaded: on.loaded, ...said });
      const how = outcome.kind === 'answered' ? `${(outcome.ms.total / 1000).toFixed(1)} s` : outcome.kind;
      say(`${todo.length - queue.length} of ${todo.length}: ${call.task}, ${how}`);
    }
  } finally {
    // ignores on purpose: the server may be what ended the run, and it lets a model go by itself after a while
    if (now) await letGo(now.tag).catch(() => {});
  }
  if (unfit.size) throw new Error(`Everything else is done. Not run: ${[...unfit.keys()].join(', ')}.`);
}

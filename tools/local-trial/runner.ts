// Makes the trial's calls, one at a time, through the app's own client, so its times are the app's. A model is loaded by a
// call of its own, before the ones that are timed, and let go before the next.
import { setTimeout as pause } from 'node:timers/promises';
import { HostError } from '../../src/shared/hostError.ts';
import { isRecord } from '../../src/shared/model.ts';
import { fullPrompt, type Host } from './host.ts';
import type { Call } from './matrix.ts';
import type { Raw, Run } from './raw.ts';
import { sentFor } from './sent.ts';

// Far longer than the app waits, since a slow answer is a figure too. One that runs over this has failed.
const FINISH = { plain: 120, thinking: 300 };
const LOAD_SECONDS = 600;
const UNLOAD_SECONDS = 30;
const ASK_SECONDS = 10;
const LOADED_FOR = '30m';

type Loaded = NonNullable<Run['loaded']>;
type Going = { tag: string; window: number; bytes: number; onCard: number };
const number = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const within = (seconds: number, signal: AbortSignal | undefined) => {
  const late = AbortSignal.timeout(seconds * 1000);
  return signal ? AbortSignal.any([signal, late]) : late;
};

export async function runCalls(
  calls: readonly Call[],
  { host, raw, signal, say }: { host: Host; raw: Raw; signal?: AbortSignal; say: (line: string) => void },
) {
  const at = host.serverAddress(),
    full = fullPrompt(host),
    todo = calls.filter(call => !raw.has(call));

  const going = async (): Promise<Going[]> => {
    const answer = await host.get(at, '/api/ps', within(ASK_SECONDS, signal)),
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
    const others = (await going()).filter(m => m.tag !== ours).map(m => m.tag);
    if (others.length)
      throw new Error(
        `Ollama has ${others.join(', ')} loaded, which would spoil the figures. Stop it with "ollama stop" and run this again.`,
      );
  };

  async function load(tag: string, window: number): Promise<Loaded> {
    await nothingElse();
    const from = performance.now(),
      body = { model: tag, messages: [], stream: false, options: { num_ctx: window }, keep_alive: LOADED_FOR };
    await host.post(at, '/api/chat', body, within(LOAD_SECONDS, signal));
    const ms = Math.round(performance.now() - from),
      m = (await going()).find(m => m.tag === tag);
    if (!m) throw new Error(`${tag} was asked for and isn't loaded.`);
    // a model that can't have so large a window gets a smaller one without a word
    if (m.window !== window) throw new Error(`${tag} was loaded with a window of ${m.window}, not ${window}.`);
    return { ms, bytes: m.bytes, onCard: m.onCard };
  }
  async function letGo(tag: string) {
    const late = AbortSignal.timeout(UNLOAD_SECONDS * 1000);
    await host.post(at, '/api/chat', { model: tag, messages: [], stream: false, keep_alive: 0 }, late);
    while ((await host.get(at, '/api/ps', late).then(a => JSON.stringify(a))).includes(JSON.stringify(tag)))
      await pause(100, undefined, { signal: late });
  }

  async function answerTo(call: Call): Promise<Pick<Run, 'estimate' | 'outcome'>> {
    const sent = sentFor(call, full);
    if (!sent) return { estimate: 0, outcome: { kind: 'refused', by: 'app' } };
    const { prompt, format, cap, estimate } = sent,
      { tag, window, job, think, temperature } = call;
    try {
      const { ms, ...said } = await host.chat(
        at,
        { id: tag, name: tag, efforts: [], context: window },
        [{ role: 'user', content: prompt }],
        {
          job,
          cap,
          estimate,
          format,
          think,
          temperature,
          signal,
          finish: FINISH[think ? 'thinking' : 'plain'],
        },
      );
      return { estimate, outcome: { kind: 'answered', ...said, ms: { first: ms.first, total: ms.total } } };
    } catch (e) {
      if (signal?.aborted || !(e instanceof HostError)) throw e;
      if (e.code === 'not-sent') return { estimate, outcome: { kind: 'refused', by: 'server' } };
      // a server that has gone would make every call after this one look like the model's fault
      await host.get(at, '/api/version', within(ASK_SECONDS, signal)).catch(() => {
        throw new Error("Ollama doesn't answer any more. Start it and run this again, to go on from here.");
      });
      return { estimate, outcome: { kind: 'failed', code: e.code, why: e.message } };
    }
  }

  const there = new Set((await host.listLocal()).map(m => m.id)),
    missing = [...new Set(todo.map(c => c.tag))].filter(tag => !there.has(tag));
  if (missing.length) throw new Error(`Ollama doesn't have ${missing.join(', ')}.`);
  await nothingElse();
  say(`${todo.length} calls to make, and ${calls.length - todo.length} already made.`);

  let now: { tag: string; window: number; loaded: Loaded } | undefined;
  try {
    for (const [i, call] of todo.entries()) {
      signal?.throwIfAborted();
      if (now?.tag !== call.tag || now.window !== call.window) {
        if (now) await letGo(now.tag);
        now = undefined;
        now = { tag: call.tag, window: call.window, loaded: await load(call.tag, call.window) };
        say(`${call.tag} at ${call.window}, loaded in ${Math.round(now.loaded.ms / 1000)} s`);
      }
      const { estimate, outcome } = await answerTo(call);
      // one that was asked for by somebody else meanwhile may have slowed this call
      await nothingElse(call.tag);
      raw.add({ ...call, at: new Date().toISOString(), estimate, loaded: now.loaded, outcome });
      const how = outcome.kind === 'answered' ? `${(outcome.ms.total / 1000).toFixed(1)} s` : outcome.kind;
      say(`${i + 1} of ${todo.length}: ${call.task}, ${how}`);
    }
  } finally {
    // ignores on purpose: the server may be what ended the run, and it lets a model go by itself after a while
    if (now) await letGo(now.tag).catch(() => {});
  }
}

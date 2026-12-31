import fs from 'node:fs';
import { HostError } from '../shared/hostError.ts';
import { LOCAL_FIGURES } from '../shared/localFigures.ts';
import { isLocalJob, localVerdict, type MyraJob, windowFor } from '../shared/localJobs.ts';
import { type ModelEntry, namesOther, readModelChoice } from '../shared/models.ts';
import type { LocalServer } from '../shared/ops.ts';
import { checkAddress, get, inCloud, post, Refused } from './ollama.ts';
import P from './paths.ts';
import { isRecord, readJSON, text, writeAtomic } from './util.ts';

// Where the Ollama server is and which of its models Myra can use.

const USUAL = 'http://127.0.0.1:11434';

/** The server's address: the one the person set, while it is still one on this computer, or else the usual one. */
export function serverAddress(): URL {
  const kept = readJSON(P.localServerFile);
  try {
    return checkAddress(isRecord(kept) ? text(kept.address) : '');
  } catch {
    return new URL(USUAL);
  }
}

/** Keeps the server's address, or goes back to the usual one when it is empty. `bad-args` for one that isn't on this computer. */
export function setServer(address: string): Promise<LocalServer> {
  if (address.trim()) writeAtomic(P.localServerFile, JSON.stringify({ address: checkAddress(address).origin }));
  else fs.rmSync(P.localServerFile, { force: true });
  return serverState();
}

const isTag = (x: unknown): x is string => typeof x === 'string' && x !== '' && x.length <= 200;

// how many billions of parameters: the server's count, or its own short words for it, "27.3B" or "137M"
function paramsOf(count: unknown, words: unknown): number | undefined {
  if (typeof count === 'number' && count > 0) return Math.round(count / 1e8) / 10;
  const [, n, unit] = /^([\d.]+)\s*([BMK])$/i.exec(text(words)) ?? [];
  if (n === undefined || unit === undefined) return undefined;
  const billions = Number(n) / (/b/i.test(unit) ? 1 : /m/i.test(unit) ? 1e3 : 1e6);
  return Number.isFinite(billions) ? billions : undefined;
}

// A model from what the list and the server's page on it say, or nothing for one Myra can't use: one that writes no text,
// such as an embedding model, and one that runs in Ollama's cloud.
function entryOf(listed: Readonly<Record<string, unknown>>, shown: unknown): ModelEntry | undefined {
  const tag = listed.name;
  if (!isTag(tag) || !isRecord(shown) || inCloud(tag, listed) || inCloud(tag, shown)) return undefined;
  const can = Array.isArray(shown.capabilities) ? shown.capabilities : ['completion'];
  if (!can.includes('completion')) return undefined;
  const info = isRecord(shown.model_info) ? shown.model_info : {},
    details = isRecord(shown.details) ? shown.details : {},
    limit = info[`${text(info['general.architecture'])}.context_length`],
    bytes = typeof listed.size === 'number' && listed.size > 0 ? listed.size : undefined,
    quant = text(details.quantization_level),
    params = paramsOf(info['general.parameter_count'], details.parameter_size);
  return {
    id: tag,
    name: tag,
    efforts: [],
    context: windowFor({ bytes, limit: typeof limit === 'number' && limit > 0 ? limit : undefined }, LOCAL_FIGURES),
    ...(can.includes('vision') ? { sees: true } : {}),
    ...(can.includes('thinking') ? { thinks: true } : {}),
    // a model takes about as much memory once loaded as its file does on disk
    ...(bytes === undefined ? {} : { bytes }),
    ...(quant ? { quant } : {}),
    ...(params === undefined ? {} : { params }),
  };
}

// A model removed since the list was read, or a damaged one, is refused, which costs the list that one and no other.
async function show(at: URL, model: unknown, signal: AbortSignal): Promise<unknown> {
  try {
    return await post(at, '/api/show', { model }, signal);
  } catch (e) {
    if (e instanceof Refused) return undefined;
    throw e;
  }
}

// The server's models, or undefined when it didn't answer. The two must stay apart: a model that isn't in the first is gone,
// and one that isn't in the second may be there.
async function ask(at: URL): Promise<ModelEntry[] | undefined> {
  const signal = AbortSignal.timeout(LOCAL_FIGURES.listSeconds * 1000);
  try {
    const answer = await get(at, '/api/tags', signal);
    if (!isRecord(answer) || !Array.isArray(answer.models)) return undefined;
    const tags = answer.models.filter(isRecord).filter(m => isTag(m.name)),
      shown = await Promise.all(tags.map(m => show(at, m.name, signal)));
    return tags.flatMap((m, i) => entryOf(m, shown[i]) ?? []);
  } catch {
    return undefined;
  }
}

const KEPT_MS = 10_000;
let kept: { at: string; until: number; answer: Promise<ModelEntry[] | undefined> } | undefined;
function look(fresh = false, at = serverAddress()): Promise<ModelEntry[] | undefined> {
  if (!fresh && kept?.at === at.href && Date.now() < kept.until) return kept.answer;
  const mine = { at: at.href, until: Date.now() + KEPT_MS, answer: ask(at) };
  kept = mine;
  // a server that didn't answer is asked again the next time, since it may have been started since
  void mine.answer.then(models => {
    if (!models && kept === mine) kept = undefined;
  });
  return mine.answer;
}

/** The models Myra can use, and none when the server doesn't answer. Never rejects. */
export const listLocal = async (): Promise<ModelEntry[]> => (await look()) ?? [];

/** How the server stands now, always asked again. */
export async function serverState(): Promise<LocalServer> {
  const at = serverAddress(),
    models = await look(true, at);
  return { address: at.origin, answers: !!models, models: models?.length ?? 0 };
}

const NOT_LOCAL = "This needs Claude. A local model can't do it.";
const NOT_THIS_ONE = "The local model you chose can't do this. It needs Claude.";
const NO_SERVER = "The local model's server isn't answering.";
const NO_MODEL = "The local model you chose isn't there any more.";

/** The local model a call runs on, or undefined for a choice that isn't of one. Throws when the job or the model can't be
 *  run here, with the code that says why, so a local choice is never left without an answer that a caller could take for no
 *  choice. */
export async function localRun(x: unknown, job: MyraJob): Promise<ModelEntry | undefined> {
  if (!namesOther(x)) return undefined;
  if (!isLocalJob(job)) throw new HostError('not-local', NOT_LOCAL);
  const choice = readModelChoice(x);
  if (!choice) throw new HostError('no-model', NO_MODEL);
  const models = await look();
  if (!models) throw new HostError('no-server', NO_SERVER);
  const entry = models.find(m => m.id === choice.id);
  if (!entry) throw new HostError('no-model', NO_MODEL);
  if (localVerdict(job, entry, LOCAL_FIGURES) !== 'runs') throw new HostError('not-local', NOT_THIS_ONE);
  return entry;
}

import fs from 'node:fs';
import { HostError } from '../shared/hostError.ts';
import { isLocalJob, type MyraJob } from '../shared/localJobs.ts';
import {
  type ClaudeChoice,
  DEFAULT_PROVIDER,
  EFFORTS,
  listing,
  type ModelEntry,
  namesOther,
  type ProviderId,
  type ProviderModels,
  readClaudeChoice,
} from '../shared/models.ts';
import { listLocal, localRun } from './localModels.ts';
import P from './paths.ts';
import { isRecord, readJSON } from './util.ts';

// models is async because a local provider asks its server which it has. It must never reject: a provider catches its own
// server's errors and answers [], which `listing` reads as unknown, so a server that is off neither stops a call nor costs
// anyone their saved choice.
type Provider = {
  id: ProviderId;
  name: string;
  models: () => Promise<ModelEntry[]>;
  defaultContext?: () => number | undefined;
};

// Claude Code has no command that lists its models, so the table is Fenmyr's. The ids are Claude Code's own names for each
// family, which it runs as the newest version it has, so a new version needs no change here. Each took every effort level in
// Claude Code 2.1.358, and each window is the one it reported there, until an answer on this computer says another.
const CLAUDE: ModelEntry[] = [
  { id: 'fable', name: 'Fable', efforts: EFFORTS, context: 1_000_000 },
  { id: 'opus', name: 'Opus', efforts: EFFORTS, context: 1_000_000 },
  { id: 'sonnet', name: 'Sonnet', efforts: EFFORTS, context: 1_000_000 },
  { id: 'haiku', name: 'Haiku', efforts: EFFORTS, context: 1_000_000 },
];

const isWindow = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0;

/** The window Claude Code ran with, from the `modelUsage` of its result, or undefined when it says none. The smallest of
 *  them when it ran more than one model, so a fit never assumes more than the smallest can read. */
export function reportedWindow(result: Record<string, unknown>): number | undefined {
  if (!isRecord(result.modelUsage)) return undefined;
  const windows = Object.values(result.modelUsage).flatMap(m =>
    isRecord(m) && isWindow(m.contextWindow) ? [m.contextWindow] : [],
  );
  return windows.length ? Math.min(...windows) : undefined;
}

// The version a family last answered as, and the window it ran with when it said one.
type Ran = { id: string; context?: number };
const versionOf = (family: string, id: string) => id.startsWith(`claude-${family}-`);

// The version of `family` that a result ran, or undefined when it names none. The one with the smallest window when it ran
// more than one, as in `reportedWindow`.
function ranAs(result: Record<string, unknown>, family: string): Ran | undefined {
  if (!isRecord(result.modelUsage)) return undefined;
  const ran = Object.entries(result.modelUsage).flatMap(([id, m]): Ran[] => {
    if (!versionOf(family, id)) return [];
    return [isRecord(m) && isWindow(m.contextWindow) ? { id, context: m.contextWindow } : { id }];
  });
  return ran.sort((a, b) => (a.context ?? Infinity) - (b.context ?? Infinity))[0];
}

function readRan(family: string): Ran | undefined {
  const all = readJSON(P.modelsRanFile),
    ran = isRecord(all) ? all[family] : undefined;
  if (!isRecord(ran) || typeof ran.id !== 'string' || !versionOf(family, ran.id)) return undefined;
  return isWindow(ran.context) ? { id: ran.id, context: ran.context } : { id: ran.id };
}

function keep(file: string, value: unknown) {
  try {
    fs.writeFileSync(file, JSON.stringify(value));
    // ignores on purpose: a write that fails only leaves what the last answer said in place, and a call goes on
  } catch {}
}

/** Keeps what an answer says of the model it ran on, which `listModels` then reports: the window for a call on Default, and
 *  the version and its window for a call that named a family. A call that named its model says nothing of Default, nor one on
 *  Default of a family. Each answer replaces the last, so a new version, or a change to Claude Code's settings, shows from
 *  the next call. */
export function noteRan(result: Record<string, unknown>, model: ClaudeChoice | undefined) {
  if (model?.id === undefined) {
    const window = reportedWindow(result);
    if (window !== undefined) keep(P.defaultWindowFile, window);
    return;
  }
  const { id } = model,
    ran = CLAUDE.some(m => m.id === id) ? ranAs(result, id) : undefined;
  if (!ran) return;
  // an answer that says no window leaves the one the same version said before
  const was = readRan(id),
    kept = ran.context === undefined && was?.id === ran.id ? was : ran,
    all = readJSON(P.modelsRanFile);
  keep(P.modelsRanFile, { ...(isRecord(all) ? all : {}), [id]: kept });
}
const readDefaultWindow = () => {
  const window = readJSON(P.defaultWindowFile);
  return isWindow(window) ? window : undefined;
};

const claudeModels = (): ModelEntry[] =>
  CLAUDE.map(m => {
    const ran = readRan(m.id);
    return ran ? { ...m, context: ran.context ?? m.context, ran: ran.id } : m;
  });

const CLAUDE_CODE: Provider = {
  id: 'claude-code',
  name: 'Claude Code',
  models: async () => claudeModels(),
  defaultContext: readDefaultWindow,
};
const OLLAMA: Provider = { id: 'ollama', name: 'Ollama', models: listLocal };
const PROVIDERS = [CLAUDE_CODE, OLLAMA];

const listOf = async (p: Provider): Promise<ProviderModels> => {
  const defaultContext = p.defaultContext?.();
  return { provider: p.id, name: p.name, models: await p.models(), ...(defaultContext ? { defaultContext } : {}) };
};

/** Every provider's models, or only one's. What concerns only Claude asks only for Claude's, so a local server that is slow
 *  or broken never holds it up. */
export const listModels = (only?: unknown): Promise<ProviderModels[]> =>
  Promise.all(PROVIDERS.filter(p => only === undefined || p.id === only).map(listOf));

const NOT_LOCAL = "This needs Claude. A local model can't do it.";

/** Throws for a choice that names any provider but Claude Code, damaged or not, when the job can only run there: the board it
 *  goes with was meant for this computer, and counting it as no choice would send it to Claude. `parseChoice` asks first, so
 *  every call does. One that changes something before it reads its model asks here before that. */
export function refuseLocal(x: unknown, job: MyraJob) {
  if (namesOther(x) && !isLocalJob(job)) throw new HostError('not-local', NOT_LOCAL);
}

/** Claude Code's choice for a call, if its list still has that model with that effort (`listing`, the same check the page
 *  makes). Anything else is undefined, which passes no flags, so a model saved before it left the list never stops Myra
 *  answering, but a choice of another provider always throws. This is the only way for a call to get Claude Code's flags. */
export async function parseChoice(x: unknown, job: MyraJob): Promise<ClaudeChoice | undefined> {
  refuseLocal(x, job);
  if (namesOther(x)) {
    await localRun(x, job);
    // a job that can run on it has done so before it asks for Claude's: a rewrite does, and a question will (#1231)
    throw new HostError('not-local', NOT_LOCAL);
  }
  const choice = readClaudeChoice(x);
  return choice && listing(await listModels(DEFAULT_PROVIDER), choice) === 'listed' ? choice : undefined;
}

/** Claude Code's arguments for a choice. A part the choice leaves out sends no flag, so Claude Code keeps its own setting
 *  for it, and no choice leaves it on its own for both. */
export const modelArgs = (choice: ClaudeChoice | undefined): string[] => [
  ...(choice?.id === undefined ? [] : ['--model', choice.id]),
  ...(choice?.effort ? ['--effort', choice.effort] : []),
];

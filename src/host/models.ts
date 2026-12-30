import fs from 'node:fs';
import {
  EFFORTS,
  listing,
  type ModelChoice,
  type ModelEntry,
  type ProviderId,
  type ProviderModels,
  readModelChoice,
} from '../shared/models.ts';
import P from './paths.ts';
import { isRecord, readJSON } from './util.ts';

// models is async because a local provider, such as Ollama, will ask its server which models it has. It must never
// reject: a provider catches its own server errors and answers [], which `listing` reads as unknown, so a server that is
// off neither stops a call nor costs anyone their saved choice. Claude's table can't fail, so nothing checks this until a
// provider with a server arrives, and its tests should.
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
export function noteRan(result: Record<string, unknown>, model: ModelChoice | undefined) {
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

const PROVIDERS: Provider[] = [
  { id: 'claude-code', name: 'Claude Code', models: async () => claudeModels(), defaultContext: readDefaultWindow },
];

const listOf = async (p: Provider): Promise<ProviderModels> => {
  const defaultContext = p.defaultContext?.();
  return { provider: p.id, name: p.name, models: await p.models(), ...(defaultContext ? { defaultContext } : {}) };
};

export const listModels = (): Promise<ProviderModels[]> => Promise.all(PROVIDERS.map(listOf));

/** The choice sent with a call, if its provider still lists its model with that effort (`listing`, the same check the
 *  page makes). Anything else is undefined, which passes no flags, so a model saved before it left the list never stops
 *  Myra answering. Only the choice's own provider is asked, since a local one needs its server. */
export async function parseChoice(x: unknown): Promise<ModelChoice | undefined> {
  const choice = readModelChoice(x),
    provider = PROVIDERS.find(p => p.id === choice?.provider);
  if (!choice || !provider) return undefined;
  return listing([await listOf(provider)], choice) === 'listed' ? choice : undefined;
}

/** Claude Code's arguments for a choice. A part the choice leaves out sends no flag, so Claude Code keeps its own setting
 *  for it, and no choice leaves it on its own for both. */
export function modelArgs(choice: ModelChoice | undefined): string[] {
  if (!choice) return [];
  switch (choice.provider) {
    case 'claude-code':
      return [
        ...(choice.id === undefined ? [] : ['--model', choice.id]),
        ...(choice.effort ? ['--effort', choice.effort] : []),
      ];
    default: {
      const unhandled: never = choice.provider;
      return unhandled;
    }
  }
}

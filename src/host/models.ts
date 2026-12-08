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

// Claude Code has no command that lists its models, so the table is Fenmyr's. Each one took every effort level in
// Claude Code 2.1.330, and the context windows are those in Anthropic's models overview.
const CLAUDE: ModelEntry[] = [
  { id: 'claude-opus-5-5', name: 'Opus 5.5', efforts: EFFORTS, context: 1_000_000 },
  { id: 'claude-fable-5-2', name: 'Fable 5.2', efforts: EFFORTS, context: 1_000_000 },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', efforts: EFFORTS, context: 1_000_000 },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', efforts: EFFORTS, context: 1_000_000 },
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
/** Keeps the window a call on Default ran with, which `listModels` then reports. A call that named its model says nothing
 *  of Default. Each Default answer replaces it, so a change to Claude Code's settings shows from the next call. */
export function noteDefaultWindow(result: Record<string, unknown>, model: ModelChoice | undefined) {
  const window = reportedWindow(result);
  if (model?.id !== undefined || window === undefined) return;
  try {
    fs.writeFileSync(P.defaultWindowFile, String(window));
    // ignores on purpose: a write that fails only leaves the last window in place, or the guess, and a call goes on
  } catch {}
}
const readDefaultWindow = () => {
  const window = readJSON(P.defaultWindowFile);
  return isWindow(window) ? window : undefined;
};

const PROVIDERS: Provider[] = [
  { id: 'claude-code', name: 'Claude Code', models: async () => CLAUDE, defaultContext: readDefaultWindow },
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

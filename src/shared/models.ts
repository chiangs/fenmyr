import { isRecord } from './model.ts';

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];
/** The providers that run a model on the person's own computer. */
const LOCAL_PROVIDERS = ['ollama'] as const;
type LocalProviderId = (typeof LOCAL_PROVIDERS)[number];
export type ProviderId = 'claude-code' | LocalProviderId;
/** Who a choice with no model is for: Claude Code, which runs on its own settings wherever Fenmyr sets nothing. */
export const DEFAULT_PROVIDER = 'claude-code';
/** The model and the effort each either set or left out, and a part left out is Default: no flag is sent, so Claude Code
 *  uses its own settings for it. Both left out is no choice at all, so it can't be written down: `makeChoice` gives
 *  undefined for it. */
export type ClaudeChoice = { provider: 'claude-code' } & (
  | { id: string; effort?: Effort }
  | { id?: undefined; effort: Effort }
);
/** A local model is always named, since Default is Claude Code's, and it has no levels of effort. */
export type LocalChoice = { provider: LocalProviderId; id: string; effort?: undefined };
export type ModelChoice = ClaudeChoice | LocalChoice;
/** `context` is the model's context window in tokens. A model that doesn't say is treated as unknown. `ran` is the id of the
 *  version that last answered on this computer, for one that names a family. The rest is what a local model says of
 *  itself: that it reads pictures, that it can think first, the memory it takes once loaded in bytes, how it is
 *  quantised in its server's own words, and its parameters in billions. */
export type ModelEntry = {
  id: string;
  name: string;
  efforts: readonly Effort[];
  note?: string;
  context?: number;
  ran?: string;
  sees?: true;
  thinks?: true;
  bytes?: number;
  quant?: string;
  params?: number;
};
/** `defaultContext` is the context window, in tokens, of the model the provider ran on Default when it last answered on
 *  Default. It is missing until it has, and it is per computer, since each computer's own settings pick the model. */
export type ProviderModels = { provider: ProviderId; name: string; models: ModelEntry[]; defaultContext?: number };

const isLocal = (provider: unknown): provider is LocalProviderId => LOCAL_PROVIDERS.some(p => p === provider);

/** Whether a value asks for something other than Claude Code, by the provider it names and nothing else. Asked before the
 *  choice is read: a damaged one, or one of a provider that only a later version knows, was still not meant for Claude, and
 *  must fail rather than count as no choice, which runs on Claude. */
export const namesOther = (x: unknown): boolean =>
  isRecord(x) && x.provider !== undefined && x.provider !== DEFAULT_PROVIDER;

export function makeChoice(provider: ProviderId, id?: string, effort?: Effort): ModelChoice | undefined {
  // an effort is dropped and not the choice, which would leave Myra on Claude
  if (isLocal(provider)) return id === undefined ? undefined : { provider, id };
  return makeClaudeChoice(id, effort);
}

function makeClaudeChoice(id?: string, effort?: Effort): ClaudeChoice | undefined {
  const provider = DEFAULT_PROVIDER;
  if (id !== undefined) return effort ? { provider, id, effort } : { provider, id };
  return effort ? { provider, effort } : undefined;
}

// The versions the list held before it held families, each with its family. Someone who chose one keeps it as the family's
// newest version. Only these: any other id that isn't listed is a model that has gone.
const FAMILIES = new Map([
  ['claude-opus-5-5', 'opus'],
  ['claude-fable-5-2', 'fable'],
  ['claude-sonnet-5-5', 'sonnet'],
  ['claude-haiku-5-5', 'haiku'],
]);

/** What people call a version, from its id: "Opus 5.6" for `claude-opus-5-6`, and for the same with a date or more after it.
 *  Undefined for an id of another shape. */
export function versionName(id: string): string | undefined {
  const [, family, major, minor] = /^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?!\d)/.exec(id) ?? [];
  if (!family || !major) return undefined;
  return `${family.charAt(0).toUpperCase()}${family.slice(1)} ${minor ? `${major}.${minor}` : major}`;
}

/** Shape check for data from IPC or localStorage, which also moves a version that was once listed to its family. A part
 *  that is there but not a model or an effort spoils the whole choice, not just itself, so a damaged value never
 *  half-applies. The host also checks the id against the provider's list. */
export function readModelChoice(x: unknown): ModelChoice | undefined {
  if (!isRecord(x) || !isLocal(x.provider)) return readClaudeChoice(x);
  return typeof x.id === 'string' && x.effort === undefined ? { provider: x.provider, id: x.id } : undefined;
}

/** The same for the choice kept in the settings. One that names another provider and can't be read stays local, with no model
 *  named: it can't run, and Myra says so, where no choice at all would run on Claude. */
export function readSavedChoice(x: unknown): ModelChoice | undefined {
  return readModelChoice(x) ?? (namesOther(x) ? { provider: 'ollama', id: '' } : undefined);
}

/** The same for a choice of Claude Code's, and undefined for any other provider's. */
export function readClaudeChoice(x: unknown): ClaudeChoice | undefined {
  if (!isRecord(x) || x.provider !== DEFAULT_PROVIDER) return undefined;
  const effort = EFFORTS.find(e => e === x.effort);
  if (x.effort !== undefined && !effort) return undefined;
  if (x.id === undefined) return makeClaudeChoice(undefined, effort);
  return typeof x.id === 'string' ? makeClaudeChoice(FAMILIES.get(x.id) ?? x.id, effort) : undefined;
}

/** Where a choice stands against what the providers list: still there, gone, or not known. A provider that lists no
 *  models, as when a local server isn't running, says nothing about the model, and neither does an answer of no
 *  providers at all, as when there is no host to ask. The host refuses a local choice that isn't 'listed' and drops one of Claude's; the page clears only
 *  'gone', so a server that is off for a while never costs someone their choice. */
type Listing = 'listed' | 'gone' | 'unknown';
export function listing(lists: readonly ProviderModels[], choice: ModelChoice): Listing {
  if (!lists.length) return 'unknown';
  const provider = lists.find(p => p.provider === choice.provider);
  if (!provider) return 'gone';
  // with no model to look for, the effort was checked when the choice was read
  if (choice.id === undefined) return 'listed';
  if (!provider.models.length) return 'unknown';
  const model = provider.models.find(m => m.id === choice.id);
  return model && (!choice.effort || model.efforts.includes(choice.effort)) ? 'listed' : 'gone';
}

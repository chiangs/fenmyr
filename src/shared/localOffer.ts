import type { ErrorCode } from './hostError.ts';
import type { LocalFigures } from './localFigures.ts';
import { type LocalJob, localVerdict } from './localJobs.ts';
import { DEFAULT_PROVIDER, type LocalChoice, type ProviderModels } from './models.ts';

// What Myra says when the model a call was to run on can't take it, and whether another could. She never changes to the
// other by herself: a call goes there only when the person presses the button that names it.

/** What she says of a call to a local model that ended with `code`, or undefined for one whose own words say it. `model`:
 *  the model's name, which is empty when the choice of it couldn't be read. */
export function stoppedWords(code: 'not-local', model: string): string;
export function stoppedWords(code: ErrorCode | undefined, model: string): string | undefined;
export function stoppedWords(code: ErrorCode | undefined, model: string): string | undefined {
  if (!model) return 'I can’t tell which local model you picked. Pick one from my model menu.';
  switch (code) {
    case 'not-local':
      return `I can’t do that on ${model}. It needs Claude.`;
    case 'no-server':
      return `${model} isn’t answering. Is Ollama running?`;
    case 'no-model':
      return `Ollama no longer has ${model}. Pick another from my model menu.`;
    case 'bad-reply':
      return `${model} didn’t give me an answer I could use.`;
    default:
      return undefined;
  }
}

/** Which local model could do a job that Claude can't be reached for: the last one the person chose, when the server
 *  lists it and it can. `run` is missing when only others could, since which one is the person's to pick. Undefined when
 *  none can. */
export function localInstead(
  job: LocalJob,
  last: LocalChoice | undefined,
  lists: readonly ProviderModels[],
  figures: LocalFigures,
): { words: string; run?: LocalChoice } | undefined {
  const able = lists
    .filter(l => l.provider !== DEFAULT_PROVIDER)
    .flatMap(l =>
      l.models.filter(m => localVerdict(job, m, figures) === 'runs').map(m => ({ provider: l.provider, m })),
    );
  if (!able.length) return undefined;
  const mine = able.find(a => a.provider === last?.provider && a.m.id === last.id);
  return last && mine
    ? { words: `I can do this on ${mine.m.name}, on this computer.`, run: last }
    : { words: 'A local model could do this: pick one from my model menu.' };
}

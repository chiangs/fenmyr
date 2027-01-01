import { HostError } from '../shared/hostError.ts';
import { LOCAL_FIGURES } from '../shared/localFigures.ts';
import { rewriteFits, rewriteSeconds, tokensIn } from '../shared/localFit.ts';
import { rewritePrompt } from '../shared/localPrompts.ts';
import { checkRewrite, cleanRewrite } from '../shared/localRewrite.ts';
import type { ModelEntry } from '../shared/models.ts';
import { serverAddress } from './localModels.ts';
import { type ChatOptions, chat } from './ollama.ts';

const TRIES = 2;

/** Rewrites the words on a model on this computer, and answers with the new ones alone. An answer that can't go in a doc is
 *  asked for once more, and the second is `bad-reply`. Words that are too long for the model are `not-sent`. */
export async function localRewrite(
  model: ModelEntry,
  words: Parameters<typeof rewritePrompt>[0],
  { signal, tell }: Pick<ChatOptions, 'signal' | 'tell'>,
): Promise<string> {
  const { text } = words,
    prompt = rewritePrompt(words),
    { window, answer: cap } = LOCAL_FIGURES.jobs.rewrite;
  if (!rewriteFits(prompt, text, model.context ?? window, LOCAL_FIGURES))
    throw new HostError('not-sent', `That's too long for ${model.name}.`);
  for (let tried = 0; tried < TRIES; tried++) {
    const answer = await chat(serverAddress(), model, [{ role: 'user', content: prompt }], {
        job: 'rewrite',
        cap,
        finish: rewriteSeconds(text, LOCAL_FIGURES),
        estimate: tokensIn(prompt, LOCAL_FIGURES),
        signal,
        tell,
      }),
      clean = cleanRewrite(answer.text, text);
    if (checkRewrite(clean, text, answer.cut) === 'ok') return clean;
  }
  throw new HostError('bad-reply', "The local model didn't give an answer that could be used.");
}

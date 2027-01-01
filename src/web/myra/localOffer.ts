import { LOCAL_FIGURES } from '../../shared/localFigures.ts';
import { isLocalJob, type LocalJob, type MyraJob } from '../../shared/localJobs.ts';
import { localInstead, stoppedWords } from '../../shared/localOffer.ts';
import type { LocalChoice } from '../../shared/models.ts';
import { codeOf, messageOf } from '../core/base.ts';
import { appState, session, stillOn } from '../core/state.ts';
import { settings } from '../settings/settings.ts';
import { askModels, modelLists } from './modelPicker.ts';
import { localFor, type RunOn } from './runOn.ts';
import { reply, type SayAction } from './say.ts';

// What Myra says, and the button under it, when the model a call was to run on can't take it. Pressing the button runs
// that one call on the model it names. The saved choice stays as it was, and nothing goes to the other model unasked.

/** Does the thing again, on the model it is given. */
type Again = (on: RunOn) => unknown;
/** `other`: one of its buttons runs the thing on another model. */
export type Offer = { words: string; acts: SayAction[]; other: boolean };

function button(label: string, on: RunOn, again: Again): SayAction {
  const board = session.board.id;
  return {
    label,
    run: () =>
      stillOn(board) ? again(on) : reply('I offered that on another board. Open it and ask me there again.', 8000),
  };
}

// Claude Code counts as here until a check has missed it, as it does for a question
const onClaude = (again: Again): SayAction[] =>
  settings.ai && appState.haveClaude !== false ? [button('Run on Claude', 'claude', again)] : [];

/** What people call a local model, or its id when it is no longer listed. */
export const nameOf = (model: LocalChoice) =>
  modelLists()
    .find(l => l.provider === model.provider)
    ?.models.find(m => m.id === model.id)?.name ?? model.id;

/** True when a job only Claude can do was to run on a local model. She has said so then, with the button, and the caller
 *  stops before it has begun anything. */
export function needsClaude(job: MyraJob, again: Again, on?: RunOn): boolean {
  const model = isLocalJob(job) ? undefined : localFor(on);
  if (!model) return false;
  reply(stoppedWords('not-local', nameOf(model)), 0, onClaude(again));
  return true;
}

/** What she says of a call to a local model that failed, or undefined when the call was one to Claude. `began`: the local
 *  one it began with. Only a local model's call is ever `not-local`, so one that began with Claude and ends so was sent after
 *  the person picked a local model. */
export function afterLocal(err: unknown, again: Again, began: LocalChoice | undefined): Offer | undefined {
  const model = began ?? (codeOf(err) === 'not-local' ? localFor() : undefined);
  if (!model) return undefined;
  const acts = onClaude(again);
  return { words: stoppedWords(codeOf(err), nameOf(model)) ?? messageOf(err), acts, other: acts.length > 0 };
}

/** What she adds when Claude can't be reached and a local model could do the job. */
export async function orLocal(job: LocalJob, again: Again): Promise<Offer | undefined> {
  try {
    await askModels('ollama');
    // ignores on purpose: with no list there is no local model to speak of
  } catch {}
  const found = localInstead(job, settings.lastLocal, modelLists(), LOCAL_FIGURES);
  if (!found) return undefined;
  const { words, run } = found;
  return { words, acts: run ? [button(`Run on ${nameOf(run)}`, run, again)] : [], other: run !== undefined };
}

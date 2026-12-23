import { findings } from '../engine/checks.ts';
import type { Flow } from '../engine/flow.ts';
import { fieldLabel, stepName } from '../engine/words.ts';
import { andList } from './roleWords.ts';

/** Why a case keeps being sent back, when the Roles checks say so: the person at the step that sent it back can't see a field
 *  that step uses, and so can't have what it needed the first time. `moves` are the ones that sent the case round, in the
 *  order it took them (`sentBack`), whether or not being sent back held it up. Nothing when there are none or no such fact,
 *  since no other reason is known. */
export function whyBack(flow: Flow, moves: string[]): string | undefined {
  const sender = flow.moves.find(m => m.id === moves[0])?.from;
  const step = flow.steps.find(s => s.id === sender);
  const person = flow.people.find(p => p.id === step?.by);
  if (!step || !person) return undefined;
  const unseen = findings(flow).flatMap(f =>
    f.kind === 'unseen' && f.step === step.id ? [fieldLabel(flow, f.field)] : [],
  );
  if (unseen.length === 0) return undefined;
  return `${person.name} can’t see ${andList(unseen)}, which ${stepName(flow, step.id)} uses. Roles lists this too.`;
}

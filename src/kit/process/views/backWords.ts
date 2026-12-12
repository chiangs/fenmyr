import { findings } from '../engine/checks.ts';
import type { Flow } from '../engine/flow.ts';
import type { Holdup } from '../engine/time.ts';
import { fieldLabel, stepName } from '../engine/words.ts';
import { andList } from './roleWords.ts';

/** Why a case keeps being sent back, when the Roles checks say so: the person at the step that sent it back can't see a field
 *  that step uses, and so can't have what it needed the first time. Nothing when there is no such hold-up or no such fact,
 *  since no other reason is known. */
export function whyBack(flow: Flow, found: Holdup[]): string | undefined {
  const back = found.find(h => h.kind === 'back');
  const sender = back && flow.moves.find(m => m.id === back.move)?.from;
  const step = flow.steps.find(s => s.id === sender);
  const person = flow.people.find(p => p.id === step?.by);
  if (!step || !person) return undefined;
  const unseen = findings(flow).flatMap(f =>
    f.kind === 'unseen' && f.step === step.id ? [fieldLabel(flow, f.field)] : [],
  );
  if (unseen.length === 0) return undefined;
  return `${person.name} can’t see ${andList(unseen)}, which ${stepName(flow, step.id)} uses. Roles lists this too.`;
}

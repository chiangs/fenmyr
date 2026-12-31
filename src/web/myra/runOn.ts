import { DEFAULT_PROVIDER, type LocalChoice, type ModelChoice } from '../../shared/models.ts';
import { settings } from '../settings/settings.ts';

/** The model for one call in place of the saved choice: Claude Code as it runs by default, or a local one. */
export type RunOn = 'claude' | LocalChoice;

/** What a call is sent with. The saved choice, unless the call has its own, and undefined is Claude Code's default. */
export const modelFor = (on?: RunOn): ModelChoice | undefined =>
  on === 'claude' ? undefined : (on ?? settings.myraModel);

/** The local model a call would run on, or undefined when it would run on Claude. */
export function localFor(on?: RunOn): LocalChoice | undefined {
  const model = modelFor(on);
  return model && model.provider !== DEFAULT_PROVIDER ? model : undefined;
}

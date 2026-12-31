import { appState } from '../core/state.ts';
import { settings } from '../settings/settings.ts';
import { localFor } from './runOn.ts';

/** What keeps Myra from thinking with Claude, which a build needs whichever model is chosen: her thinking switched off, or
 *  Claude Code not found. Until the first check finds it, Claude Code counts as not found. */
export type Lack = 'thinkingOff' | 'noClaude';
export const whatMyraLacks = (): Lack | null => {
  if (!settings.ai) return 'thinkingOff';
  return appState.haveClaude === true ? null : 'noClaude';
};

/** Myra can think with Claude: her thinking is on and Claude Code was found. */
export const canThink = () => whatMyraLacks() === null;

/** Worth offering something that asks Myra a question: her thinking is on, and a local model is chosen or Claude Code isn't
 *  known to be missing. */
export const worthAsking = () => settings.ai && (localFor() !== undefined || appState.haveClaude !== false);

/** Worth asking Myra for a line that makes something nicer: thinking is on, Claude Code isn't known to be missing, and
 *  the computer is online. Before the first check finds Claude Code this says yes, unlike whatMyraLacks(): a hint
 *  whose question then fails falls back to its written words, while a gate on real work should wait for the check. With a
 *  local model chosen it says no: a line nobody asked for isn't worth loading one, and is never sent to Claude instead. */
export const mightThink = () =>
  !Fenmyr.web && settings.ai && !localFor() && appState.haveClaude !== false && navigator.onLine;

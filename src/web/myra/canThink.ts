import { appState } from '../core/state.ts';
import { settings } from '../settings/settings.ts';

/** What keeps Myra from thinking: her thinking switched off, or Claude Code not found. Until the first check finds it,
 * Claude Code counts as not found. */
export type Lack = 'thinkingOff' | 'noClaude';
export const whatMyraLacks = (): Lack | null => {
  if (!settings.ai) return 'thinkingOff';
  return appState.haveClaude === true ? null : 'noClaude';
};

/** Myra can think: her thinking is on and Claude Code was found. */
export const canThink = () => whatMyraLacks() === null;

/** Worth asking Myra for a line that makes something nicer: thinking is on, Claude Code isn't known to be missing, and
 * the computer is online. Before the first check finds Claude Code this says yes, unlike whatMyraLacks(): a hint
 * whose question then fails falls back to its written words, while a gate on real work should wait for the check. */
export const mightThink = () => !Fenmyr.web && settings.ai && appState.haveClaude !== false && navigator.onLine;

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

import { appState } from '../core/state.ts';
import { settings } from '../settings/settings.ts';

/** Myra can think: her thinking is on and Claude Code was found. Until the first check finds it, it counts as missing. */
export const canThink = () => settings.ai && appState.haveClaude === true;

import type { Flow } from './flow.ts';
import { parseFlow } from './parse.ts';
import { withTweaks } from './tweaks.ts';

// An earlier version of the process to compare the one running with, as Fenmyr sends it: a name for it and the texts of its
// src/flow.json and src/tweaks.json, which Fenmyr read from git. It is read the way the running version is: the flow, then
// the values of its controls over it. One that doesn't read, or that has no process in it yet, is kept with what is wrong, so
// the panel can say so and compare with nothing. Pure, so Node can test it.
export type Baseline = { kind: 'ok'; label: string; flow: Flow } | { kind: 'bad'; label: string; problem: string };

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

const MOST_SAID = 3;

function parseText(text: string): { kind: 'ok'; value: unknown } | { kind: 'bad' } {
  try {
    return { kind: 'ok', value: JSON.parse(text) };
  } catch {
    return { kind: 'bad' };
  }
}

// The values of the controls in a tweaks.json, as the live ones are read: each entry's `value`. A file that is empty or
// doesn't read sets nothing, as a version that never had controls.
function controlsOf(text: string): Record<string, unknown> {
  const read = text.trim() === '' ? undefined : parseText(text);
  if (read?.kind !== 'ok' || !isRecord(read.value)) return {};
  return Object.fromEntries(Object.entries(read.value).map(([key, c]) => [key, isRecord(c) ? c.value : undefined]));
}

function baselineOf(label: string, flowText: string, tweaksText: string): Baseline {
  const read = parseText(flowText);
  if (read.kind === 'bad') return { kind: 'bad', label, problem: 'flow.json is not valid JSON' };
  const parsed = parseFlow(read.value);
  if (parsed.kind === 'bad') return { kind: 'bad', label, problem: parsed.errors.slice(0, MOST_SAID).join('; ') };
  // a version from before the first build has no process to compare with
  if (parsed.kind === 'empty') return { kind: 'bad', label, problem: 'it has no process in it yet' };
  return { kind: 'ok', label, flow: withTweaks(parsed.flow, controlsOf(tweaksText)).flow };
}

/** What a message from Fenmyr asks for. `undefined`: it is not about a version to compare with. `null`: compare with
 *  nothing. Otherwise the version, read, or why it can't be. */
export function readBaseline(message: unknown): Baseline | null | undefined {
  if (!isRecord(message) || message.fenmyrBaseline !== true) return undefined;
  if (message.flow === null) return null;
  if (typeof message.flow !== 'string') return undefined;
  const label = typeof message.label === 'string' && message.label !== '' ? message.label : 'an earlier version';
  return baselineOf(label, message.flow, typeof message.tweaks === 'string' ? message.tweaks : '');
}

import { useSyncExternalStore } from 'react';
import { type Baseline, readBaseline } from './engine/baseline.ts';

// The earlier version of the process that Fenmyr's preview bar has chosen to compare with, if it has chosen one. Fenmyr
// posts it as `fenmyrBaseline` with the texts of that version's flow and controls (engine/baseline.ts reads them), and
// posts it again, with no flow, when the person goes back to comparing with nothing. Only the parent window is listened to,
// and nothing is ever sent back.
let current: Baseline | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

addEventListener('message', e => {
  if (e.source !== parent) return;
  const got = readBaseline(e.data);
  if (got === undefined) return;
  current = got;
  for (const l of listeners) l();
});

export const useBaseline = (): Baseline | null => useSyncExternalStore(subscribe, () => current);

import { useSyncExternalStore } from 'react';
import { type OwnCase, readOwnCases } from './engine/ownCases.ts';
import { inFenmyr } from './views/gapFacts.ts';

// The person's own cases (engine/ownCases.ts), kept in the prototype's checks/cases.json, a file no build can write. Fenmyr's
// preview posts them as `fenmyrOwnCases` when the page starts, and each change made here goes up as the whole list. A change
// waits for Fenmyr's list before it goes up, so a list the page made before the file's had come never takes its place: the
// cases added before it came are kept with it. A note about one that didn't go as expected goes up in words, for Myra's chat.
// Only the parent window is listened to; outside Fenmyr the cases last as long as the page.
let current: readonly OwnCase[] = [];
let heard = false;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
function set(next: readonly OwnCase[]) {
  current = next;
  for (const l of listeners) l();
}
const send = (data: Record<string, unknown>) => {
  if (inFenmyr()) parent.postMessage({ fenmyrPreview: true, ...data }, '*');
};

addEventListener('message', e => {
  if (e.source !== parent || typeof e.data !== 'object' || e.data === null || !('fenmyrOwnCases' in e.data)) return;
  const got = e.data.fenmyrOwnCases;
  const kept = readOwnCases(typeof got === 'object' && got !== null && 'cases' in got ? got.cases : undefined).cases;
  const ids = new Set(kept.map(k => k.id));
  const added = heard ? [] : current.filter(k => !ids.has(k.id));
  heard = true;
  set([...kept, ...added]);
  if (added.length > 0) send({ type: 'ownCases', cases: current });
});

export const useOwnCases = (): readonly OwnCase[] => useSyncExternalStore(subscribe, () => current);

/** Keeps `next` as the person's own cases. */
export function setOwnCases(next: readonly OwnCase[]) {
  set(next);
  if (heard) send({ type: 'ownCases', cases: next });
}

/** Puts `note`, about a case that didn't go as expected, in Myra's chat for the person to send. */
export const tellMyra = (note: string) => send({ type: 'ownCaseWrong', text: note });

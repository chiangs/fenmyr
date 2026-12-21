import { useSyncExternalStore } from 'react';
import { inFenmyr } from './views/gapFacts.ts';
import { type Reading, readChecked, type Said } from './views/readBack.ts';

// What the person has said of how the board was read (views/readBack.ts). The readings they said are right are kept in the
// prototype's own file of them, which no build can write, and Fenmyr's preview posts them as `fenmyrReadBack` when the page
// starts; a yes said here goes up as the whole list for this flow, so the file never keeps one for a reading the flow no
// longer has. A reading said not to be right goes up in words, for Myra's chat. Which those are, and whether the person
// chose to run anyway, or with the guess of how much of a step is work, last as long as the page. Only the parent window is
// listened to.
let current: Said = { yes: new Set(), here: new Set(), wrong: new Set(), anyway: false, withGuess: false };
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
function set(next: Said) {
  current = next;
  for (const l of listeners) l();
}

addEventListener('message', e => {
  if (e.source !== parent) return;
  const got = readChecked(e.data);
  // a yes said before Fenmyr's list came is kept with it
  if (got !== undefined) set({ ...current, yes: new Set([...current.yes, ...got]) });
});

export const useSaid = (): Said => useSyncExternalStore(subscribe, () => current);

const keysOf = (all: readonly Reading[], yes: ReadonlySet<string>): string[] =>
  all.filter(r => yes.has(r.key)).map(r => r.key);
const send = (data: Record<string, unknown>) => {
  if (inFenmyr()) parent.postMessage({ fenmyrPreview: true, ...data }, '*');
};

/** Says `r`, one of `all`, is right, or takes that back. */
export function sayRight(r: Reading, all: readonly Reading[], right: boolean) {
  const yes = new Set(current.yes);
  const wrong = new Set(current.wrong);
  if (right) {
    yes.add(r.key);
    wrong.delete(r.key);
  } else yes.delete(r.key);
  set({ ...current, yes, here: new Set([...current.here, r.key]), wrong });
  send({ type: 'readBack', yes: keysOf(all, yes) });
}

/** Says `r`, one of `all`, is not right: Fenmyr puts it in Myra's chat, for the person to say what is. */
export function sayWrong(r: Reading, all: readonly Reading[]) {
  const yes = new Set(current.yes);
  const had = yes.delete(r.key);
  set({ ...current, yes, wrong: new Set([...current.wrong, r.key]) });
  if (had) send({ type: 'readBack', yes: keysOf(all, yes) });
  send({ type: 'notRight', text: r.words });
}

/** Runs Simulate before every reading has a yes, or asks again. */
export const runAnyway = (anyway: boolean) => set({ ...current, anyway });

/** Runs Simulate with the guess that a step with no work said is work all through, for the rest of the page. */
export const runWithGuess = () => set({ ...current, withGuess: true });

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Flow } from '../engine/flow.ts';
import type { Guessed } from './guessMoves.ts';
import { planOf, tryAll } from './guessRuns.ts';
import type { Done } from './simDone.ts';

// Which guesses the result depends on, worked out once the result itself is shown and without holding the page up: each guess
// is tried lower and higher on the very runs the result was made from, then the biggest together (guessRuns.ts), a few runs
// at a time for about this long, with the page free between each lot, as useSimulation makes the result. The runs stop when
// the tab is left or the flow changes, and what was finished stays for the same flow, so coming back is at once. Simulate
// asks for the runs and says what they found beside its headline, and the panel beside it reads the same, which is why they
// are kept here by flow.
const SLICE_MS = 12;
const KEPT = 6;

type State = { working: boolean; guessed?: Guessed };
const states = new Map<string, State>();
const listeners = new Set<() => void>();
const NOTHING: State = { working: false };

const keyOfFlow = (flow: Flow): string => JSON.stringify(flow);

function keep(key: string, state: State) {
  states.delete(key);
  states.set(key, state);
  for (const old of [...states.keys()].slice(0, Math.max(0, states.size - KEPT))) states.delete(old);
  for (const tell of listeners) tell();
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
};

/** What was found of the guesses of `flow`, and whether it is still being worked out. */
export function useGuessed(flow: Flow): State {
  const key = useMemo(() => keyOfFlow(flow), [flow]);
  return useSyncExternalStore(subscribe, () => states.get(key) ?? NOTHING);
}

/** Tries each guess of `done`'s flow, a few runs at a time, then the biggest together, and keeps what it finds. Returns what
 *  stops it. */
function run(key: string, done: Done): () => void {
  const plan = planOf(done);
  if (!plan) return () => {};
  const work = tryAll(plan);
  keep(key, { working: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  // as many pieces of the work as fit in a slice, and one that asks for a turn of its own alone
  const step = () => {
    const begun = performance.now();
    for (;;) {
      const next = work.next();
      if (next.done) return keep(key, { working: false, guessed: next.value });
      if (next.value === 'turn' || performance.now() - begun >= SLICE_MS) break;
    }
    timer = setTimeout(step, 0);
  };
  timer = setTimeout(step, 0);
  return () => {
    clearTimeout(timer);
    if (states.get(key)?.guessed) return;
    states.delete(key);
    for (const tell of listeners) tell();
  };
}

/** Starts trying the guesses of the result shown, once it is not being worked out again, and stops when it goes. A flow whose
 *  guesses were tried already is left as it is. */
export function useGuessRuns(done: Done | undefined, working: boolean) {
  const flow = done?.flow;
  const key = useMemo(() => (flow ? keyOfFlow(flow) : ''), [flow]);
  useEffect(() => {
    if (!done || working || states.get(key)?.guessed) return;
    return run(key, done);
  }, [key, done, working]);
}

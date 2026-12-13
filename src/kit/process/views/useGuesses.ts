import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Flow } from '../engine/flow.ts';
import { type SimResult, simulate } from '../engine/simulate.ts';
import type { Dir, Guessed, Look } from './guessMoves.ts';
import { guessedOf, lookFor, planOf, TRIAL_RUNS } from './guessRuns.ts';
import type { Done } from './simDone.ts';

// Which guesses the result depends on, worked out once the result itself is shown and without holding the page up: each guess
// is tried lower and higher on the first runs of the same luck the result was made from, a few at a time for about this long,
// with the page free between each lot, as useSimulation makes the result. The runs stop when the tab is left or the flow
// changes, and what was finished stays for the same flow, so coming back is at once. Simulate asks for the runs and says what
// they found beside its headline, and the panel beside it reads the same, which is why they are kept here by flow.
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

/** Tries each guess of `done`'s flow, a few runs at a time, and keeps what it finds. Returns what stops it. */
function run(key: string, done: Done): () => void {
  const plan = planOf(done);
  if (!plan) return () => {};
  const { jobs } = plan;
  const looks = plan.tryable.map((): Partial<Record<Dir, Look>> => ({}));
  const finish = () => keep(key, { working: false, guessed: guessedOf(plan, looks) });
  keep(key, { working: jobs.length > 0 });
  if (jobs.length === 0) {
    finish();
    return () => {};
  }
  let at = 0;
  let results: SimResult[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const step = () => {
    const job = jobs[at];
    if (!job) return finish();
    const begun = performance.now();
    do results.push(simulate(job.side.flow, results.length));
    while (results.length < TRIAL_RUNS && performance.now() - begun < SLICE_MS);
    if (results.length < TRIAL_RUNS) {
      timer = setTimeout(step, 0);
      return;
    }
    // what the runs say together, in a turn of its own so that it doesn't hold the page up with the last of them
    const made = results;
    results = [];
    timer = setTimeout(() => {
      const look = lookFor(plan, job, made);
      const slot = looks[job.at];
      if (look && slot) slot[job.dir] = look;
      at++;
      timer = setTimeout(step, 0);
    }, 0);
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

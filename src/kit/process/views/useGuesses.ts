import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Flow } from '../engine/flow.ts';
import { type SimResult, simulate } from '../engine/simulate.ts';
import { type Dir, type Effect, type Guessed, type Tried, triedOf } from './guessMoves.ts';
import { effectsOf, guessedOf, type JointJob, jointJobs, planOf, runNumber, runsOf } from './guessRuns.ts';
import { type Done, doneOf } from './simDone.ts';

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

// one lot of runs to make: the flow, and what to do with what its runs say once all are made
type Lot = { flow: Flow; after: (trial: Done) => void };

/** Tries each guess of `done`'s flow, a few runs at a time, then the biggest together, and keeps what it finds. Returns what
 *  stops it. */
function run(key: string, done: Done): () => void {
  const plan = planOf(done);
  if (!plan) return () => {};
  const tried = plan.tryable.map((): Partial<Record<Dir, Tried>> => ({}));
  let effects: Effect[] = [];
  const joints: { job: JointJob; tried?: Tried }[] = [];
  const lots: Lot[] = plan.jobs.map(job => ({
    flow: job.side.flow,
    after: trial => {
      const got = triedOf(plan.base, trial);
      const slot = tried[job.at];
      if (got && slot) slot[job.dir] = got;
    },
  }));
  // once each guess is tried alone, the biggest are tried together, which needs to know which they are
  let joined = false;
  const join = () => {
    joined = true;
    effects = effectsOf(plan, tried);
    for (const job of jointJobs(plan, effects))
      lots.push({
        flow: job.flow,
        after: trial => joints.push({ job, tried: triedOf(plan.base, trial) }),
      });
  };
  const finish = () => keep(key, { working: false, guessed: guessedOf(plan, effects, joints) });
  keep(key, { working: true });
  let at = 0;
  let results: SimResult[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const step = () => {
    const lot = lots[at];
    if (!lot && !joined) join();
    const next = lots[at];
    if (!next) return finish();
    const begun = performance.now();
    do results.push(simulate(next.flow, runNumber(plan, results.length)));
    while (results.length < runsOf(plan) && performance.now() - begun < SLICE_MS);
    if (results.length < runsOf(plan)) {
      timer = setTimeout(step, 0);
      return;
    }
    // what the runs say together, then how that differs from the result, each in a turn of its own so that neither holds
    // the page up with the last of the runs or with the other
    const made = results;
    results = [];
    timer = setTimeout(() => {
      const trial = doneOf(next.flow, made);
      timer = setTimeout(() => {
        if (trial) next.after(trial);
        at++;
        timer = setTimeout(step, 0);
      }, 0);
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

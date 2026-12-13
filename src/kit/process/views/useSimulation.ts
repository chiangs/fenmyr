import { useEffect, useMemo, useState } from 'react';
import type { Flow } from '../engine/flow.ts';
import { type SimResult, simulate } from '../engine/simulate.ts';
import { mostSentBack } from './simBack.ts';
import { type Done, doneOf, RUNS } from './simDone.ts';

// Makes the runs of a flow for the page without holding it up. Runs go a few at a time for about this long, and the page is
// free between each lot. They stop when the page that asked for them goes (the tab is closed or the flow changes), what was
// finished stays for the same flow, so coming back is at once, and the last result is given until the new one is ready.
const SLICE_MS = 12;
// the results of this many flows are kept, the oldest let go first
const KEPT = 6;
const cache = new Map<string, Done>();

function remember(key: string, done: Done) {
  cache.delete(key);
  cache.set(key, done);
  for (const old of [...cache.keys()].slice(0, Math.max(0, cache.size - KEPT))) cache.delete(old);
}

/** The result for `flow` and whether it is still being worked out; `done` is the last result there was while the new one is,
 *  and none before the first. A flow with no volume has nothing to run. */
export function useSimulation(flow: Flow): { done: Done | undefined; working: boolean } {
  const key = useMemo(() => JSON.stringify(flow), [flow]);
  const current = cache.get(key);
  const [last, setLast] = useState<Done | undefined>(current);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (current) {
      setLast(current);
      return;
    }
    if (flow.volume === undefined) return;
    const results: SimResult[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const step = () => {
      const begun = performance.now();
      do results.push(simulate(flow, results.length));
      while (results.length < RUNS && performance.now() - begun < SLICE_MS);
      timer = setTimeout(results.length < RUNS ? step : combine, 0);
    };
    // what they say together and the slowest of the figures, each in a turn of its own so that none holds the page up long
    const combine = () => {
      const made = doneOf(flow, results);
      if (!made) return;
      timer = setTimeout(() => {
        mostSentBack(flow, results);
        remember(key, made);
        setTick(n => n + 1);
      }, 0);
    };
    timer = setTimeout(step, 0);
    return () => clearTimeout(timer);
  }, [flow, key, current]);
  const done = current ?? last;
  return { done, working: current === undefined && flow.volume !== undefined };
}

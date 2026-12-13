import { useEffect, useMemo, useRef, useState } from 'react';
import type { Flow } from '../engine/flow.ts';
import { type SimResult, simulate } from '../engine/simulate.ts';
import { mostSentBack } from './simBack.ts';
import { type Done, doneOf, RUNS } from './simDone.ts';

// Makes the runs of flows for the page without holding it up. Runs go a few at a time for about this long, and the page is
// free between each lot. The flows go one after another, the first first, and each is shown as soon as it is ready. They stop
// when the page that asked for them goes (the tab is closed or the flows change). What was finished stays for the same flow,
// so coming back is at once and adding a flow to those being run does not run the others again, and the last result of a
// column is given until its new one is ready.
const SLICE_MS = 12;
// The results of flows are kept while they come to no more than this many made cases, the oldest let go first, but never one the
// page is showing. A result of 150 cases is some 10 MB and one of 1,500 some 60, so it is the cases that are counted.
const KEPT_CASES = 2500;
const casesIn = (done: Done): number => done.results[0]?.cases.length ?? 0;
const cache = new Map<string, Done>();
// the runs of the flow that was being worked on when the flows changed, so that it carries on where it was
let unfinished: { key: string; results: SimResult[] } | undefined;

const keys = new WeakMap<Flow, string>();
function keyOf(flow: Flow): string {
  const known = keys.get(flow);
  if (known !== undefined) return known;
  const key = JSON.stringify(flow);
  keys.set(flow, key);
  return key;
}

function remember(key: string, done: Done, showing: ReadonlySet<string>) {
  cache.delete(key);
  cache.set(key, done);
  let held = [...cache.values()].reduce((sum, d) => sum + casesIn(d), 0);
  for (const [old, its] of [...cache]) {
    if (held <= KEPT_CASES) break;
    if (showing.has(old)) continue;
    cache.delete(old);
    held -= casesIn(its);
  }
}

/** A flow to run, and what tells it from the others when its content changes: the last result under the same `id` is given
 *  until the new one is ready. */
export type Wanted = { id: string; flow: Flow };

export type Sim = { done: Done | undefined; working: boolean };

/** The result for each of `wanted`, in order, and whether it is still being worked out; `done` is the last result there was for
 *  the same id while the new one is, and none before the first. A flow with no volume has nothing to run. The array is
 *  worked on again only when it is a new one, so give the same one while nothing changed. */
export function useSimulations(wanted: Wanted[]): Sim[] {
  const [, setTick] = useState(0);
  const last = useRef(new Map<string, Done>());
  useEffect(() => {
    const showing = new Set(wanted.map(w => keyOf(w.flow)));
    const todo = wanted.filter(w => w.flow.volume !== undefined && !cache.has(keyOf(w.flow)));
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const next = () => {
      const w = todo.shift();
      if (!w || stopped) return;
      const key = keyOf(w.flow);
      if (cache.has(key)) return next();
      const results = unfinished?.key === key ? unfinished.results : [];
      unfinished = { key, results };
      const step = () => {
        const begun = performance.now();
        do results.push(simulate(w.flow, results.length));
        while (results.length < RUNS && performance.now() - begun < SLICE_MS);
        timer = setTimeout(results.length < RUNS ? step : combine, 0);
      };
      // what they say together and the slowest of the figures, each in a turn of its own so that none holds the page up long
      const combine = () => {
        const made = doneOf(w.flow, results);
        if (!made) return next();
        timer = setTimeout(() => {
          mostSentBack(w.flow, results);
          remember(key, made, showing);
          unfinished = undefined;
          setTick(n => n + 1);
          next();
        }, 0);
      };
      timer = setTimeout(step, 0);
    };
    next();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [wanted]);
  const got = wanted.map((w): Sim => {
    const current = cache.get(keyOf(w.flow));
    return { done: current ?? last.current.get(w.id), working: current === undefined && w.flow.volume !== undefined };
  });
  useEffect(() => {
    const ids = new Set(wanted.map(w => w.id));
    for (const id of last.current.keys()) if (!ids.has(id)) last.current.delete(id);
    for (const w of wanted) {
      const done = cache.get(keyOf(w.flow));
      if (done) last.current.set(w.id, done);
    }
  });
  return got;
}

/** The result for `flow` and whether it is still being worked out; `done` is the last result there was while the new one is,
 *  and none before the first. A flow with no volume has nothing to run. */
export function useSimulation(flow: Flow): Sim {
  const wanted = useMemo(() => [{ id: 'flow', flow }], [flow]);
  return useSimulations(wanted)[0] ?? { done: undefined, working: false };
}

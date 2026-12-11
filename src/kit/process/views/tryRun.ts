import type { Flow } from '../engine/flow.ts';
import { type Outcome, runCase } from '../engine/run.ts';
import { type CaseChange, compareRuns, newBreaks } from '../engine/score.ts';
import { applyTries, type Try, tryText } from '../engine/tries.ts';

// What the person is trying on the process, and what it does to the cases, as pure functions so Node can test them. A try
// is the engine's (tries.ts) with what only the panel knows of it. The flow with no tries is the one every try is compared
// with, run on the same cases.

// `key` tells a try apart as others come and go; `withRule` is the person's answer when it goes against a rule on the
// board: change the rule too, which the part that puts tries on the board reads
export type Tried = { key: number; try: Try; withRule: boolean };

export type Run = { flow: Flow; runs: Outcome[] };

// a try in words, as the flow the ones before it made has it, and why it did nothing when it did nothing
export type Entry = { tried: Tried; what: string; was: string; why: string | undefined };

// a try that makes cases break a rule they did not, and those rules' words
type Conflict = { entry: number; rules: string[] };

export type Trial = { before: Run; after: Run; entries: Entry[]; changes: CaseChange[]; conflicts: Conflict[] };

export const runAll = (flow: Flow): Run => ({ flow, runs: flow.cases.map(k => runCase(flow, k)) });

// the rules each case breaks that it did not break before, once `left` of the tries are made
const newWithout = (before: Run, tried: Tried[], left: number): string[] => {
  const after = runAll(
    applyTries(
      before.flow,
      tried.filter((_, i) => i !== left).map(t => t.try),
    ).flow,
  );
  return newBreaks(compareRuns(before, after));
};

// The latest try without which the rule is not new, which is the one that brought it. When no try alone does (two each bring
// it) it is the last, the one the person did just now.
function brought(before: Run, tried: Tried[], rule: string, without: Map<number, string[]>): number {
  for (let i = tried.length - 1; i >= 0; i--) {
    const rest = without.get(i) ?? newWithout(before, tried, i);
    without.set(i, rest);
    if (!rest.includes(rule)) return i;
  }
  return tried.length - 1;
}

// Each try that brought a rule broken in a case that did not break it before, with those rules, the tries the person has
// said go with a change of the rule left out.
function conflictsOf(before: Run, tried: Tried[], changes: CaseChange[]): Conflict[] {
  const without = new Map<number, string[]>();
  const found = new Map<number, string[]>();
  for (const rule of newBreaks(changes)) {
    const i = brought(before, tried, rule, without);
    const text = before.flow.rules.find(r => r.id === rule)?.text ?? rule;
    found.set(i, [...(found.get(i) ?? []), text]);
  }
  return [...found]
    .toSorted(([a], [b]) => a - b)
    .filter(([i]) => tried[i]?.withRule === false)
    .map(([entry, rules]) => ({ entry, rules }));
}

// The tries made one after another on the flow with none, the cases run on both, and what changed for each. With no tries
// the flow after is the one before, so nothing is run again.
export function tryOut(before: Run, tried: Tried[]): Trial {
  const entries: Entry[] = [];
  let flow = before.flow;
  for (const t of tried) {
    const made = applyTries(flow, [t.try]);
    entries.push({ tried: t, ...tryText(t.try, flow), why: made.ignored[0]?.why });
    flow = made.flow;
  }
  const after = flow === before.flow ? before : runAll(flow);
  const changes = compareRuns(before, after);
  return { before, after, entries, changes, conflicts: conflictsOf(before, tried, changes) };
}

// what the views are given while the person is trying changes: the result, and the ways to change what is tried
export type Trying = {
  trial: Trial;
  add: (t: Try) => void;
  undo: (key: number) => void;
  withRule: (key: number) => void;
};

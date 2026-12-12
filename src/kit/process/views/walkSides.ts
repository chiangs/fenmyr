import type { Case, Flow, Hours } from '../engine/flow.ts';
import { act, advance, CARRY_ON, type State, start } from '../engine/run.ts';
import { placeLike } from './compareWords.ts';
import { groupsOf } from './walkWords.ts';

// What Walk through keeps to show one case in two versions of the process at the same moment: what the person did, as steps that
// any version can take again, and where the people stand so that both versions draw each in the same place. Pure, so Node
// can read it without drawing anything.

/** A step the person took in a walk: let time pass until an hour, made the choice that finishes a step, or carried on, which
 *  finishes it without taking an optional path. */
export type Op =
  | { kind: 'to'; at: Hours }
  | { kind: 'act'; step: string; choice: string }
  | { kind: 'carry'; step: string };

const apply = (s: State, op: Op): State => {
  switch (op.kind) {
    case 'to':
      return advance(s, op.at);
    case 'act':
      return act(s, op.step, op.choice);
    case 'carry':
      return act(s, op.step, CARRY_ON);
    default: {
      const unhandled: never = op;
      return unhandled;
    }
  }
};

/** The case after those steps, in this version. A choice, or carrying on, for a step this version isn't running at that
 *  moment changes nothing, as it is when the person asks for a step that isn't there. */
export const replay = (flow: Flow, kase: Case, ops: Op[]): State => ops.reduce(apply, start(flow, kase));

/** A group of people under one heading, or none, by id. */
export type Slot = { heading?: string; ids: string[] };

/** The people in the groups of the earlier version, in its order, with those only the later one has after them, under its
 *  headings. Without an earlier version, the later one's own groups. */
export function layoutOf(was: Flow | undefined, now: Flow): Slot[] {
  const slots: Slot[] = [];
  const seen = new Set<string>();
  for (const flow of was ? [was, now] : [now])
    for (const g of groupsOf(flow)) {
      const ids = g.people.map(p => p.id).filter(id => !seen.has(id));
      for (const id of ids) seen.add(id);
      const slot = slots.find(x => x.heading === g.heading);
      if (ids.length === 0) continue;
      if (slot) slot.ids.push(...ids);
      else slots.push({ ...(g.heading === undefined ? {} : { heading: g.heading }), ids });
    }
  return slots;
}

/** One case to pick in the walk, and how the later version stands to the earlier. */
export type Choice = { id: string; name: string; mark: 'kept' | 'new' | 'gone' };

/** The cases to pick from: the later version's, or with an earlier one to compare with, its cases in its order, the later
 *  one's new cases after them and any it dropped marked. */
export function choicesOf(now: Flow, was: Flow | undefined): Choice[] {
  const named = (flow: Flow, id: string) => flow.cases.find(k => k.id === id)?.name ?? id;
  if (!was) return now.cases.map(k => ({ id: k.id, name: k.name, mark: 'kept' }));
  return placeLike(
    was.cases.map(k => k.id),
    now.cases.map(k => k.id),
  ).map(p => ({ id: p.id, name: named(p.mark === 'gone' ? was : now, p.id), mark: p.mark }));
}

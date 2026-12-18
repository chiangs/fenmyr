import type { Flow } from './flow.ts';
import type { State } from './run.ts';

// Which steps a step can lead to, by the flow's moves alone: any path of one move or more, whatever the moves' conditions
// and choices. A step that is part of a loop reaches itself.
const table = new WeakMap<Flow, Map<string, Set<string>>>();

export function reaches(flow: Flow, from: string, to: string): boolean {
  let t = table.get(flow);
  if (!t) {
    t = build(flow);
    table.set(flow, t);
  }
  return t.get(from)?.has(to) ?? false;
}

function build(flow: Flow): Map<string, Set<string>> {
  const next = new Map<string, string[]>();
  for (const m of flow.moves) next.set(m.from, [...(next.get(m.from) ?? []), ...m.to]);
  return new Map(
    flow.steps.map(s => {
      const seen = new Set<string>();
      const todo = [...(next.get(s.id) ?? [])];
      for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
        if (seen.has(id)) continue;
        seen.add(id);
        todo.push(...(next.get(id) ?? []));
      }
      return [s.id, seen];
    }),
  );
}

// Whether a case can finish at all: the first step, where every case starts, has a path of moves to some end, whatever
// the moves' conditions and choices. A step with no way on is fine when another branch reaches an end. A flow with no
// steps has nothing to finish.
export function canFinish(flow: Flow): boolean {
  const first = flow.steps[0];
  return !first || flow.ends.some(e => reaches(flow, first.id, e.id));
}

/** What a held step (`join`) waits for: the active steps, other than it, that can still reach it along the moves, each once
 *  in the order they were reached. The engine lets it go when there are none, and Walk through names them. */
export const heldFor = (s: Pick<State, 'flow' | 'active'>, step: string): string[] => [
  ...new Set(s.active.flatMap(x => (x.step !== step && reaches(s.flow, x.step, step) ? [x.step] : []))),
];

import type { Flow } from './flow.ts';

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

import type { Flow, Move } from './flow.ts';
import { reaches } from './reach.ts';
import { stepName } from './words.ts';

// Starting a step as soon as an earlier one is done, which the `sooner` try (tries.ts) makes and the hold-ups (time.ts) look
// for. Pure, and never changes the flow it is given.

const unique = (ids: string[]): string[] => [...new Set(ids)];

// The moves out of `after` that can lead to `step`, but not the ones that lead back to `after`: where the step also starts.
export const startedBy = (flow: Flow, step: string, after: string): Move[] =>
  flow.moves.filter(
    m =>
      m.from === after &&
      m.to.some(to => to === step || reaches(flow, to, step)) &&
      !m.to.some(to => reaches(flow, to, after)),
  );

// The flow in which `step` starts as soon as `after` is done, alongside what already follows `after`: every move that went
// into the step goes where the step's one way out goes, each move that starts it goes to it as well, and what the step leads
// to waits for it. Or why it can't be done, as a try says it ("it ...").
export function soonerFlow(flow: Flow, step: string, after: string): Flow | string {
  for (const id of [step, after]) if (!flow.steps.some(s => s.id === id)) return `names no step ${id}`;
  if (flow.steps[0]?.id === step) return 'is where every case starts';
  if (step === after) return 'can’t start after itself';
  const starts = startedBy(flow, step, after);
  if (!reaches(flow, after, step) || reaches(flow, step, after) || starts.length === 0)
    return `does not come after ${stepName(flow, after)}`;
  const ways = flow.moves.filter(m => m.from === step);
  const [way] = ways;
  if (!way) return 'has no way on';
  if (ways.length > 1 || way.choice !== undefined || way.if !== undefined) return 'decides where the case goes next';
  const direct =
    starts.every(m => m.to.includes(step)) && flow.moves.every(m => starts.includes(m) || !m.to.includes(step));
  if (direct) return flow; // it starts right after `after` already
  const moves = flow.moves.map(m => {
    if (m === way) return m;
    if (starts.includes(m)) return { ...m, to: unique([...m.to, step]) };
    return m.to.includes(step) ? { ...m, to: unique(m.to.flatMap(to => (to === step ? way.to : [to]))) } : m;
  });
  return { ...flow, moves, steps: flow.steps.map(s => (way.to.includes(s.id) ? { ...s, join: true } : s)) };
}

// Whether a case that has done `after` goes on to `step` whatever it chooses: from `after`, no end and no step with no way
// on can be reached, by any move whatever its condition or choice, without passing `step`.
export function certain(flow: Flow, after: string, step: string): boolean {
  const seen = new Set([step]);
  const todo = [after];
  for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
    if (seen.has(id)) continue;
    seen.add(id);
    const ways = flow.moves.filter(m => m.from === id);
    if (ways.length === 0) return false;
    for (const to of ways.flatMap(m => m.to)) {
      if (!flow.steps.some(s => s.id === to)) return false;
      todo.push(to);
    }
  }
  return true;
}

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

// Whether a case that has done `after` goes on to `step` whatever it chooses: each move out of `after`, whatever its
// condition or choice, leads to `step` or to a step that goes on to it. One of the steps a move starts together is enough,
// since the case runs every branch to its end, and going round a loop is taken to end. So every step is taken to go on to
// `step` until one of its moves leads to none that does, or it has none.
export function certain(flow: Flow, after: string, step: string): boolean {
  const goesOn = new Set(flow.steps.map(s => s.id));
  for (let found = true; found; ) {
    found = false;
    for (const id of goesOn) {
      const ways = flow.moves.filter(m => m.from === id);
      if (id === step || (ways.length > 0 && ways.every(m => m.to.some(to => goesOn.has(to))))) continue;
      goesOn.delete(id);
      found = true;
    }
  }
  return goesOn.has(after);
}

import type { Flow } from '../engine/flow.ts';

// The flow's steps in order, with who does each.
export function Walk({ flow }: { flow: Flow }) {
  const nameOf = (id: string) => flow.people.find(p => p.id === id)?.name ?? id;
  const steps = flow.steps.map(s => (
    <li key={s.id} className="rounded-lg border border-neutral-200 p-3">
      {s.name} <span className="text-sm text-neutral-500">by {nameOf(s.by)}</span>
    </li>
  ));
  return <ol className="mx-auto grid w-full max-w-xl list-none gap-2 p-0">{steps}</ol>;
}

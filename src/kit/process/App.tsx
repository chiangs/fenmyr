import { parseFlow } from './engine/parse.ts';
import raw from './flow.json';

// A stand-in until the kit's own views arrive: the flow's name and its steps in order, or what is wrong with flow.json.
export function App() {
  const parsed = parseFlow(raw);
  const page = 'mx-auto grid max-w-xl content-start gap-4 p-6';
  const heading = 'text-2xl font-semibold';
  const list = 'grid gap-2';
  const row = 'rounded-lg border border-neutral-200 p-3';
  const who = 'text-sm text-neutral-500';
  const problem = 'text-sm text-red-700';
  if (parsed.kind === 'bad') {
    const title = 'flow.json has problems';
    const problems = parsed.errors.map(e => (
      <li key={e} className={problem}>
        {e}
      </li>
    ));
    return (
      <main className={page}>
        <h1 className={heading}>{title}</h1>
        <ul className={list}>{problems}</ul>
      </main>
    );
  }
  const { flow } = parsed;
  const nameOf = (id: string) => flow.people.find(p => p.id === id)?.name ?? id;
  const steps = flow.steps.map(s => (
    <li key={s.id} className={row}>
      {s.name} <span className={who}>by {nameOf(s.by)}</span>
    </li>
  ));
  return (
    <main className={page}>
      <h1 className={heading}>{flow.name}</h1>
      <ol className={list}>{steps}</ol>
    </main>
  );
}

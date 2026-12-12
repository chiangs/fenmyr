import { muted } from './look.ts';
import type { Trying } from './tryRun.ts';

// The top of the panel while an earlier version of the process is compared with: which one, and what differs in the process
// from it, a line for each part added, removed or changed. When the version Fenmyr sent doesn't read, or has no process in it
// yet, that, and nothing is compared.
export function Compared({ trying }: { trying: Trying }) {
  const { problem, trial } = trying;
  const compared = trial.compared;
  if (problem)
    return (
      <section aria-label="Compared with an earlier version" className="grid gap-1.5">
        <h2 className="m-0 text-sm font-bold">Compared with “{problem.label}”</h2>
        <p className="m-0 text-[12.5px] leading-[18px] text-red-800">That version can’t be compared: {problem.why}.</p>
        <p className={`m-0 text-xs leading-[17px] ${muted}`}>Nothing is compared until you choose another version.</p>
      </section>
    );
  if (!compared) return null;
  const lines = compared.lines.map((l, i) => <li key={`${i}:${l}`}>{l}</li>);
  return (
    <section aria-label="Compared with an earlier version" className="grid gap-1.5">
      <h2 className="m-0 text-sm font-bold">Compared with “{compared.label}”</h2>
      <span className="text-xs font-semibold text-slate-700">What changed</span>
      {lines.length > 0 ? (
        <ul className="m-0 grid list-disc gap-1 pl-4 text-[12.5px] leading-[18px]">{lines}</ul>
      ) : (
        <p className={`m-0 text-[12.5px] leading-[18px] ${muted}`}>Nothing in the process is different.</p>
      )}
    </section>
  );
}

import { button, card, muted } from './look.ts';
import type { Trying } from './tryRun.ts';
import { conflictText, scorecard } from './tryWords.ts';

// What the changes being tried do to the cases as a whole, as numbers before → after on the same cases, and each change that
// goes against a rule on the board, with the two things to do about it.
export function Scorecard({ trying }: { trying: Trying }) {
  const cards = scorecard(trying.trial).map(c => {
    const box = c.worse ? 'border-red-200 bg-red-50' : 'border-slate-300';
    const label = c.worse ? 'text-red-900' : muted;
    const now = c.worse ? 'text-red-900' : 'text-blue-900';
    // a number that did not change is said once, and one that did is before → after, breaking only before the arrow
    const value = c.changed ? (
      <span className="text-[18px] font-bold">
        <span className="whitespace-nowrap">{c.was}</span>{' '}
        <span className="whitespace-nowrap">
          → <span className={now}>{c.now}</span>
        </span>
      </span>
    ) : (
      <>
        <span className="text-[18px] font-bold">{c.now}</span>
        <span className={`text-xs ${muted}`}>as before</span>
      </>
    );
    return (
      <div key={c.label} className={`${card} ${box} grid flex-auto content-start gap-0.5`}>
        <span className={`text-xs ${label}`}>{c.label}</span>
        {value}
      </div>
    );
  });
  const conflicts = trying.trial.conflicts.flatMap(c => {
    const entry = trying.trial.entries[c.entry];
    return entry ? [{ entry, rules: c.rules }] : [];
  });
  const boxes = conflicts.map(({ entry, rules }) => (
    <section
      key={entry.tried.key}
      aria-label="A change goes against a rule"
      className="flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] leading-[19px]"
    >
      <p className="m-0 min-w-[220px] flex-1 text-red-900">{conflictText(entry, rules)}</p>
      <button type="button" onClick={() => trying.undo(entry.tried.key)} className={button}>
        Drop this change
      </button>
      <button type="button" onClick={() => trying.withRule(entry.tried.key)} className={button}>
        Change the rule too
      </button>
    </section>
  ));
  return (
    <>
      <section aria-label="What the changes do" className="flex flex-wrap gap-2.5">
        {cards}
      </section>
      {boxes}
    </>
  );
}

import { heading, muted } from './look.ts';
import type { Done } from './simDone.ts';
import { type SplitRow, splitOf, totalOf } from './simSplit.ts';

// The parts of a step's time, each with the look of its piece of a bar, in the order the time goes. Blue and orange are the pair
// checked for readers who can't tell red from green, the time paused outside its person's hours is the work's blue lighter and
// with no edge, so work, its pauses and the waiting after it read in that order, the waiting with nobody busy is the blue made
// pale with an edge of it and the wait for a day to begin the orange made pale with an edge of it, as the Time chart draws a
// pale wait, and a step that doesn't say is grey, which comes before its pause since that step is done in its person's hours
// too; the words under each bar say the same, so the colours are never all there is.
const PARTS = [
  { key: 'work', look: 'bg-[#2563eb]', name: 'Work' },
  { key: 'untold', look: 'bg-slate-400', name: 'Work not said' },
  { key: 'paused', look: 'bg-[#2563eb]/40', name: 'Paused outside working hours' },
  { key: 'line', look: 'bg-[#c2410c]', name: 'Waiting for someone free' },
  { key: 'day', look: 'border border-[#c2410c] bg-[#c2410c]/15', name: 'Waiting for the day to begin' },
  { key: 'rest', look: 'border border-[#2563eb] bg-[#2563eb]/15', name: 'Waiting, nobody busy' },
] as const;

const swatch = 'inline-block h-2.5 w-3 flex-none rounded-[3px]';

// Where a case's time goes, a row for each step with a bar of its parts on one scale and the same in words under it, for the
// cases that reach the end the figures are for (simSplit.ts). Nothing for a flow that says nothing of work.
export function SimSplit({ done, end }: { done: Done; end: string | null }) {
  const split = splitOf(done, end);
  if (!split) return null;
  const shown = PARTS.filter(p => split.rows.some(r => r[p.key] > 0));
  const legend = shown.map(p => (
    <li key={p.key} className="flex items-center gap-1.5">
      <span aria-hidden className={`${swatch} ${p.look}`} />
      {p.name}
    </li>
  ));
  const rows = split.rows.map(r => <Row key={r.step} row={r} most={split.most} />);
  return (
    <section aria-label={split.title} className="grid gap-2">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className={`${heading} mr-auto`}>{split.title}</h3>
        <ul className={`m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs ${muted}`}>{legend}</ul>
      </div>
      <p className={`m-0 text-xs ${muted}`}>{split.line}</p>
      <ul className="m-0 grid list-none gap-2 p-0">{rows}</ul>
    </section>
  );
}

function Row({ row, most }: { row: SplitRow; most: number }) {
  const total = totalOf(row);
  const width = `${most > 0 ? (total / most) * 100 : 0}%`;
  const pieces = PARTS.filter(p => row[p.key] > 0).map(p => (
    <span
      key={p.key}
      className={`h-full min-w-[2px] first:rounded-l last:rounded-r ${p.look}`}
      style={{ width: `${(row[p.key] / total) * 100}%` }}
    />
  ));
  return (
    <li className="grid gap-1 sm:grid-cols-[minmax(9rem,15rem)_minmax(0,1fr)] sm:gap-x-3">
      <span className="min-w-0 text-[13px] leading-[18px]">
        <span className="font-medium">{row.name}</span> <span className={muted}>{row.who}</span>
      </span>
      <span className="grid min-w-0 gap-1">
        <span aria-hidden className="flex h-4" style={{ width }}>
          {pieces}
        </span>
        <span className={`text-xs ${muted}`}>{row.parts}</span>
      </span>
    </li>
  );
}

import { heading, muted } from './look.ts';
import { BUSY, type BusyRow, busyOf } from './simBusy.ts';
import type { Done } from './simDone.ts';

const at = (share: number): string => `${Math.round(share * 1000) / 10}%`;

// How busy each role with people is (simBusy.ts): a line naming each one busier than BUSY, then a row for each role with a
// bar from nothing to all of their time, filled to the middle run's share, with a mark at BUSY and the range 8 in 10 runs
// fall in under it in words, laid out as the rows of where a case's time goes. Nothing when no role has people.
export function SimBusy({ done }: { done: Done }) {
  const busy = busyOf(done);
  if (!busy) return null;
  const named = busy.named.map(line => (
    <p key={line} className="m-0 text-[13px] font-semibold text-amber-900">
      {line}
    </p>
  ));
  const rows = busy.rows.map(r => <Row key={r.person} row={r} />);
  return (
    <section aria-label={busy.title} className="grid gap-2">
      <h3 className={`${heading} m-0`}>{busy.title}</h3>
      {named}
      <ul className="m-0 grid list-none gap-2 p-0">{rows}</ul>
      <p className={`m-0 text-xs ${muted}`}>{busy.line}</p>
    </section>
  );
}

function Row({ row }: { row: BusyRow }) {
  const { busy } = row;
  const fill = row.over ? 'bg-amber-500' : 'bg-[#2563eb]';
  return (
    <li className="grid gap-1 sm:grid-cols-[minmax(9rem,15rem)_minmax(0,1fr)] sm:gap-x-3">
      <span className="min-w-0 text-[13px] leading-[18px]">
        <span className="font-medium">{row.name}</span> <span className={muted}>{row.people}</span>
      </span>
      <span className="grid min-w-0 gap-1">
        <span aria-hidden className="relative h-3 rounded bg-slate-100">
          <span className={`absolute inset-y-0 left-0 rounded ${fill}`} style={{ width: at(busy.middle) }} />
          <span className="absolute -inset-y-0.5 w-px bg-slate-900" style={{ left: at(BUSY) }} />
        </span>
        <span className={`text-xs ${muted}`}>Busy {row.range} of the time</span>
      </span>
    </li>
  );
}

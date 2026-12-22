import type { Try } from '../engine/tries.ts';
import { button, heading, muted } from './look.ts';
import { BUSY, type BusyRow, busyOf } from './simBusy.ts';
import type { Done } from './simDone.ts';

const at = (share: number): string => `${Math.round(share * 1000) / 10}%`;

// How busy each role with a limit is (simBusy.ts): a line naming each one cases wait for, then a row for each role with a bar
// from nothing to all of what it can take, filled to the middle run's share, amber when cases wait for the role, with a
// reference mark at BUSY and the range 8 in 10 runs fall in under it in words, laid out as the rows of where a case's time
// goes, and for a role with people a button that tries it with one person more. Nothing when no role has a limit.
export function SimBusy({ done, onTry }: { done: Done; onTry: (t: Try) => void }) {
  const busy = busyOf(done);
  if (!busy) return null;
  const named = busy.named.map(line => (
    <p key={line} className="m-0 text-[13px] font-semibold text-amber-900">
      {line}
    </p>
  ));
  const rows = busy.rows.map(r => <Row key={r.person} row={r} onTry={onTry} />);
  return (
    <section aria-label={busy.title} className="grid gap-2">
      <h3 className={`${heading} m-0`}>{busy.title}</h3>
      {named}
      <ul className="m-0 grid list-none gap-2 p-0">{rows}</ul>
      <p className={`m-0 text-xs ${muted}`}>{busy.line}</p>
    </section>
  );
}

function Row({ row, onTry }: { row: BusyRow; onTry: (t: Try) => void }) {
  const { busy } = row;
  const more: Try | undefined =
    row.kind === 'people'
      ? { kind: 'limit', person: row.person, limit: { kind: 'people', count: row.count + 1 } }
      : undefined;
  const fill = row.named ? 'bg-amber-500' : 'bg-[#2563eb]';
  return (
    <li className="grid gap-1 sm:grid-cols-[minmax(9rem,15rem)_minmax(0,1fr)_auto] sm:items-start sm:gap-x-3">
      <span className="min-w-0 text-[13px] leading-[18px]">
        <span className="font-medium">{row.name}</span> <span className={muted}>{row.limit}</span>
      </span>
      <span className="grid min-w-0 gap-1">
        <span aria-hidden className="relative h-3 rounded bg-slate-100">
          <span className={`absolute inset-y-0 left-0 rounded ${fill}`} style={{ width: at(busy.middle) }} />
          <span className="absolute -inset-y-0.5 w-px bg-slate-900" style={{ left: at(BUSY) }} />
        </span>
        <span className={`text-xs ${muted}`}>{row.said}</span>
      </span>
      {more && (
        <button
          type="button"
          aria-label={`Add a person: ${row.name}`}
          onClick={() => onTry(more)}
          className={`${button} justify-self-start`}
        >
          Add a person
        </button>
      )}
    </li>
  );
}

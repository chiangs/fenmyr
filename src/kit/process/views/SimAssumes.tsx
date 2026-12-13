import type { Ref } from 'react';
import type { Flow } from '../engine/flow.ts';
import { muted } from './look.ts';
import { assumedOf } from './simAssume.ts';

// What Simulate assumes: each number the runs are made from with its value in words and where it came from, a number nobody
// said marked as a guess with why, and who has no limit in one line at the end. It is the column beside Simulate, which the
// line about guesses takes the keyboard to. Read only here.
export function SimAssumes({ flow, ref }: { flow: Flow; ref?: Ref<HTMLElement> }) {
  const { top, rows, nolimit } = assumedOf(flow);
  const items = rows.map((r, i) => (
    <li key={`${i}:${r.label}`} className="grid gap-0.5 border-t border-slate-200 py-2 first:border-t-0">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 flex-1 text-[13px] leading-[18px]">{r.label}</span>
        <span className="flex max-w-[65%] flex-wrap items-center justify-end gap-1.5">
          {r.guess && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
              Guess
            </span>
          )}
          <span className="rounded-xl border border-slate-300 bg-white px-2 py-0.5 text-right text-[12px] font-semibold">
            {r.value}
          </span>
        </span>
      </div>
      <span className={`text-xs ${muted}`}>{r.where}</span>
    </li>
  ));
  return (
    <aside
      id="assumes"
      ref={ref}
      tabIndex={-1}
      aria-label="What this assumes"
      className="w-full flex-none border-t border-slate-300 bg-slate-50 outline-none min-[880px]:w-[300px] min-[880px]:border-l min-[880px]:border-t-0"
    >
      <div className="grid content-start gap-2 p-4">
        <h2 className="m-0 text-sm font-bold">What this assumes</h2>
        <p className={`m-0 text-xs ${muted}`}>
          {rows.length > 0 ? top : 'There is nothing to assume until it knows how many come in.'}
        </p>
        <ul className="m-0 grid list-none p-0">{items}</ul>
        {nolimit && <p className={`m-0 border-t border-slate-200 pt-2 text-xs ${muted}`}>{nolimit}</p>}
      </div>
    </aside>
  );
}

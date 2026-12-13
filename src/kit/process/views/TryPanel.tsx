import { type Ref, useMemo, useState } from 'react';
import { Compared } from './Compared.tsx';
import { button, caption, card, muted, primary } from './look.ts';
import { KINDS, type Kind, possible, TryForm } from './TryForms.tsx';
import { putOnBoard } from './tryBoard.ts';
import type { Entry, Trying } from './tryRun.ts';

// The column beside Cases, Time, Roles and Simulate: the changes being tried, each with Undo, ten ways to try another, and the form of the one
// being added. Nothing here is saved: a reload drops what is tried.
// On Simulate the note that a change shows only there is left out, since it is there.
// With nothing listed it has a Close, which the changes being tried and an earlier version being compared with take away,
// so it can't close on them.
export function TryPanel(props: { trying: Trying; close: () => void; ref: Ref<HTMLElement>; onSimulate: boolean }) {
  const { trying, close, ref, onSimulate } = props;
  const [open, setOpen] = useState<Kind | null>(null);
  const { trial } = trying;
  const flow = trial.after.flow;
  const tries = trial.entries.map(e => (
    <Tried key={e.tried.key} entry={e} undo={() => trying.undo(e.tried.key)} onSimulate={onSimulate} />
  ));
  // what the flow has to pick from only changes when a change is tried, not as the person types
  const can = useMemo(() => new Set(KINDS.filter(k => possible(flow, k.kind)).map(k => k.kind)), [flow]);
  const kinds = KINDS.map(k => (
    <button
      key={k.kind}
      type="button"
      aria-expanded={open === k.kind}
      disabled={!can.has(k.kind)}
      onClick={() => setOpen(open === k.kind ? null : k.kind)}
      className={`${button} !px-2.5 !py-1 text-[12.5px] disabled:cursor-default disabled:opacity-40`}
    >
      {k.label}
    </button>
  ));
  const form = open && (
    <TryForm
      key={open}
      kind={open}
      flow={flow}
      add={t => {
        trying.add(t);
        setOpen(null);
      }}
      cancel={() => setOpen(null)}
    />
  );
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label="Try a change"
      className="w-[280px] max-w-full flex-none border-l border-slate-300 bg-slate-50 outline-none"
    >
      <div className="sticky top-0 grid max-h-screen content-start gap-3 overflow-y-auto p-4">
        <Compared trying={trying} />
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-sm font-bold">Changes you’re trying</h2>
          {tries.length === 0 && !trial.compared && !trying.problem && (
            <button
              type="button"
              onClick={close}
              className={`-m-1 cursor-pointer border-0 bg-transparent p-1 text-xs hover:underline ${muted}`}
            >
              Close
            </button>
          )}
        </div>
        {tries.length > 0 ? (
          <ol className="m-0 grid list-none gap-2 p-0">{tries}</ol>
        ) : (
          <p className={`m-0 text-[12.5px] leading-[18px] ${muted}`}>
            None yet. Pick one below and see what it does, before and after.
          </p>
        )}
        {tries.length > 0 && (
          <button
            type="button"
            disabled={trial.entries.every(e => e.why !== undefined)}
            onClick={() => putOnBoard(trial)}
            className={primary}
          >
            Put these on the board
          </button>
        )}
        <div className="grid gap-1.5">
          <span className={caption}>Try another</span>
          <div className="flex flex-wrap gap-1.5">{kinds}</div>
        </div>
        {form}
        <p className={`m-0 text-xs leading-[17px] ${muted}`}>
          Changes here run at once, with no build. The board stays as it is until you put them on it.
        </p>
      </div>
    </aside>
  );
}

function Tried({ entry, undo, onSimulate }: { entry: Entry; undo: () => void; onSimulate: boolean }) {
  const { tried, what, was, note, why } = entry;
  const left = why !== undefined;
  const look = left ? 'border-slate-300 bg-slate-100' : 'border-blue-200 bg-white';
  return (
    <li className={`${card} ${look} grid gap-1.5 text-[12.5px] leading-[18px]`}>
      <span className="flex items-start justify-between gap-2">
        <b className={`font-semibold ${left ? 'text-slate-600' : ''}`}>{what}</b>
        <button
          type="button"
          aria-label={`Undo ${what}`}
          onClick={undo}
          className={`cursor-pointer border-0 bg-transparent p-0 text-xs hover:underline ${muted}`}
        >
          Undo
        </button>
      </span>
      {!left && was !== '' && <span className={muted}>{was}</span>}
      {!left && !onSimulate && note !== undefined && <span className={`text-xs leading-[17px] ${muted}`}>{note}</span>}
      {left && <span className="text-orange-800">Left out: it {why}</span>}
      {tried.withRule && <span className="font-semibold text-blue-900">and change the rule</span>}
    </li>
  );
}

import { useId, useMemo, useState } from 'react';
import { button, heading, muted } from './look.ts';
import type { Done } from './simDone.ts';
import { middleOf, type RuleRow, ruleRows, shownCase } from './simRules.ts';

// The rules a made case broke and the cases that reach no end, in the middle run, each with one such case to open in place.
// Nothing at all when there are none.
export function SimRules({ done }: { done: Done }) {
  const rows = useMemo(() => ruleRows(done), [done]);
  const [open, setOpen] = useState<string | null>(null);
  if (rows.length === 0) return null;
  const items = rows.map(r => (
    <Row key={r.id} done={done} row={r} open={open === r.id} toggle={() => setOpen(open === r.id ? null : r.id)} />
  ));
  return (
    <section aria-label="Rules" className="grid gap-2">
      <h3 className={heading}>Rules</h3>
      <ul className="m-0 grid list-none gap-2 p-0">{items}</ul>
    </section>
  );
}

function Row(props: { done: Done; row: RuleRow; open: boolean; toggle: () => void }) {
  const { done, row, open, toggle } = props;
  const panel = useId();
  const shown = useMemo(
    () => (open ? shownCase(done.flow, middleOf(done), row.first) : undefined),
    [open, done, row.first],
  );
  const steps = shown?.steps.map((s, i) => (
    <li key={`${i}:${s.text}`} className={s.broke ? 'font-semibold text-red-800' : ''}>
      {s.text}
      {s.when && <span className={`font-normal ${muted}`}>, {s.when}</span>}
    </li>
  ));
  return (
    <li className="grid gap-1.5 rounded-[10px] border border-slate-300 p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="mr-auto text-[13px]">{row.words}</span>
        <button type="button" aria-expanded={open} aria-controls={panel} onClick={toggle} className={button}>
          {open ? 'Hide it' : 'Show one'}
        </button>
      </div>
      <div id={panel} hidden={!open} className="grid gap-1 text-[13px]">
        {shown && (
          <>
            <p className="m-0 font-semibold">{shown.title}</p>
            {shown.facts && <p className={`m-0 ${muted}`}>{shown.facts}</p>}
            <ol className="m-0 grid list-decimal gap-0.5 pl-5">{steps}</ol>
          </>
        )}
      </div>
    </li>
  );
}

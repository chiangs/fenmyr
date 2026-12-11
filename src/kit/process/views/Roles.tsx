import type { Flow } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import { type Place, placeLike } from './compareWords.ts';
import { card, heading, muted, rowHead, table, tableBox, td, th } from './look.ts';
import { checkLines, type Line, type RoleRow, roleRows } from './roleWords.ts';
import type { Trying } from './tryRun.ts';
import { roleWas } from './tryWords.ts';

// With an earlier version to compare with the people keep its order, so only what changed moves: the people it had, then the
// ones only this one has, and a person this one has dropped stays where they were, from the earlier run.
function listed(flow: Flow, runs: Outcome[], trying: Trying | undefined): (RoleRow & { mark: Place['mark'] })[] {
  const now = roleRows(flow, runs);
  const earlier = trying?.trial.compared ? trying.trial.before : undefined;
  if (!earlier) return now.map(r => ({ ...r, mark: 'kept' }));
  const gone = roleRows(earlier.flow, earlier.runs);
  return placeLike(
    earlier.flow.people.map(p => p.id),
    flow.people.map(p => p.id),
  ).flatMap(p => {
    const row = (p.mark === 'gone' ? gone : now).find(r => r.id === p.id);
    return row ? [{ ...row, mark: p.mark }] : [];
  });
}

// What the process gets wrong by its shape, and who carries what over the cases that ran. While the person is trying changes
// (`trying`) the flow and runs are with them, and a cell that they changed has what it said before struck beside it.
export function Roles({ flow, runs, trying }: { flow: Flow; runs: Outcome[]; trying?: Trying }) {
  const was = trying && roleWas(trying.trial);
  const lines = checkLines(flow).map((l, i) => <Check key={`${i}:${l.title}`} line={l} />);
  const rows = listed(flow, runs, trying).map(r => {
    const old = was?.get(r.id) ?? {};
    if (r.mark === 'gone')
      return (
        <tr key={r.id} className="text-slate-500">
          <th scope="row" className={rowHead}>
            <s>
              {r.who}
              <span className="sr-only"> (not in this version)</span>
            </s>
          </th>
          {[r.steps, r.decides, r.authority, r.handsOff, r.time, r.told].map((t, i) => (
            <td key={`${i}:${t}`} className={td}>
              <s>{t === '' ? 'None' : t}</s>
            </td>
          ))}
        </tr>
      );
    const cell = (text: string, before?: string) => {
      const now = text === '' ? <span className={muted}>None</span> : text;
      if (before === undefined) return now;
      return (
        <>
          <s className={`inline-block align-top ${muted}`}>{before === '' ? 'None' : before}</s>{' '}
          <b className="inline-block align-top text-blue-900">{now}</b>
        </>
      );
    };
    return (
      <tr key={r.id} className={r.mark === 'new' ? 'bg-blue-50' : ''}>
        <th scope="row" className={rowHead}>
          {r.who}
          {r.mark === 'new' && (
            <>
              {' '}
              <span className="rounded bg-blue-100 px-1 text-[11px] text-blue-900">new</span>
            </>
          )}
        </th>
        <td className={td}>{cell(r.steps, old.steps)}</td>
        <td className={td}>{cell(r.decides, old.decides)}</td>
        <td className={td}>{cell(r.authority, old.authority)}</td>
        <td className={td}>{cell(r.handsOff, old.handsOff)}</td>
        <td className={td}>{cell(r.time, old.time)}</td>
        <td className={td}>{cell(r.told, old.told)}</td>
      </tr>
    );
  });
  const count = `From the ${runs.length} ${runs.length === 1 ? 'case' : 'cases'} in Cases`;
  return (
    <>
      <section className="grid gap-2">
        <h2 className={heading}>Checks</h2>
        <ul className="m-0 grid list-none grid-cols-1 gap-2.5 p-0 md:grid-cols-2 xl:grid-cols-3">{lines}</ul>
      </section>
      <section className="grid gap-2">
        <div className="flex items-baseline gap-3">
          <h2 className={heading}>Who does what</h2>
          <span className={`text-xs ${muted}`}>{count}</span>
        </div>
        <div className={tableBox}>
          <table className={table}>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Person
                </th>
                <th scope="col" className={th}>
                  Steps
                </th>
                <th scope="col" className={th}>
                  Decides
                </th>
                <th scope="col" className={th}>
                  Authority
                </th>
                <th scope="col" className={th}>
                  Hands off
                </th>
                <th scope="col" className={th}>
                  Time per case
                </th>
                <th scope="col" className={th}>
                  Messages per case
                </th>
              </tr>
            </thead>
            <tbody>{rows}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Check({ line }: { line: Line }) {
  const box = line.ok ? 'border-slate-300' : 'border-red-200 bg-red-50';
  const title = line.ok ? 'font-semibold' : 'font-semibold text-red-900';
  return (
    <li className={`${card} ${box} flex gap-2.5 text-[13px] leading-[19px]`}>
      {line.ok ? <Tick /> : <Warning />}
      <span>
        <b className={title}>{line.title}</b>
        <br />
        {line.detail}
      </span>
    </li>
  );
}

const icon = 'mt-px h-[18px] w-[18px] flex-none fill-none stroke-[2.2] [stroke-linecap:round] [stroke-linejoin:round]';

function Warning() {
  return (
    <svg role="img" aria-label="Problem" viewBox="0 0 24 24" className={`${icon} stroke-red-700`}>
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v5M12 18h.01" />
    </svg>
  );
}

function Tick() {
  return (
    <svg role="img" aria-label="Passes" viewBox="0 0 24 24" className={`${icon} stroke-green-700`}>
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

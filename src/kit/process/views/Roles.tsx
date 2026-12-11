import type { Flow } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import { card, heading, muted, rowHead, table, tableBox, td, th } from './look.ts';
import { checkLines, type Line, roleRows } from './roleWords.ts';

// What the process gets wrong by its shape, and who carries what over the cases that ran.
export function Roles({ flow, runs }: { flow: Flow; runs: Outcome[] }) {
  const lines = checkLines(flow).map((l, i) => <Check key={`${i}:${l.title}`} line={l} />);
  const rows = roleRows(flow, runs).map(r => {
    const cell = (text: string) => (text === '' ? <span className={muted}>None</span> : text);
    return (
      <tr key={r.id}>
        <th scope="row" className={rowHead}>
          {r.who}
        </th>
        <td className={td}>{cell(r.steps)}</td>
        <td className={td}>{cell(r.decides)}</td>
        <td className={td}>{cell(r.authority)}</td>
        <td className={td}>{cell(r.handsOff)}</td>
        <td className={td}>{cell(r.time)}</td>
        <td className={td}>{r.told}</td>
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

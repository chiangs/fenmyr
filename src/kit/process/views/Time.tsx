import { useId, useMemo, useState } from 'react';
import type { Flow } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import { holdups } from '../engine/time.ts';
import { againstOf } from './againstWords.ts';
import { whyBack } from './backWords.ts';
import { CasesAgainst } from './CasesAgainst.tsx';
import { caption, heading, input, muted, rowHead, table, tableBox, td, th } from './look.ts';
import { Planned } from './Planned.tsx';
import { type Aim, Timeline } from './Timeline.tsx';
import { standing, tableLine, targetLabel, targetLine } from './targetWords.ts';
import { caseTime, longestCase, type Saving } from './timeWords.ts';
import type { Trying } from './tryRun.ts';

// Where one case's time went and what would save the most of it, which is each hold-up run again without it (engine/time.ts).
// It opens on the case that takes longest. While the person is trying changes or comparing with an earlier version
// (`trying`) the flow and runs are with them, and the total says what the case took before. With a target or an actual it
// sets the case against them, and Planned against actual is where the person says both.
export function Time({ flow, runs, trying }: { flow: Flow; runs: Outcome[]; trying?: Trying }) {
  const [picked, setPicked] = useState<string | null>(null);
  const picker = useId();
  const id = flow.cases.some(k => k.id === picked) ? picked : longestCase(flow, runs);
  const at = flow.cases.findIndex(k => k.id === id);
  const kase = flow.cases[at];
  const run = runs[at];
  const earlier = trying?.trial.before;
  const was = earlier?.runs[earlier.flow.cases.findIndex(k => k.id === id)];
  const time = useMemo(() => kase && run && caseTime(flow, kase, run, was), [flow, kase, run, was]);
  const why = useMemo(() => kase && whyBack(flow, holdups(flow, kase)), [flow, kase]);
  if (!kase || !run || !time) return <p className={`m-0 ${muted}`}>This process has no cases yet.</p>;

  const { target } = flow;
  const now = target && standing(target.hours, run);
  const before = target && was ? standing(target.hours, was) : undefined;
  const aim: Aim | undefined =
    target && now
      ? { hours: target.hours, label: targetLabel(target), table: tableLine(target, time.hours, now) }
      : undefined;
  const against = againstOf(flow, runs, kase.id);

  const options = flow.cases.map(k => (
    <option key={k.id} value={k.id}>
      {k.name}
    </option>
  ));
  const rows = time.savings.map((s, i) => <Row key={`${i}:${s.what}`} saving={s} />);
  return (
    <>
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={picker} className={caption}>
            Case
          </label>
          <select id={picker} value={kase.id} onChange={e => setPicked(e.target.value)} className={input}>
            {options}
          </select>
        </div>
        <h2 className="m-0 text-xl font-bold leading-7">{time.headline}</h2>
        <p className={`m-0 text-[13px] ${muted}`}>{time.took}</p>
        {target && now && (
          <p className={`m-0 text-[13px] font-semibold ${now.kind === 'met' ? 'text-green-700' : 'text-red-700'}`}>
            {targetLine(target, now, before)}
          </p>
        )}
      </div>
      {against && <CasesAgainst against={against} />}
      <Timeline time={time} aim={aim} why={why} />
      {rows.length > 0 && (
        <section className="grid gap-2">
          <h3 className={heading}>What would save the most</h3>
          <div className={tableBox}>
            <table className={table}>
              <thead>
                <tr>
                  <th scope="col" className={th}>
                    What held it up
                  </th>
                  <th scope="col" className={th}>
                    What happened
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Without it
                  </th>
                </tr>
              </thead>
              <tbody>{rows}</tbody>
            </table>
          </div>
          <p className={`m-0 text-xs ${muted}`}>
            Each is worked out by running the case again without it. Savings overlap, so they don’t add up.
          </p>
        </section>
      )}
      <Planned flow={flow} plain={trying?.built ?? { flow, runs }} />
    </>
  );
}

// A later part puts a button in a last cell of each row, with a heading to match.
function Row({ saving }: { saving: Saving }) {
  return (
    <tr>
      <th scope="row" className={rowHead}>
        {saving.what}
      </th>
      <td className={`${td} text-slate-700`}>{saving.happened}</td>
      <td className={`${td} whitespace-nowrap text-right font-bold`}>{saving.saves}</td>
    </tr>
  );
}

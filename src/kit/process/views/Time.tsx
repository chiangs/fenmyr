import { useId, useMemo, useRef, useState } from 'react';
import type { Flow } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import { sentBack } from '../engine/time.ts';
import type { Try } from '../engine/tries.ts';
import { againstOf } from './againstWords.ts';
import { whyBack } from './backWords.ts';
import { CasesAgainst } from './CasesAgainst.tsx';
import { caption, input, muted } from './look.ts';
import { Planned } from './Planned.tsx';
import { Savings } from './Savings.tsx';
import { type Aim, Timeline } from './Timeline.tsx';
import { standing, tableLine, targetLabel, targetLine } from './targetWords.ts';
import { caseTime, longestCase } from './timeWords.ts';
import type { Trying } from './tryRun.ts';

// Where one case's time went and what would save the most of it, which is each hold-up run again without it (engine/time.ts).
// It opens on the case that takes longest. While the person is trying changes or comparing with an earlier version
// (`trying`) the flow and runs are with them, and the total says what the case took before. A button on a hold-up tries the
// change that takes it away (`onTry`). The row goes with it, so the keyboard goes to the headline and the new total is said
// once, with where that leaves the target. With a target or an actual it sets the case against them, and Planned against
// actual is where the person says both.
export function Time(props: { flow: Flow; runs: Outcome[]; trying?: Trying; onTry: (t: Try) => void }) {
  const { flow, runs, trying, onTry } = props;
  const [picked, setPicked] = useState<string | null>(null);
  const [pressed, setPressed] = useState<{ listed: number; case: string } | null>(null);
  const headline = useRef<HTMLHeadingElement>(null);
  const picker = useId();
  const id = flow.cases.some(k => k.id === picked) ? picked : longestCase(flow, runs);
  const at = flow.cases.findIndex(k => k.id === id);
  const kase = flow.cases[at];
  const run = runs[at];
  const earlier = trying?.trial.before;
  const was = earlier?.runs[earlier.flow.cases.findIndex(k => k.id === id)];
  const time = useMemo(() => kase && run && caseTime(flow, kase, run, was), [flow, kase, run, was]);
  const why = useMemo(() => run && whyBack(flow, sentBack(flow, run)), [flow, run]);
  if (!kase || !run || !time) return <p className={`m-0 ${muted}`}>This process has no cases yet.</p>;

  const { target } = flow;
  const now = target && standing(target.hours, run);
  const before = target && was ? standing(target.hours, was) : undefined;
  const aim: Aim | undefined =
    target && now
      ? { hours: target.hours, label: targetLabel(target), table: tableLine(target, time.hours, now) }
      : undefined;
  const aimed = target && now && targetLine(target, now, before);
  const against = againstOf(flow, runs, kase.id);

  const options = flow.cases.map(k => (
    <option key={k.id} value={k.id}>
      {k.name}
    </option>
  ));
  // the total, and the target when there is one, is said when a change was tried here, for this case and while the list has that many, so undoing one, or
  // picking another case, says nothing
  const listed = trying?.trial.entries.length ?? 0;
  const told =
    pressed?.listed === listed && pressed.case === kase.id ? [time.took, ...(aimed ? [aimed] : [])].join('. ') : '';
  const press = (t: Try) => {
    setPressed({ listed: listed + 1, case: kase.id });
    headline.current?.focus();
    onTry(t);
  };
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
        <h2 ref={headline} tabIndex={-1} className="m-0 w-fit rounded text-xl font-bold leading-7">
          {time.headline}
        </h2>
        <p className={`m-0 text-[13px] ${muted}`}>{time.took}</p>
        {time.working && <p className={`m-0 text-[13px] ${muted}`}>{time.working}</p>}
        {aimed && now && (
          <p className={`m-0 text-[13px] font-semibold ${now.kind === 'met' ? 'text-green-700' : 'text-red-700'}`}>
            {aimed}
          </p>
        )}
        <p role="status" className="sr-only">
          {told}
        </p>
      </div>
      {against && <CasesAgainst against={against} />}
      <Timeline time={time} aim={aim} why={why} />
      {(time.savings.length > 0 || time.taken.length > 0) && (
        <Savings savings={time.savings} taken={time.taken} onTry={press} />
      )}
      <Planned flow={flow} plain={trying?.built ?? { flow, runs }} />
    </>
  );
}

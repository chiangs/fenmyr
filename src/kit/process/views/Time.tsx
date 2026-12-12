import { useId, useMemo, useRef, useState } from 'react';
import type { Flow } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import type { Try } from '../engine/tries.ts';
import { caption, input, muted } from './look.ts';
import { Savings } from './Savings.tsx';
import { Timeline } from './Timeline.tsx';
import { caseTime, longestCase } from './timeWords.ts';
import type { Trying } from './tryRun.ts';

// Where one case's time went and what would save the most of it, which is each hold-up run again without it (engine/time.ts).
// It opens on the case that takes longest. While the person is trying changes or comparing with an earlier version
// (`trying`) the flow and runs are with them, and the total says what the case took before. A button on a hold-up tries the
// change that takes it away (`onTry`). The row goes with it, so the keyboard goes to the headline and the new total is said once.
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
  if (!kase || !time) return <p className={`m-0 ${muted}`}>This process has no cases yet.</p>;

  const options = flow.cases.map(k => (
    <option key={k.id} value={k.id}>
      {k.name}
    </option>
  ));
  // the total is said when a change was tried here, for this case and while the list has that many, so undoing one, or
  // picking another case, says nothing
  const listed = trying?.trial.entries.length ?? 0;
  const told = pressed?.listed === listed && pressed.case === kase.id ? time.took : '';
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
        <p role="status" className="sr-only">
          {told}
        </p>
      </div>
      <Timeline time={time} />
      {time.savings.length > 0 && <Savings savings={time.savings} onTry={press} />}
    </>
  );
}

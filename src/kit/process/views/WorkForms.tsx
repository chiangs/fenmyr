import { useMemo, useState } from 'react';
import type { Flow } from '../engine/flow.ts';
import { applyTries, type Try, tryText } from '../engine/tries.ts';
import { Choose, Shell, Typed } from './FormParts.tsx';
import { muted } from './look.ts';
import { CLOCK, type Scale, workScale } from './simTime.ts';
import { chosen, daysAndHours, hoursFrom, type Part, partSteps } from './tryOptions.ts';

// The two forms that set a step's work apart from its waiting: do the work faster, and wait less. Each offers the steps that
// have some of that part, says what the try does, or why it can't be, as the list will, and adds one try when it is sent.
type Props = { flow: Flow; add: (t: Try) => void; cancel: () => void };

const TITLE: Record<Part, string> = { work: 'Do the work faster', wait: 'Wait less' };
const ASK: Record<Part, string> = { work: 'Work in', wait: 'Wait after the work' };

function PartForm({ flow, add, cancel, part }: Props & { part: Part }) {
  const steps = useMemo(() => partSteps(flow, part), [flow, part]);
  const [picked, setPicked] = useState('');
  const step = chosen(picked, steps);
  // the work's days are its role's working days, and the waiting's are the clock's
  const scaleOf = (id: string): Scale => (part === 'work' ? workScale(flow, id) : CLOCK);
  const half = (id: string) => daysAndHours((steps.find(s => s.value === id)?.hours ?? 0) / 2, scaleOf(id));
  const [typed, setTyped] = useState(() => half(step));
  const hours = hoursFrom(typed.days, typed.hours, scaleOf(step));
  const t: Try | undefined = step !== '' && hours !== undefined ? { kind: part, step, hours } : undefined;
  const why = t && applyTries(flow, [t]).ignored[0]?.why;
  const words = why !== undefined ? `It ${why}.` : t ? `${tryText(t, flow).what}.` : '';
  const pick = (id: string) => {
    setPicked(id);
    setTyped(half(id));
  };
  return (
    <Shell title={TITLE[part]} ready={t !== undefined && why === undefined} send={() => t && add(t)} cancel={cancel}>
      <Choose label="Step" value={step} options={steps} set={pick} />
      <div className="grid grid-cols-2 gap-2">
        <Typed label={`${ASK[part]}, days`} value={typed.days} set={days => setTyped({ ...typed, days })} />
        <Typed label={`${ASK[part]}, hours`} value={typed.hours} set={h => setTyped({ ...typed, hours: h })} />
      </div>
      <p aria-live="polite" className={`m-0 text-[12.5px] leading-[18px] ${muted}`}>
        {words}
      </p>
    </Shell>
  );
}

export const WorkForm = (props: Props) => <PartForm {...props} part="work" />;
export const WaitForm = (props: Props) => <PartForm {...props} part="wait" />;

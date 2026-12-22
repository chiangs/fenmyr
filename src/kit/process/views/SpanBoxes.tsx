import { hourText } from '../engine/hours.ts';
import { applyTo, NumberBox } from './AssumeBoxes.tsx';
import { dayUpdate, type Edits, rangeUpdate } from './simEdits.ts';
import { hoursIn, inUnit, unitFor } from './simTime.ts';

// The boxes for a number of What this assumes that has two ends: how far a step's time varies, the quickest and the slowest
// of 8 in 10 visits, and the hours of the day a role works, or everyone with no hours of their own. Each end is typed as any
// other number is (AssumeBoxes.tsx), and both are set together, the one not typed as it was, so the pair is the person's.

const words = 'text-[12px] text-slate-700';

/** How far a step's time varies, typed in the unit the row says it in, so a range is never told in one unit and typed in
 *  another. Its boxes are a little narrower than others, so the pair and the unit fit one line of the 300 px column. */
export function RangeBoxes(props: { edits: Edits; step: string; name: string; from: number; to: number }) {
  const { edits, step, name, from, to } = props;
  const unit = unitFor(Math.round(Math.sqrt(from * to) * 1e6) / 1e6);
  // the end not typed is kept to the hour as it is, not as its box rounds it
  const [low, high] = [from / hoursIn(unit), to / hoursIn(unit)];
  const shownHigh = inUnit(to, unit);
  return (
    <>
      <span className={words}>8 in 10 visits take</span>
      <NumberBox
        label={`${name}, quickest of 8 in 10 visits`}
        shown={String(inUnit(from, unit))}
        kind="time"
        width="w-12"
        take={v => applyTo(edits, rangeUpdate(step, v, high, unit))}
      />
      <span className={words}>to</span>
      <NumberBox
        label={`${name}, slowest of 8 in 10 visits`}
        shown={String(shownHigh)}
        kind="time"
        width="w-12"
        take={v => applyTo(edits, rangeUpdate(step, low, v, unit))}
      />
      <span className={words}>{shownHigh === 1 ? unit.slice(0, -1) : unit}</span>
    </>
  );
}

/** The hours of the day a role works, or with no `person` ('') the office day of everyone with no hours of their own, which
 *  is `office` when nobody works it and only the cases coming in follow it. */
export function DayBoxes(props: {
  edits: Edits;
  person: string;
  name: string;
  from: number;
  to: number;
  office?: boolean;
}) {
  const { edits, person, name, from, to, office } = props;
  const work = person === '' ? 'work' : 'works';
  const [lead, called] = office ? ['from', name] : [work, `${name} ${work}`];
  return (
    <>
      <span className={words}>{lead}</span>
      <NumberBox
        label={`${called} from`}
        shown={hourText(from)}
        kind="hour"
        take={v => applyTo(edits, dayUpdate(person, v, to))}
      />
      <span className={words}>to</span>
      <NumberBox
        label={`${called} to`}
        shown={hourText(to)}
        kind="hour"
        take={v => applyTo(edits, dayUpdate(person, from, v))}
      />
    </>
  );
}

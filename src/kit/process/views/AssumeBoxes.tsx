import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { setControl } from '../controls.ts';
import { withTweaks } from '../engine/tweaks.ts';
import { input } from './look.ts';
import {
  type Edits,
  limitUpdate,
  readNumber,
  refusal,
  takesUpdate,
  timeShown,
  type Update,
  volumeUpdate,
  workUpdate,
} from './simEdits.ts';
import { CLOCK, type Unit, workScale } from './simTime.ts';

// The boxes that change what Simulate assumes, where it says it. A number is typed into a box and read on leaving the box or
// pressing Enter, as Planned against actual's are; a number that is no number, or that the flow would not take, is said not to
// be and left to be corrected, and Escape puts back what the box showed. What is taken is set as controls, which Keep these
// values keeps.

/** Sets `update` as controls, or says why it can't be: the flow with the controls on top would take none of it. */
export function applyTo(edits: Edits, update: Update): string | undefined {
  const why = refusal(edits, update);
  if (why !== undefined) return `Not taken: ${why}.`;
  // what the flow says without these controls is nothing to keep. A share set to what it was is, while another set at its step
  // would move it
  const rest = Object.fromEntries(Object.entries(edits.controls).filter(([key]) => !(key in update)));
  const flowText = (controls: Update) => JSON.stringify(withTweaks(edits.written, controls).flow);
  const own = flowText({ ...rest, ...update }) === flowText(rest);
  for (const [key, value] of Object.entries(update)) setControl(key, value, own);
  return undefined;
}

export const link =
  'cursor-pointer border-0 bg-transparent p-0 text-[12px] font-semibold text-slate-700 underline hover:text-slate-900';

/** A box for one number. `read` is given what was typed and answers why it is not taken, or nothing when it was. */
function Box(props: { label: string; shown: string; width: string; read: (text: string) => string | undefined }) {
  const { label, shown, width, read } = props;
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState<string | undefined>();
  const message = useId();
  const done = () => {
    if (draft === null) return;
    const why = draft.trim() === shown ? undefined : read(draft);
    setBad(why);
    if (why === undefined) setDraft(null);
  };
  return (
    <>
      <input
        aria-label={label}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={draft ?? shown}
        aria-invalid={bad !== undefined}
        aria-describedby={bad === undefined ? undefined : message}
        onChange={e => {
          setDraft(e.target.value);
          setBad(undefined);
        }}
        onBlur={done}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            done();
          }
          if (e.key === 'Escape') {
            setDraft(null);
            setBad(undefined);
          }
        }}
        className={`${input} ${width} px-1.5 py-1 text-center text-[12px] font-semibold`}
      />
      {bad !== undefined && (
        <span id={message} role="alert" className="order-last basis-full text-xs text-red-700">
          {bad}
        </span>
      )}
    </>
  );
}

/** A unit, such as a day or a week, chosen from a list: a change is taken at once. */
export function UnitSelect<T extends string>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  change: (to: T) => string | undefined;
}) {
  const { label, value, options, change } = props;
  const [bad, setBad] = useState<string | undefined>();
  const message = useId();
  return (
    <>
      <select
        aria-label={label}
        value={value}
        aria-invalid={bad !== undefined}
        aria-describedby={bad === undefined ? undefined : message}
        onChange={e => {
          const to = options.find(o => o.value === e.target.value);
          if (to) setBad(change(to.value));
        }}
        className={`${input} px-1.5 py-1 text-[12px] font-semibold`}
      >
        {options.map(o => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {bad !== undefined && (
        <span id={message} role="alert" className="order-last basis-full text-xs text-red-700">
          {bad}
        </span>
      )}
    </>
  );
}

/** A box for a number of one kind, taken when it is typed. */
export function NumberBox(props: {
  label: string;
  shown: string;
  kind: Parameters<typeof readNumber>[1];
  width?: string;
  take: (v: number) => string | undefined;
}) {
  const { label, shown, kind, width = 'w-14', take } = props;
  const read = (text: string) => {
    const v = readNumber(text, kind);
    return typeof v === 'string' ? v : take(v);
  };
  return <Box label={label} shown={shown} width={width} read={read} />;
}

const words = 'text-[12px] text-slate-700';

/** A day or a week, as what a person handles is said in. */
export const PER: readonly { value: 'day' | 'week'; label: string }[] = [
  { value: 'week', label: 'week' },
  { value: 'day', label: 'day' },
];

const UNITS: readonly Unit[] = ['hours', 'days', 'weeks'];

/** How long a step takes, or how much of that is work (`part`), typed as a number of hours, days or weeks. The unit chosen
 *  stays while the time reads in it, and a new one keeps the number and changes the time, as a day or a week does for what a
 *  person handles. With no `hours` the box is empty, in hours until another unit is chosen, as when nothing is said yet. A
 *  step's days are on the clock, and its work's are its role's working days. */
export function TimeBoxes(props: {
  edits: Edits;
  step: string;
  name: string;
  hours: number | undefined;
  part: 'takes' | 'work';
}) {
  const { edits, step, name, hours, part } = props;
  const [chosen, setChosen] = useState<Unit | undefined>();
  // work is done in its role's working hours, so a day of it is theirs
  const scale = part === 'work' ? workScale(edits.base, step) : CLOCK;
  const { figure, unit } =
    hours === undefined ? { figure: undefined, unit: chosen ?? 'hours' } : timeShown(hours, chosen, scale);
  const options = UNITS.map(u => ({ value: u, label: figure === 1 ? u.slice(0, -1) : u }));
  const take = (n: number, u: Unit) => {
    const said = applyTo(edits, part === 'takes' ? takesUpdate(step, n, u) : workUpdate(step, n, u, scale));
    if (said === undefined) setChosen(u);
    return said;
  };
  // with no number yet a unit is only chosen, for the number typed next
  const change = (u: Unit) => {
    if (figure !== undefined) return take(figure, u);
    setChosen(u);
    return undefined;
  };
  const what = part === 'takes' ? `${name} takes` : `${name}, work`;
  return (
    <>
      {part === 'takes' && <span className={words}>takes</span>}
      <NumberBox
        label={what}
        shown={figure === undefined ? '' : String(figure)}
        kind="time"
        take={n => take(n, unit)}
      />
      <UnitSelect label={`${what}, in hours, days or weeks`} value={unit} options={options} change={change} />
      {part === 'work' && <span className={words}>of work</span>}
    </>
  );
}

/** What someone with no limit is given: handles so many a day or a week, or meets every so many weeks and takes up to so many.
 *  Both numbers are set at once, when the person presses Set the limit. */
export function GiveLimit(props: { edits: Edits; person: string; name: string }) {
  const { edits, person, name } = props;
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'handles' | 'meets'>('handles');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [per, setPer] = useState<'day' | 'week'>('week');
  const [bad, setBad] = useState<string | undefined>();
  const first = useRef<HTMLSelectElement>(null);
  // the form takes the keyboard from the button it replaces
  useEffect(() => {
    if (open) first.current?.focus();
  }, [open]);
  const finish = (update: Update) => {
    const said = applyTo(edits, update);
    setBad(said);
    if (said === undefined) setOpen(false);
  };
  const set = () => {
    const one = readNumber(a, kind === 'handles' ? 'cases' : 'everyWeeks');
    if (typeof one === 'string') return setBad(one);
    if (kind === 'handles') return finish(limitUpdate(person, 'handles', one, per));
    const two = readNumber(b, 'upTo');
    return typeof two === 'string' ? setBad(two) : finish(limitUpdate(person, 'meets', one, two));
  };
  if (!open)
    return (
      <button type="button" aria-expanded={false} onClick={() => setOpen(true)} className={link}>
        Give {name} a limit
      </button>
    );
  const typed = (value: string, to: (v: string) => void, label: string): ReactNode => (
    <input
      aria-label={label}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={value}
      onChange={e => {
        to(e.target.value);
        setBad(undefined);
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          set();
        }
      }}
      className={`${input} w-14 px-1.5 py-1 text-center text-[12px] font-semibold`}
    />
  );
  return (
    <fieldset className="m-0 grid gap-1.5 rounded-lg border border-slate-300 p-2">
      <legend className="px-1 text-xs font-semibold text-slate-700">A limit for {name}</legend>
      <select
        ref={first}
        aria-label={`${name}’s limit`}
        value={kind}
        onChange={e => setKind(e.target.value === 'meets' ? 'meets' : 'handles')}
        className={`${input} px-1.5 py-1 text-[12px]`}
      >
        <option value="handles">Handles so many</option>
        <option value="meets">Meets now and then</option>
      </select>
      <div className="flex flex-wrap items-center gap-1.5">
        {kind === 'handles' ? (
          <>
            <span className={words}>handles</span>
            {typed(a, setA, `${name} handles, cases`)}
            <span className={words}>a</span>
            <select
              aria-label={`${name} handles, a day or a week`}
              value={per}
              onChange={e => setPer(e.target.value === 'day' ? 'day' : 'week')}
              className={`${input} px-1.5 py-1 text-[12px] font-semibold`}
            >
              <option value="week">week</option>
              <option value="day">day</option>
            </select>
          </>
        ) : (
          <>
            <span className={words}>meets every</span>
            {typed(a, setA, `${name} meets every, weeks`)}
            <span className={words}>weeks, up to</span>
            {typed(b, setB, `${name} takes up to, cases`)}
          </>
        )}
      </div>
      {bad !== undefined && (
        <span role="alert" className="text-xs text-red-700">
          {bad}
        </span>
      )}
      <div className="flex gap-3">
        <button type="button" onClick={set} className={link}>
          Set the limit
        </button>
        <button type="button" onClick={() => setOpen(false)} className={link}>
          Cancel
        </button>
      </div>
    </fieldset>
  );
}

/** What a flow with no volume asks for in place of its numbers: how many come in each week, so that the first number starts the
 *  simulation. The weeks are 26 until the panel beside it says other. */
export function VolumeStart({ edits, many }: { edits: Edits; many: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[13px] text-slate-700">Or say it here: about</span>
      <NumberBox
        label={`How many ${many} a week`}
        shown=""
        kind="perWeek"
        take={v => applyTo(edits, volumeUpdate('perWeek', v))}
      />
      <span className="text-[13px] text-slate-700">{many} a week, for 26 weeks</span>
    </div>
  );
}

import { useId, useState } from 'react';
import { setControl } from '../controls.ts';
import type { Flow } from '../engine/flow.ts';
import { askMyra, gapFacts, inFenmyr } from './gapFacts.ts';
import { caption, card, heading, input, muted, primary } from './look.ts';
import { actualNext, BAD_DAYS, daysText, gapOf, type Reading, readDays } from './plannedWords.ts';
import type { Run } from './tryRun.ts';

// The controls of the flow's own that the boxes set, which take hours (howLong.ts). 0 takes a time away, which the
// controls' own kind, a number, can hold and null it cannot.
const TARGET = 'flow.target.hours';
const FROM = 'flow.actual.from';
const TO = 'flow.actual.to';

const GAP: Record<'stops' | 'covered' | 'missing', string> = {
  stops: 'border-slate-300',
  covered: 'border-slate-300',
  missing: 'border-orange-200 bg-orange-50 text-orange-900',
};

// How long the process should take at most and how long people say it takes today, in days to a tenth, set against the
// process the cases show: how much of that time no card explains. `plain` is the process as the controls set it without
// what is being tried, since what is tried is not what people were asked about. The times are the flow's own controls, set
// when a box is left or Enter is pressed and kept with Keep these values. When some of the time is on no card, a button
// asks Myra, through Fenmyr, to write questions for the people who do each step, from the facts about the slowest case
// (gapFacts.ts); it is only there in Fenmyr's preview, where there is someone to ask.
export function Planned({ flow, plain }: { flow: Flow; plain: Run }) {
  const { target, actual } = flow;
  const gap = gapOf(actual, plain.runs);
  const setTarget = (v: Reading) => {
    if (v.kind === 'set') setControl(TARGET, v.hours);
    if (v.kind === 'clear') setControl(TARGET, 0);
  };
  const setEnd = (end: 'from' | 'to') => (v: Reading) => {
    const next = actualNext(actual, end, v);
    if (next === undefined) return;
    // both are always sent, so what is left of an older one can't undo this
    setControl(FROM, next === null ? 0 : next.from);
    setControl(TO, next === null ? 0 : next.to);
  };
  const [targetId, fromId] = [useId(), useId()];
  // what the question was asked for, so it says it was asked only while the gap is the same one
  const [askedFor, setAskedFor] = useState<string | null>(null);
  const ask = () => {
    const facts = gapFacts(plain, flow);
    if (!facts) return;
    askMyra(facts);
    setAskedFor(gap.title);
  };
  const found =
    gap.kind === 'ask' ? (
      <p className={`m-0 text-[13px] leading-[19px] ${muted}`}>{gap.detail}</p>
    ) : (
      <div className={`${card} ${GAP[gap.kind]} grid gap-1 text-[13px] leading-[19px]`}>
        <b>{gap.title}</b>
        <span>{gap.detail}</span>
      </div>
    );
  return (
    <section aria-label="Planned against actual" className="grid gap-2.5">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className={`${heading} mr-auto`}>Planned against actual</h3>
        <span className="text-xs text-slate-600">These times are kept with Keep these values.</span>
      </div>
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div className="grid gap-1">
          <label htmlFor={targetId} className={caption}>
            It should take, at most
          </label>
          <div className="flex items-center gap-2">
            <Days id={targetId} shown={target ? daysText(target.hours) : ''} read={setTarget} />
            <span className={`text-[13px] ${muted}`}>days</span>
          </div>
        </div>
        <div className="grid gap-1">
          <label htmlFor={fromId} className={caption}>
            It usually takes, from
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Days id={fromId} shown={actual ? daysText(actual.from) : ''} read={setEnd('from')} />
            <span className={`text-[13px] ${muted}`}>to</span>
            <Days label="It usually takes, to" shown={actual ? daysText(actual.to) : ''} read={setEnd('to')} />
            <span className={`text-[13px] ${muted}`}>days</span>
          </div>
        </div>
      </div>
      <div aria-live="polite" className="grid">
        {found}
      </div>
      {gap.kind === 'missing' && inFenmyr() && (
        <div className="grid justify-items-start gap-1.5">
          <button type="button" onClick={ask} className={primary}>
            Ask Myra what might be missing
          </button>
          <p role="status" className={`m-0 text-xs leading-[17px] ${muted}`}>
            {askedFor === gap.title && <b className="font-semibold text-slate-700">Asked. </b>}
            Myra writes questions for the people who do each step, as a checklist on the board.
          </p>
        </div>
      )}
    </section>
  );
}

// A box of days, to a tenth. What is typed is kept here until the box is left or Enter is pressed, and then read: a number sets
// the time, nothing takes it away, and anything else is said not to be a number of days and left to be corrected. Escape
// puts back what the box showed.
function Days(props: { id?: string; label?: string; shown: string; read: (v: Reading) => void }) {
  const { id, label, shown, read } = props;
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const message = useId();
  const done = () => {
    if (draft === null) return;
    const v = readDays(draft, shown);
    setBad(v.kind === 'bad');
    if (v.kind === 'bad') return;
    setDraft(null);
    read(v);
  };
  return (
    <>
      <input
        id={id}
        aria-label={label}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={draft ?? shown}
        aria-invalid={bad}
        aria-describedby={bad ? message : undefined}
        onChange={e => {
          setDraft(e.target.value);
          setBad(false);
        }}
        onBlur={done}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            done();
          }
          if (e.key === 'Escape') {
            setDraft(null);
            setBad(false);
          }
        }}
        className={`${input} w-20`}
      />
      {bad && (
        <span id={message} role="alert" className="text-xs text-red-700">
          {BAD_DAYS}
        </span>
      )}
    </>
  );
}

import { type ChangeEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { Case, Field, Flow } from '../engine/flow.ts';
import { personName } from '../engine/words.ts';
import { choiceLabel, offered, withChoice, withValue } from './caseEdits.ts';
import { conditionFields } from './caseWords.ts';
import { button, caption, input, muted } from './look.ts';

type Change = (next: Case) => void;

// Changing one case: its name, a value for each field the flow's conditions read, and what is chosen at each step that has a
// choice to make, and any more the caller gives (`children`). Each change goes up as it is made, so the table above reruns
// as the person types.
export function CaseEditor(props: {
  flow: Flow;
  kase: Case;
  fresh: boolean;
  change: Change;
  remove: () => void;
  close: () => void;
  children?: ReactNode;
}) {
  const { flow, kase, fresh, change, remove, close, children } = props;
  const values = conditionFields(flow).map(f => (
    <ValueField key={f.id} flow={flow} field={f} kase={kase} change={change} />
  ));
  const steps = flow.steps.filter(s => offered(flow, s.id).length > 0);
  const choices = steps.map(s => <StepChoices key={s.id} flow={flow} step={s.id} kase={kase} change={change} />);
  return (
    <section
      aria-label={`Change ${kase.name}`}
      className="grid gap-3 rounded-[10px] border border-slate-300 px-3.5 py-3 text-[13px]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <b className="mr-auto">Change this case</b>
        <button type="button" onClick={remove} className={button}>
          Remove this case
        </button>
        <button type="button" onClick={close} className={button}>
          Done
        </button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
        <NameField name={kase.name} fresh={fresh} change={name => change({ ...kase, name })} />
        {values}
      </div>
      {children}
      {steps.length > 0 && (
        <div className="grid gap-2">
          <span className={caption}>What people choose</span>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">{choices}</div>
        </div>
      )}
    </section>
  );
}

// The name is kept as typed here and goes up only while it says something, so a case is never nameless as the person
// clears it to type another; leaving the field puts back the last name it had.
function NameField({ name, fresh, change }: { name: string; fresh: boolean; change: (name: string) => void }) {
  const [draft, setDraft] = useState(name);
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  // a case just added has its name ready to type over, because the person asked for it by adding it
  useEffect(() => {
    if (!fresh) return;
    box.current?.focus();
    box.current?.select();
  }, [fresh]);
  const typing = (e: ChangeEvent<HTMLInputElement>) => {
    setDraft(e.target.value);
    if (e.target.value.trim() !== '') change(e.target.value);
  };
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className={caption}>
        Name
      </label>
      <input
        ref={box}
        id={id}
        type="text"
        value={draft}
        onChange={typing}
        onBlur={() => setDraft(name)}
        className={input}
      />
    </div>
  );
}

function ValueField({ flow, field, kase, change }: { flow: Flow; field: Field; kase: Case; change: Change }) {
  const id = useId();
  const got = kase.values[field.id];
  const set = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => change(withValue(kase, field, e.target.value));
  const shown = got === undefined ? '' : String(got);
  let control: ReactNode;
  switch (field.type) {
    case 'money':
    case 'number': {
      const unit = field.type === 'money' ? <span aria-hidden="true">{flow.currency}</span> : null;
      control = (
        <span className="flex items-center gap-1.5">
          {unit}
          <input
            id={id}
            type="number"
            inputMode="decimal"
            step="any"
            value={shown}
            onChange={set}
            className={`${input} w-full`}
          />
        </span>
      );
      break;
    }
    case 'yesno': {
      const picked = got === undefined ? '' : got ? 'yes' : 'no';
      control = (
        <select id={id} value={picked} onChange={set} className={input}>
          <option value="">Not given</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      );
      break;
    }
    case 'choice': {
      const options = field.options.map(o => (
        <option key={o} value={o}>
          {o}
        </option>
      ));
      control = (
        <select id={id} value={shown} onChange={set} className={input}>
          <option value="">Not given</option>
          {options}
        </select>
      );
      break;
    }
    case 'text':
      control = <input id={id} type="text" value={shown} onChange={set} className={input} />;
      break;
    default: {
      const unhandled: never = field.type;
      return unhandled;
    }
  }
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className={caption}>
        {field.label}
      </label>
      {control}
    </div>
  );
}

// A select for each visit the case makes to the step, and one more, empty, for the next
function StepChoices({ flow, step, kase, change }: { flow: Flow; step: string; kase: Case; change: Change }) {
  const s = flow.steps.find(x => x.id === step);
  const options = offered(flow, step).map(o => (
    <option key={o} value={o}>
      {choiceLabel(flow, step, o)}
    </option>
  ));
  const visits = [...(kase.choices[step] ?? []), ''];
  const selects = visits.map((pick, i) => (
    <select
      key={`${step}:${i}`}
      aria-label={i === 0 ? `${s?.name ?? step}` : `${s?.name ?? step}, then`}
      value={pick}
      onChange={e => change(withChoice(kase, step, i, e.target.value))}
      className={input}
    >
      <option value="">{i === 0 ? 'No choice' : 'Then…'}</option>
      {options}
    </select>
  ));
  return (
    <div className="grid content-start gap-1">
      <span className={caption}>
        {s?.name ?? step} <span className={`font-normal ${muted}`}>· {s ? personName(flow, s.by) : ''}</span>
      </span>
      <div className="flex flex-wrap gap-1.5">{selects}</div>
    </div>
  );
}

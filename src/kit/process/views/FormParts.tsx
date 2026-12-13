import { type ReactNode, useId } from 'react';
import { button, caption, input, primary } from './look.ts';
import type { Pick } from './tryOptions.ts';

// The parts every form of the Try panel is made of: its frame with Try this and Cancel, a picker of one of a few options and
// a box for a number.

export function Shell(props: {
  title: string;
  ready: boolean;
  send: () => void;
  cancel: () => void;
  children: ReactNode;
}) {
  const { title, ready, send, cancel, children } = props;
  return (
    <form
      aria-label={title}
      onSubmit={e => {
        e.preventDefault();
        if (ready) send();
      }}
      className="grid grid-cols-[minmax(0,1fr)] gap-2.5 rounded-[10px] border border-slate-300 bg-white p-3 text-[13px]"
    >
      <b>{title}</b>
      {children}
      <div className="flex gap-2">
        <button type="submit" disabled={!ready} className={primary}>
          Try this
        </button>
        <button type="button" onClick={cancel} className={button}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function Choose(props: { label: string; value: string; options: Pick[]; set: (v: string) => void }) {
  const { label, value, options, set } = props;
  const id = useId();
  const list = options.map(o => (
    <option key={o.value} value={o.value}>
      {o.label}
    </option>
  ));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <label htmlFor={id} className={caption}>
        {label}
      </label>
      <select id={id} value={value} onChange={e => set(e.target.value)} className={`${input} w-full`}>
        {list}
      </select>
    </div>
  );
}

export function Typed(props: {
  label: string;
  value: string;
  set: (v: string) => void;
  before?: string;
  whole?: boolean;
}) {
  const { label, value, set, before, whole } = props;
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className={caption}>
        {label}
      </label>
      <span className="flex items-center gap-1.5">
        {before && <span aria-hidden="true">{before}</span>}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step={whole ? '1' : 'any'}
          value={value}
          onChange={e => set(e.target.value)}
          className={`${input} w-full`}
        />
      </span>
    </div>
  );
}

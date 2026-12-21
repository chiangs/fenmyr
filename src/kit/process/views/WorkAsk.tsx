import { useEffect, useRef, useState } from 'react';
import { runWithGuess } from '../checked.ts';
import { applyTo, TimeBoxes } from './AssumeBoxes.tsx';
import { button, muted } from './look.ts';
import type { Edits } from './simEdits.ts';
import { workUpdate } from './simEdits.ts';
import { timeText } from './simTime.ts';
import { AN_HOUR, type WorkAsk as Asked, workHeading, workIntro } from './workAsk.ts';

// Before Simulate first runs a flow with steps that say nothing of how much of their time is work, each is asked about: all of
// it (as the hours of work that is in the person's day), about an hour, or hours typed. An answer is a control, which Keep
// these values keeps and which takes the step out of the list; the person can instead run with the guess for the rest of
// the page. The panel beside it has the same boxes for every number, which is where an answer is changed after.

type Props = { asked: Asked[]; edits: Edits };

export function WorkAsk({ asked, edits }: Props) {
  const list = useRef<HTMLUListElement>(null);
  const answered = useRef(0);
  const had = useRef(asked.length);
  // an answer takes its step from the list and the keyboard with it, so it goes to the step now where that one was
  useEffect(() => {
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (asked.length < had.current && lost) {
      const items = list.current?.querySelectorAll('li');
      items?.[Math.min(answered.current, asked.length - 1)]?.querySelector('button')?.focus();
    }
    had.current = asked.length;
  }, [asked.length]);
  const items = asked.map((a, i) => (
    <Item key={a.step} ask={a} edits={edits} onAnswer={() => (answered.current = i)} />
  ));
  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1.5">
        <h2 className="m-0 text-xl font-bold leading-7">{workHeading}</h2>
        <p className={`m-0 text-[13px] ${muted}`}>{workIntro}</p>
      </div>
      <ul ref={list} className="m-0 grid list-none gap-2 p-0">
        {items}
      </ul>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <button type="button" onClick={runWithGuess} className={button}>
          Run with the guess
        </button>
        <span className={`text-xs ${muted}`}>The figures say how much rests on guesses.</span>
      </div>
    </div>
  );
}

function Item({ ask, edits, onAnswer }: { ask: Asked; edits: Edits; onAnswer: () => void }) {
  const { step, name, who, takes, all } = ask;
  const [bad, setBad] = useState<string | undefined>();
  const words = `“${name}” takes ${timeText(takes)}, done by ${who}.`;
  const everything = `All of it (${timeText(all, 'hours')})`;
  const set = (hours: number) => {
    onAnswer();
    setBad(applyTo(edits, workUpdate(step, hours, 'hours')));
  };
  return (
    <li>
      <fieldset className="m-0 grid min-w-0 gap-1.5 rounded-[10px] border border-slate-300 p-3">
        <legend className="float-left mb-1.5 w-full p-0 text-[13px] leading-5">{words}</legend>
        <div className="clear-both flex flex-wrap items-start gap-x-2 gap-y-1.5">
          <button type="button" onClick={() => set(all)} className={button}>
            {everything}
          </button>
          {all > AN_HOUR && (
            <button type="button" onClick={() => set(AN_HOUR)} className={button}>
              About an hour
            </button>
          )}
          <div className="flex min-h-[34px] flex-wrap items-center gap-1.5">
            <TimeBoxes edits={edits} step={step} name={name} hours={undefined} part="work" />
          </div>
        </div>
        {bad !== undefined && (
          <span role="alert" className="text-xs text-red-700">
            {bad}
          </span>
        )}
      </fieldset>
    </li>
  );
}

import { useEffect, useRef, useState } from 'react';
import { runWithGuess } from '../checked.ts';
import { applyTo, NumberBox } from './AssumeBoxes.tsx';
import { button, muted } from './look.ts';
import { allWorkUpdate, type Edits, type Update, workUpdate } from './simEdits.ts';
import { timeText } from './simTime.ts';
import { type WorkAsk as Asked, quickAnswers, tooMuch, workHeading, workIntro } from './workAsk.ts';

// Before Simulate first runs a flow with steps that say nothing of how much of their time is work, each is asked about: all of
// it (which says the guess is right, so it is no guess any more), a quarter, half or three quarters of it, or hours typed,
// fewer than all of it. An answer is a control, which Keep these values keeps and which takes the step out of the list; the
// person can instead run with the guess for the rest of the page. The panel beside it has the same boxes for every number,
// which is where an answer is changed after.

type Props = { asked: Asked[]; edits: Edits };

/** Whether the figures that follow the question take the keyboard: its last answer, or running with the guess, leaves it with
 *  nothing, so once the question has gone the figures' heading takes it, and `landed` says it has. */
export function useLanding(asking: boolean): { land: boolean; landed: () => void } {
  const [land, setLand] = useState(false);
  const was = useRef(false);
  useEffect(() => {
    if (asking) was.current = true;
    else if (was.current) {
      was.current = false;
      setLand(true);
    }
  }, [asking]);
  return { land, landed: () => setLand(false) };
}

const words = 'text-[12px] text-slate-700';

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
        <h2 className="m-0 text-xl font-bold leading-7">{workHeading(asked)}</h2>
        <p className={`m-0 text-[13px] ${muted}`}>{workIntro}</p>
      </div>
      <ul ref={list} className="m-0 grid list-none gap-2 p-0">
        {items}
      </ul>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <button type="button" onClick={runWithGuess} className={button}>
          Run with the guess
        </button>
        <span className={`text-xs ${muted}`}>The result will say how much rests on guesses.</span>
      </div>
    </div>
  );
}

function Item({ ask, edits, onAnswer }: { ask: Asked; edits: Edits; onAnswer: () => void }) {
  const { step, name, who, takes } = ask;
  const [bad, setBad] = useState<string | undefined>();
  const legend = `“${name}” takes ${timeText(takes)}, done by ${who}.`;
  const answer = (update: Update) => {
    onAnswer();
    return applyTo(edits, update);
  };
  const typed = (hours: number) => tooMuch(ask, hours) ?? answer(workUpdate(step, hours, 'hours'));
  const quick = quickAnswers(ask).map(q => (
    <button
      key={q.label}
      type="button"
      onClick={() => setBad(answer(workUpdate(step, q.hours, 'hours')))}
      className={button}
    >
      {q.label}
    </button>
  ));
  return (
    <li>
      <fieldset className="m-0 grid min-w-0 gap-1.5 rounded-[10px] border border-slate-300 p-3">
        <legend className="float-left mb-1.5 w-full p-0 text-[13px] leading-5">{legend}</legend>
        <div className="clear-both flex flex-wrap items-start gap-x-2 gap-y-1.5">
          {quick}
          <button type="button" onClick={() => setBad(answer(allWorkUpdate(step)))} className={button}>
            All of it
          </button>
          <div className="flex min-h-[34px] flex-wrap items-center gap-1.5">
            <NumberBox label={`Hours of work in ${name}`} shown="" kind="time" take={typed} />
            <span className={words}>hours of work</span>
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

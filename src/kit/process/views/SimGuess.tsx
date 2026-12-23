import { useMemo } from 'react';
import { assumptions } from '../engine/assumptions.ts';
import type { Flow } from '../engine/flow.ts';
import { guessLine, waitingOn } from './guessLine.ts';
import { muted } from './look.ts';
import type { Done } from './simDone.ts';
import { useGuessed } from './useGuesses.ts';

// The line that says how much of what Simulate shows rests on a guess, naming one that could change the result once trying
// them says which, and until then a number on the busiest step, which is the first of the role cases wait for, as How busy
// people are names it (`done` has the runs that say so; with none, the step that takes longest); with the button that takes
// the keyboard to What this assumes; and that none does, when none is. Nothing with no numbers to run.
export function SimGuess({ flow, done }: { flow: Flow; done?: Done }) {
  const waitedFor = useMemo(() => (done ? waitingOn(done) : undefined), [done]);
  const guess = guessLine(flow, useGuessed(flow).guessed, waitedFor);
  if (!guess) return null;
  const tone = assumptions(flow).some(a => a.guess) ? 'text-amber-900' : muted;
  return (
    <p className={`m-0 text-[13px] ${tone}`}>
      {guess}{' '}
      <button
        type="button"
        onClick={() => document.getElementById('assumes')?.focus()}
        className={`cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold underline ${tone}`}
      >
        See what it assumes
      </button>
    </p>
  );
}

import { assumptions } from '../engine/assumptions.ts';
import type { Flow } from '../engine/flow.ts';
import { muted } from './look.ts';
import { guessLine } from './simAssume.ts';
import { useGuessed } from './useGuesses.ts';

// The line that says how much of what Simulate shows rests on a guess, naming one that could change the result once trying
// them says which, with the button that takes the keyboard to What this assumes; and that none does, when none is. Nothing
// with no numbers to run.
export function SimGuess({ flow }: { flow: Flow }) {
  const guess = guessLine(flow, useGuessed(flow).guessed);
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

import type { Flow } from '../engine/flow.ts';
import { guessLine } from './simAssume.ts';

// The line that says how much of what Simulate shows rests on a guess, with the button that takes the keyboard to What this
// assumes. Nothing when no number is a guess.
export function SimGuess({ flow }: { flow: Flow }) {
  const guess = guessLine(flow);
  if (!guess) return null;
  return (
    <p className="m-0 text-[13px] text-amber-900">
      {guess}{' '}
      <button
        type="button"
        onClick={() => document.getElementById('assumes')?.focus()}
        className="cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-amber-900 underline"
      >
        See what it assumes
      </button>
    </p>
  );
}

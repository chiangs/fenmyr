import { type GuessSet, readGuesses } from '../../shared/guessAsk.ts';
import type { Board } from '../../shared/model.ts';

// The person taking a process's guesses to the people who know, from its preview's Simulate tab: sent by the frame (the kit's
// views/guessFacts.ts). What the board does with them is guessPut.ts's, set from its init function, so the preview, which
// imports this, imports none of the board's code.
export type Prototype = Extract<Board, { kind: 'prototype' }>;

let give: (b: Prototype, set: GuessSet) => void = () => {};

/** Sets what happens with the guesses a frame sent. */
export function whenGuessesSent(fn: typeof give) {
  give = fn;
}

/** What a frame sent as the guesses of a process, for `b`'s board, which is open. They are put on the board as questions when
 *  they read; otherwise the line to log is returned, and nothing is put there. */
export function guessesFromFrame(b: Prototype, sent: unknown): string | undefined {
  const got = readGuesses(sent);
  if (got.kind === 'refused') return got.why;
  give(b, got.set);
  return undefined;
}

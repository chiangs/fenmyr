import type { Board } from '../../shared/model.ts';
import { readTimeGap, type TimeGap } from '../../shared/timeGap.ts';

// The person asking Myra what might be missing from a process in its preview, whose Time view found some of the time on no
// card: sent by the frame (the kit's views/gapFacts.ts). What the board does with it is gapPut.ts's, set from its init
// function, so the preview, which imports this, imports none of the board's code.
export type Prototype = Extract<Board, { kind: 'prototype' }>;

let give: (b: Prototype, gap: TimeGap) => void = () => {};

/** Sets what happens with the facts about the time no card explains. */
export function whenGapSent(fn: typeof give) {
  give = fn;
}

/** What a frame sent as the facts about the time no card explains, for `b`'s board, which is open. Myra is asked for the
 *  questions when they read; otherwise the line to log is returned, and nothing is asked. */
export function gapFromFrame(b: Prototype, sent: unknown): string | undefined {
  const got = readTimeGap(sent);
  if (got.kind === 'refused') return got.why;
  give(b, got.gap);
  return undefined;
}

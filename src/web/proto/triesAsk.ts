import type { Board } from '../../shared/model.ts';
import type { TriedChange } from '../../shared/triedChanges.ts';

// Changes tried on a process in its preview, put on the board: sent by the frame (the kit's tryBoard.ts), or again by Try
// again on a build that didn't make some. What the board does with them is triesPut.ts's, set from its init function, so the
// preview and the build's block, which import this, import none of the board's code.
export type Prototype = Extract<Board, { kind: 'prototype' }>;

let give: (b: Prototype, tries: readonly TriedChange[]) => void = () => {};

/** Sets what happens with changes to put on the board. */
export function whenTriesSent(fn: typeof give) {
  give = fn;
}

/** Asks Myra to put these changes on `b`'s board, which is open. */
export const sendTries = (b: Prototype, tries: readonly TriedChange[]) => give(b, tries);

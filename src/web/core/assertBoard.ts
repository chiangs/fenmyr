import { check } from '../../shared/boardInvariants.ts';
import type { Board } from '../../shared/model.ts';

// Only a test run looks: a save that leaves a wire, kid, column or screen link naming a card that isn't there fails the
// page, so the path that left it is found where it happens. The throw is queued so the save itself still finishes.
export function assertBoardInvariants(board: Board) {
  if (!window.fenmyrHost?.test) return;
  const found = check(board);
  if (found.length)
    queueMicrotask(() => {
      throw new Error(`The board broke an invariant on save: ${JSON.stringify(found)}`);
    });
}

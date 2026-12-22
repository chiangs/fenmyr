import type { Board } from '../../shared/model.ts';
import { readSimWaits, waitMarks } from '../../shared/simWaits.ts';
import { hasWaitMarks, setWaitMarks, showWaitMarks, waitMarksShown } from '../canvas/waitMarks.ts';

// The waits a process's preview sends after each simulation (the kit's views/waitFacts.ts), drawn on the board's cards, and the
// preview bar's button that hides and shows them. They are of the frame the preview shows, so they go when it is drawn again:
// a build, Refresh, a capture or another prototype. Nothing here touches the board's data.
type Prototype = Extract<Board, { kind: 'prototype' }>;

const TIP = 'Show on the board’s cards how long cases wait at each step, from the last simulation';

const button = () => document.querySelector<HTMLButtonElement>('#pr-preview [data-pv="waits"]');

function showButton(board: string) {
  const b = button();
  if (!b) return;
  const on = waitMarksShown();
  b.hidden = !hasWaitMarks(board);
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
}

/** The preview bar's button for a process's waits, hidden until it has some. */
export const waitsButton = (b: Board): string =>
  b.kind === 'prototype' && b.proto.kind === 'process'
    ? `<button class="pv-btn" data-pv="waits" aria-pressed="false" data-tip="${TIP}" hidden>Waits on board</button>`
    : '';

/** What a frame sent as the waits of `b`'s process, drawn on its cards when they read; otherwise the line to log is returned,
 *  and the marks are left as they were. */
export function waitsFromFrame(b: Prototype, sent: unknown): string | undefined {
  const got = readSimWaits(sent);
  if (got.kind === 'refused') return got.why;
  setWaitMarks(b.id, waitMarks(b.cards, got.waits));
  showButton(b.id);
  return undefined;
}

/** The waits shown, or hidden, from the preview bar's button. */
export function toggleWaits(board: string) {
  showWaitMarks(!waitMarksShown());
  showButton(board);
}

/** No waits, as the preview is drawn again. */
export function clearWaits() {
  setWaitMarks('', null);
  const b = button();
  if (b) b.hidden = true;
}

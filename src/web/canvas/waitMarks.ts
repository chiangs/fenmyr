import type { WaitMark } from '../../shared/simWaits.ts';
import { cardsEl } from '../core/dom.ts';
import { stillOn } from '../core/state.ts';
import { cardEl } from '../ui/dom.ts';

// How long cases wait, drawn on the cards of the process prototype whose preview last simulated it: a small pill at a card's
// corner, inside the card's element so it follows the card as it moves and the board as it pans and zooms. It is a layer the
// page draws and nothing else: it is never in the board, its undo or a file, so it is not saved, synced or undone, and it
// goes when the preview is drawn again. It takes no pointer, so a press on it is a press on the card under it, and it never
// moves, so it draws nothing while the board sits still.

let marks: { board: string; on: ReadonlyMap<string, WaitMark> } | null = null;
// whether the person has hidden them, for as long as the app is open
let hidden = false;

const markOf = (id: string): WaitMark | undefined =>
  !hidden && marks && stillOn(marks.board) ? marks.on.get(id) : undefined;

// a line with nothing to say is out of the pill, not an empty one in it
function fill(pill: HTMLElement, cls: string, words: string) {
  const line = pill.querySelector<HTMLElement>(`:scope > .${cls}`);
  if (!line) return;
  line.textContent = words;
  line.hidden = words === '';
}

/** Draws `id`'s mark into its element, which paintCard has just drawn, when it has one. */
export function waitMark(el: HTMLElement, id: string): HTMLElement {
  const m = markOf(id);
  if (!m) return el;
  let pill = el.querySelector<HTMLElement>(':scope > .wait-mark');
  if (!pill) {
    pill = document.createElement('span');
    pill.className = 'wait-mark';
    pill.innerHTML = '<span></span><span class="wm-day"></span><span class="wm-more"></span>';
    el.append(pill);
  }
  const shown = pill.querySelector<HTMLElement>(':scope > span:first-child');
  if (shown) shown.textContent = m.shown;
  fill(pill, 'wm-day', m.day);
  fill(pill, 'wm-more', m.more);
  pill.classList.toggle('grows', m.growing);
  return el;
}

// the marks drawn now taken away, and those to show drawn
function redraw() {
  for (const pill of cardsEl.querySelectorAll(':scope > [data-id] > .wait-mark')) pill.remove();
  for (const id of marks?.on.keys() ?? []) {
    const el = cardEl(id);
    if (el) waitMark(el, id);
  }
}

/** The marks of `board`'s cards, by id, drawn at once when it is the open board; none clears them. */
export function setWaitMarks(board: string, on: ReadonlyMap<string, WaitMark> | null) {
  marks = on ? { board, on } : null;
  redraw();
}

/** Whether `board` has marks to show or hide. */
export const hasWaitMarks = (board: string): boolean => marks?.board === board && marks.on.size > 0;

/** Shows the marks or hides them. */
export function showWaitMarks(show: boolean) {
  hidden = !show;
  redraw();
}

export const waitMarksShown = (): boolean => !hidden;

// The mark that a board keeps clashes from the other computer (#518): after its name in the board list and on Home, and
// on a closed folder or project that holds one, so a board that waits is found without opening each. It is drawn from
// the count each board's summary carries, and for the open board from the board itself, whose clashes go as they are
// reviewed. Clashes stay on this computer, and so does the mark.

import type { Folder } from '../../shared/model.ts';
import { appState, session } from '../core/state.ts';
import { plural } from '../repo/states.ts';

type Waits = { changes: number; gone: boolean };

function waitsOn(id: string): Waits {
  if (session.board?.id === id) {
    const list = session.board.clashes ?? [];
    return { changes: list.length, gone: list.some(c => c.kind === 'removedThere') };
  }
  const b = appState.boardList.find(x => x.id === id);
  return { changes: b?.clashes ?? 0, gone: b?.goneThere === true };
}

/** The boards these folders hold, their folders' included. */
export const idsUnder = (folders: readonly Folder[]) => {
  const all = (f: Folder): Folder[] => [f, ...appState.folders.filter(x => x.parent === f.id).flatMap(all)],
    ids = new Set(folders.flatMap(all).map(f => f.id));
  return appState.boardList.filter(b => b.folder && ids.has(b.folder)).map(b => b.id);
};

/** How many of these boards keep clashes. */
export const waitingAmong = (ids: readonly string[]) => ids.filter(id => waitsOn(id).changes > 0).length;

// what the mark says: what it means on the first line, what waits on the second
function words(el: HTMLElement): string {
  const ids = (el.dataset.boards ?? '').split(' ').filter(Boolean);
  if (el.dataset.group === 'yes') {
    const n = waitingAmong(ids);
    return n
      ? `Boards in here need a look\n${plural(n, 'board')} ${n === 1 ? 'has' : 'have'} changes from the other computer to review.`
      : '';
  }
  const { changes, gone } = waitsOn(ids[0] ?? '');
  if (gone) return 'The other computer took this board out of the project\nClick to keep it here or remove it.';
  if (!changes) return '';
  const need = changes === 1 ? '1 change needs a look' : `${changes} changes need a look`;
  return `The other computer changed this board too\n${need}. Click to review them.`;
}

function paint(el: HTMLElement) {
  const tip = words(el);
  el.hidden = !tip;
  // a hidden mark has no tooltip and no name, so nothing counts it as a control
  if (!tip) {
    delete el.dataset.tip;
    el.removeAttribute('aria-label');
    return;
  }
  el.dataset.tip = tip;
  el.setAttribute('aria-label', tip.replace('\n', '. '));
}

/** Draws every mark again, as the open board's clashes change or a read brings new ones. */
export function paintClashMarks() {
  for (const el of document.querySelectorAll<HTMLElement>('.clash-mark')) paint(el);
}

function mark(ids: readonly string[], group: boolean) {
  const el = document.createElement('button');
  el.type = 'button';
  // the board list is at the window's left edge, so the tooltip runs right from the mark
  el.className = 'clash-mark';
  el.dataset.tipAt = 'below-start';
  el.dataset.boards = ids.join(' ');
  if (group) el.dataset.group = 'yes';
  el.innerHTML = Icon('git-merge', { size: 13 });
  paint(el);
  return el;
}

// opening the review lives with the review, which reaches the library, so it hands itself in from its init
let review = () => {};
export const reviewsWith = (open: () => void) => {
  review = open;
};

/** A board's mark. A click opens the board, through `open`, with its review open; the row under it stays as it is. */
export function boardClashMark(id: string, open: (id: string) => Promise<boolean>) {
  const el = mark([id], false);
  el.onclick = e => {
    e.stopPropagation();
    if (session.board?.id === id) return review();
    void open(id).then(opened => {
      if (opened) review();
    });
  };
  return el;
}

/** A folder's or project's mark, for the boards in it. A click goes to the row, which opens to show them. */
export const groupClashMark = (ids: readonly string[]) => mark(ids, true);

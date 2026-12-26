import { $ } from '../core/dom.ts';

/** What a run is. A tour ends at its last step, a chapter goes on to the next one or back to the list, and the list is one
 *  centred card with a row for each chapter. */
export type Way =
  | { kind: 'tour' }
  | { kind: 'chapter'; list: () => void; next: (() => void) | null }
  | { kind: 'list'; rows: readonly ListRow[] };
export type ListRow = { name: string; note: string; run: () => void };

const listRows = () => [...$('coachList').querySelectorAll('button')];
/** The list's first row, when the card is the list. */
export const firstRow = () => listRows()[0];

/** The card's buttons, and the list's rows when it is the list, which has its rows in place of Back, Continue and a counter. */
export function drawActs({ way, shown, at }: { way: Way; shown: readonly number[]; at: number }) {
  const list = way.kind === 'list',
    last = at === shown.at(-1),
    onward = way.kind === 'chapter' && way.next ? 'Next chapter' : 'Done ✦';
  $('coachSkip').textContent = { tour: 'End tour', chapter: 'Chapters', list: 'Close' }[way.kind];
  // a chapter's left button goes to the list, so its way straight out is the ×
  $('coachX').hidden = way.kind !== 'chapter';
  $('coachNext').textContent = last ? onward : 'Continue';
  $('coachNext').hidden = list;
  $('coachBack').hidden = list || at === shown[0];
  $('coachStep').hidden = list;
  $('coachList').hidden = !list;
  // the list has no counter to be named by, so its question names it
  $('coachCard').setAttribute('aria-labelledby', list ? 'coachText' : 'coachStep');
  $('coachList').replaceChildren(...(way.kind === 'list' ? way.rows.map(listRow) : []));
}

function listRow({ name, note, run }: ListRow) {
  const row = document.createElement('button'),
    small = document.createElement('small');
  row.type = 'button';
  row.textContent = name;
  row.onclick = run;
  small.textContent = note;
  if (note) row.append(small);
  return row;
}

/** In the list ↑ and ↓ move and Enter is left to the row it is on. ← and → do nothing, rather than nudge the board's cards. */
export function listKeys(e: KeyboardEvent) {
  if (!e.key.startsWith('Arrow') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
  e.preventDefault();
  const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (!by) return true;
  const rows = listRows(),
    at = rows.findIndex(row => row.matches(':focus'));
  rows.at(at === -1 ? 0 : (at + by) % rows.length)?.focus();
  return true;
}

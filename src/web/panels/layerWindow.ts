// The Layers list holds one row for every piece on the board, and a page with thousands of rows pays for all of them on
// every key: layout and hit tests walk each one (#857). So only the rows in view, and a few above and below, are in the
// page. The list as data stays whole (LY.rows in layers.ts); this file keeps the page's part of it in step.

export type LayerRow = { key: string; html: string };

// The two go together with web/style.css: `.ly` is exactly ROW_H high (a row in rename mode too), and `.layers` has a
// gap of GAP between rows. Rows are then one fixed stride apart, so where row i sits and how tall the whole list is are
// worked out, not measured, and the list scrolls as if every row were there.
export const ROW_H = 30;
export const GAP = 1;
export const STRIDE = ROW_H + GAP;
// rows kept on each side of the view, so a scroll shows rows at once and the window moves every few rows, not every one
const OVERSCAN = 8;

type Win = { first: number; last: number };
// the rows the page holds, rows[first..last), or null while the page holds none of them
let win: Win | null = null;

const same = (a: Win, b: Win) => a.first === b.first && a.last === b.last;
const markup = (rows: LayerRow[], from: number, to: number) =>
  rows
    .slice(from, to)
    .map(r => r.html)
    .join('');

// The rows above and below the window are two spacers, as high as the rows they stand for and the gaps between them.
// The list is then as tall as if every row were there, so scrollTop stays where it is when the window moves. They are
// not padding on the list: its height is capped (max-height), and a cap holds the padding too, so padding as tall as
// the missing rows would take the whole of it and leave nothing to scroll.
const PAD = 'ly-pad';
const isPad = (el: Element) => el.classList.contains(PAD);
const rowEls = (list: HTMLElement) => [...list.children].filter(el => !isPad(el));

function spacer(list: HTMLElement, end: 'top' | 'bottom', rows: number) {
  const edge = end === 'top' ? list.firstElementChild : list.lastElementChild;
  const have = edge instanceof HTMLElement && isPad(edge) ? edge : null;
  if (!rows) return have?.remove();
  const el = have ?? document.createElement('div');
  el.style.height = `${rows * STRIDE - GAP}px`;
  if (have) return;
  el.className = PAD;
  el.setAttribute('aria-hidden', 'true');
  if (end === 'top') list.prepend(el);
  else list.append(el);
}

function pad(list: HTMLElement, w: Win, total: number) {
  spacer(list, 'top', w.first);
  spacer(list, 'bottom', total - w.last);
}

// What a redraw is told besides the rows. `pin` is the key of a row whose element must stay in the page: one being
// dragged, whose drag would end with nobody to tell, or being renamed, which holds the focus. `whole` says the list does
// not scroll itself (on a phone it is as tall as its rows, and the sheet around it scrolls), so every row is in view.
export type Look = { pin: string | undefined; whole: boolean };

// The rows to hold for what the list shows now.
function wanted(list: HTMLElement, rows: LayerRow[], { pin, whole }: Look): Win {
  const total = rows.length;
  if (whole) return { first: 0, last: total };
  const at = pin === undefined ? -1 : rows.findIndex(r => r.key === pin);
  const view = list.clientHeight,
    top = Math.min(list.scrollTop, Math.max(0, total * STRIDE - GAP - view));
  const first = Math.max(0, Math.floor(top / STRIDE) - OVERSCAN),
    last = Math.min(total, Math.ceil((top + view) / STRIDE) + OVERSCAN);
  return at < 0 ? { first, last } : { first: Math.min(first, at), last: Math.max(last, at + 1) };
}

function rewrite(list: HTMLElement, rows: LayerRow[], w: Win) {
  const st = list.scrollTop;
  list.innerHTML = markup(rows, w.first, w.last);
  pad(list, w, rows.length);
  list.scrollTop = st;
  win = w;
}

// swaps the rows whose markup differs for new ones, so the rest of the list is not touched: no style recalculation of
// every row. False, with nothing changed, when the page's rows are not the ones the list last drew, which only a
// rewrite puts right.
function swap(list: HTMLElement, rows: LayerRow[], before: LayerRow[], w: Win) {
  const els = rowEls(list);
  if (els.length !== w.last - w.first) return false;
  const changed = rows
    .slice(w.first, w.last)
    .flatMap((r, i) => (r.html === before[w.first + i]?.html ? [] : [{ r, el: els[i] }]));
  if (changed.some(({ r, el }) => !(el instanceof HTMLElement) || el.dataset.key !== r.key)) return false;
  changed.forEach(({ r, el }) => {
    el?.insertAdjacentHTML('afterend', r.html);
    el?.remove();
  });
  return true;
}

// Brings the page's rows to `rows`, which `before` is what was last drawn. The same pieces in the same order, with
// some markup changed (a title typed in a note), swap only the rows that changed and read nothing from the page; any
// other change rewrites the window, since the rows in it are not the ones that were.
export function drawRows(list: HTMLElement, rows: LayerRow[], before: LayerRow[], look: Look) {
  const sameKeys = rows.length === before.length && rows.every((r, i) => r.key === before[i]?.key);
  // a list that is not windowed holds every row, or the rows left out when it was would still be missing
  const fits = win && (!look.whole || (win.first === 0 && win.last === rows.length));
  if (win && fits && sameKeys && swap(list, rows, before, win)) return;
  rewrite(list, rows, wanted(list, rows, look));
}

// Moves the window to what the list shows now, keeping the rows that stay and adding and dropping only those at its
// ends, so a scroll leaves the rows under the pointer, and a row being dragged, as they were.
export function moveWindow(list: HTMLElement, rows: LayerRow[], look: Look) {
  const cur = win;
  if (!cur || list.clientHeight === 0) return;
  const w = wanted(list, rows, look);
  if (same(w, cur)) return;
  if (w.first >= cur.last || w.last <= cur.first) return rewrite(list, rows, w);
  const els = rowEls(list);
  els.slice(0, Math.max(0, w.first - cur.first)).forEach(el => {
    el.remove();
  });
  els.slice(els.length - Math.max(0, cur.last - w.last)).forEach(el => {
    el.remove();
  });
  if (w.first < cur.first) els[0]?.insertAdjacentHTML('beforebegin', markup(rows, w.first, cur.first));
  if (w.last > cur.last) els[els.length - 1]?.insertAdjacentHTML('afterend', markup(rows, cur.last, w.last));
  pad(list, w, rows.length);
  win = w;
}

// Scrolls row `index` into view the least it takes (like scrollIntoView with block 'nearest'), and says whether the
// list moved. It works from the height of the whole list, so it needs no row to be in the page yet.
export function scrollToRow(list: HTMLElement, index: number) {
  const top = index * STRIDE,
    bottom = top + ROW_H,
    view = list.clientHeight,
    from = list.scrollTop;
  if (top < from) list.scrollTop = top;
  else if (bottom > from + view) list.scrollTop = bottom - view;
  return list.scrollTop !== from;
}

// Calls `redraw` once a frame at most while the list scrolls or changes size, which is when a different set of rows is
// in view. Both are events, so nothing runs while the list is left alone.
export function watchWindow(list: HTMLElement, redraw: () => void) {
  let frame = 0;
  const ask = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      redraw();
    });
  };
  list.addEventListener('scroll', ask, { passive: true });
  new ResizeObserver(ask).observe(list);
}

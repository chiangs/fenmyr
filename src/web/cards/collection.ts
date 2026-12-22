import { partName } from '../../shared/cardTypes.ts';
import type { Card, CardOf } from '../../shared/model.ts';
import { titleW } from '../canvas/render.ts';
import { byId, session } from '../core/state.ts';
import { cardEl } from '../ui/dom.ts';
import { drawKanban } from './kanban.ts';

// ---------- collections: a named header over a frame; cards inside stack in columns and the frame grows to fit ----------
export const COLLECTION_COLOURS: Record<string, string[]> = {
  pink: ['#f2a59a', '#ffe6e2'],
  butter: ['#f6c47a', '#fff0d9'],
  mint: ['#b5d69e', '#edf5e5'],
  lilac: ['#cdb8e6', '#f3edf9'],
  sky: ['#a9c9e6', '#e8f1f9'],
  peach: ['#dccdb8', '#f6f1ea'],
  white: ['#e4dfd8', '#f6f3ee'],
};

export const CW = 260;
export const CPAD = 14;
export const CGAP = 12;
export const CHEAD = 52;
export const KHEAD = 44;
// KHEAD: the row of column names a kanban carries under its title
export const collections = () => session.board.cards.filter(c => c.type === 'collection');

export const parentOf = (id: string) =>
  session.board.cards.find((s): s is CardOf<'collection'> => s.type === 'collection' && s.kids.includes(id));

// How tall each card is drawn when it is let grow to its words. Every height is written before any is read, so the page
// lays out once for all of them, not once for each: a read between two writes makes it lay out again.
function naturalHeights(items: readonly (readonly [Card, HTMLElement])[]) {
  const out = new Map<string, number>(),
    probes: { id: string; el: HTMLElement; body: HTMLElement; was: string }[] = [];
  for (const [c, el] of items) {
    if (out.has(c.id)) continue;
    if (c.type === 'image') {
      out.set(c.id, Math.round(CW * (c.h / c.w)));
      continue;
    }
    const body = ['note', 'checklist'].includes(c.type) ? el.querySelector('.card-content') : null;
    if (!(body instanceof HTMLElement)) {
      out.set(c.id, c.h);
      continue;
    }
    out.set(c.id, c.h); // stands until it is read below, and marks the card as taken, so a card listed twice isn't left at auto
    probes.push({ id: c.id, el, body, was: el.style.height });
    el.style.height = 'auto';
    body.style.height = 'auto';
  }
  // a card with no box (hidden in Layers, say) reads 0, which is no height, so it keeps the one it has
  for (const p of probes) if (p.body.offsetParent !== null) out.set(p.id, Math.max(64, p.body.offsetHeight));
  for (const p of probes) {
    p.el.style.height = p.was;
    p.body.style.height = '';
  }
  return out;
}

export const naturalHeight = (c: Card, el: HTMLElement) => naturalHeights([[c, el]]).get(c.id) ?? c.h;

// the cards of these collections, each with the height it is drawn at now, read in one go
export const drawnHeights = (sets: readonly CardOf<'collection'>[]) =>
  naturalHeights(
    sets.flatMap(s =>
      s.kids.flatMap((id): [Card, HTMLElement][] => {
        const c = byId(id),
          el = cardEl(id);
        return c && el ? [[c, el]] : [];
      }),
    ),
  );

// The little number on a collection's header and on each kanban column: the cards inside, or "inside / allowed" for a column with a limit.
export function countBadge(n: number, limit = 0) {
  const tip = limit ? `${n} of ${limit} allowed` : `${n} card${n === 1 ? '' : 's'}`,
    shown = limit ? `${n} / ${limit}` : String(n);
  return `<b class="kb-n" data-tip="${tip}">${shown}</b>`;
}

// the header's count follows the cards, and goes when the header or the count is switched off. Only the badge is touched, so a name being typed isn't disturbed.
function paintCount(s: CardOf<'collection'>, el: HTMLElement) {
  const head = el.querySelector('.collection-header'),
    old = head?.querySelector('.kb-n');
  if (!head) return;
  if (!s.count || s.head === false) return void old?.remove();
  const badge = countBadge(s.kids.length);
  if (old) old.outerHTML = badge;
  else head.insertAdjacentHTML('beforeend', badge);
}

// Where each card in a collection goes, and the collection's own size. With `measure`, heights come from the screen,
// a card it can't measure (not drawn yet) keeps its place, and a new card's column is kept. Without it, heights are
// the stored ones, so a new card's column is only a guess, left for the measured layout to make. Returns the cards it
// placed.
export function arrange(s: CardOf<'collection'>, cards: readonly Card[], measure?: (c: Card) => number | null) {
  const find = (id: string) => cards.find(c => c.id === id),
    height = measure ?? (c => (c.type === 'image' ? Math.round(CW * (c.h / c.w)) : c.h));
  s.kids = s.kids.filter(id => find(id) && id !== s.id);
  const cols = Math.max(1, s.cols || 1);
  s.cols = cols;
  s.w = s.cols * CW + (s.cols - 1) * CGAP + CPAD * 2;
  if (s.kanban) {
    s.colNames = Array.from(
      { length: s.cols },
      (_, i) => s.colNames?.[i] ?? `${partName('collection', 'colNames')} ${i + 1}`,
    );
    s.colLimit = Array.from({ length: s.cols }, (_, i) => s.colLimit?.[i] || 0);
  }
  const top = (s.head === false ? 0 : CHEAD) + (s.kanban ? KHEAD : 0),
    colH: number[] = Array(s.cols).fill(0),
    placed: Card[] = [];
  s.kids.forEach(id => {
    const c = find(id),
      h = c && height(c);
    if (!c || h == null) return;
    placed.push(c);
    if (c.type === 'image') {
      c.h = h;
    }
    // each card remembers its column (where you dropped it); new ones go in the shortest
    let k = s.colOf?.[id];
    if (k == null || k >= cols) {
      k = colH.indexOf(Math.min(...colH));
      if (measure) (s.colOf = s.colOf || {})[id] = k;
    }
    c.x = s.x + CPAD + k * (CW + CGAP);
    c.y = s.y + top + CPAD + (colH[k] ?? 0);
    c.w = CW;
    if (['note', 'checklist'].includes(c.type)) c.h = h;
    c.r = 0;
    colH[k] = (colH[k] ?? 0) + c.h + CGAP;
  });
  s.h = top + CPAD * 2 + Math.max(s.kanban ? 240 : 90, Math.max(...colH) - CGAP);
  return placed;
}

let layouts = 0;
// the cards their collection's last layout measured selected or typed in, when a note shows its empty name, taller
const measuredMarked = new Set<string>();
/** Goes up by one each time a collection is laid out, which measures each card in it again. */
export const layoutCount = () => layouts;
/** Whether a card's last layout measured it selected or typed in, so as tall as it is drawn then. */
export const laidMarked = (id: string) => measuredMarked.has(id);
/** For a board being left, whose card ids a card of the next board can share. */
export const forgetMeasured = () => measuredMarked.clear();

// `heights` is for a caller that lays out several collections, which reads all their cards at once (drawnHeights)
export function layoutCollection(s: CardOf<'collection'>, heights = drawnHeights([s])) {
  layouts++;
  const placed = arrange(s, session.board.cards, c => {
    if (session.sel.has(c.id) || session.editing === c.id) measuredMarked.add(c.id);
    else measuredMarked.delete(c.id);
    return heights.get(c.id) ?? null;
  });
  placed.forEach(c => {
    const el = cardEl(c.id);
    if (!el) return;
    Object.assign(el.style, {
      left: `${c.x}px`,
      top: `${c.y}px`,
      width: titleW(c),
      height: c.type === 'bigTitle' ? 'auto' : `${c.h}px`,
    });
    el.classList.add('inside');
  });
  const el = cardEl(s.id);
  // cards inside always sit on top of their collection (a card made before the collection would otherwise hide under it)
  if (el) {
    let after = el;
    s.kids.forEach(id => {
      const k = cardEl(id);
      if (k && k.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) {
        after.after(k);
        after = k;
      }
    });
  }
  if (el) {
    Object.assign(el.style, { left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px` });
    el.querySelector('.collection-empty')?.remove();
    paintCount(s, el);
    if (s.kanban) drawKanban(s, el);
    else if (!s.kids.length)
      el.querySelector('.card-content')?.insertAdjacentHTML(
        'beforeend',
        '<div class="collection-empty">Drop cards here</div>',
      );
  }
}

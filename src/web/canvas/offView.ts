// A card more than a window away from what the window shows is not drawn. It stays in the page with its box (the CSS is
// visibility: hidden), so everything that reads its size, its words or its rect gets the answer it gets for a card on
// screen, while painting, hit tests and the browser's layers skip it. Which cards is worked out from the board's
// numbers, not from the elements, so a pass costs about as much as a loop over the cards.
import type { Card, View } from '../../shared/model.ts';
import { assistiveOn, onAssistive } from '../app/assistive.ts';
import { cardsEl, world } from '../core/dom.ts';
import { whenSaved } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { cardEl } from '../ui/dom.ts';
import type { Drag } from './drag.ts';
import { watchTab } from './offViewTab.ts';

// An attribute and not a class: paintCard writes a card's whole className each time it draws it.
const ATTR = 'data-offview';

type Box = { l: number; t: number; r: number; b: number };
type Size = { w: number; h: number };

// the ids marked now, and each card's element as paintCard drew it, so a change finds its element without a search
const hidden = new Set<string>();
const els = new Map<string, HTMLElement>();
// off for the whole app (a screen reader needs every card in the page), and the pictures being taken just now
let allowed = true;
let holds = 0;
let size: Size | null = null;
// What the last pass kept drawn and at which zoom. A view that stays within a quarter of a window of it, and within
// a tenth of its zoom, leaves the answer as it was, so a wheel notch or a glide frame costs nothing.
let last: { need: Box; z: number; qx: number; qy: number } | null = null;
const ZOOM_SLACK = 0.1;
// While the page slides to a new view, session.view already holds where it ends but the board is drawn on its way
// there, so what must stay drawn is every place the window can be on that way.
let glide: Box | null = null;

// The page is drawn between where it was and session.view while #world has a transition set or running. A transition
// can be missing for a moment inside a slide (a view set back to where it started in the task that began the slide), so
// the setting counts as well as the transition. Clearing the setting doesn't end a running transition when a test delays
// them all, so a running one counts after it.
const sliding = () => world.style.transition !== '' || world.getAnimations().length > 0;
const drawing = () => allowed && holds === 0;
const windowSize = (): Size => (size ??= { w: Math.max(innerWidth, 320), h: Math.max(innerHeight, 240) });

// the part of the board a window shows at `v`
const windowOf = (v: View, s: Size): Box => ({
  l: -v.x / v.z,
  t: -v.y / v.z,
  r: (s.w - v.x) / v.z,
  b: (s.h - v.y) / v.z,
});
const union = (a: Box, b: Box): Box => ({
  l: Math.min(a.l, b.l),
  t: Math.min(a.t, b.t),
  r: Math.max(a.r, b.r),
  b: Math.max(a.b, b.b),
});
const within = (a: Box, b: Box, qx: number, qy: number) =>
  a.l >= b.l - qx && a.t >= b.t - qy && a.r <= b.r + qx && a.b <= b.b + qy;

// A card tilted or turned reaches as far as half its diagonal from its middle. A number that isn't one never hides a card.
function outside(c: Card, box: Box) {
  if (c.r || c.rot) {
    const half = Math.hypot(c.w, c.h) / 2,
      mx = c.x + c.w / 2,
      my = c.y + c.h / 2;
    return mx + half < box.l || mx - half > box.r || my + half < box.t || my - half > box.b;
  }
  return c.x + c.w < box.l || c.x > box.r || c.y + c.h < box.t || c.y > box.b;
}

function dragged(d: Drag | null): string[] {
  if (!d) return [];
  switch (d.mode) {
    case 'move':
      return d.start.map(s => s.c.id);
    case 'resize':
      return [d.id];
    case 'gresize':
    case 'mrotate':
      return d.items.map(i => i.c.id);
    case 'rotate':
      return [d.c.id];
    case 'pan':
    case 'wire':
    case 'drawbox':
    case 'bend':
    case 'turn':
    case 'rewire':
    case 'marquee':
      return [];
    default: {
      const unknown: never = d;
      return unknown;
    }
  }
}

// The cards that stay drawn however far they are: being edited, holding the focus (a hidden element loses it), or in
// the middle of a drag. The selection is read where it is, since a dozen places write it.
function pinned() {
  const ids = new Set(dragged(appState.drag));
  if (session.editing) ids.add(session.editing);
  const focus = document.activeElement?.closest('.card');
  if (focus instanceof HTMLElement && focus.dataset.id) ids.add(focus.dataset.id);
  return ids;
}

function elementOf(id: string) {
  const known = els.get(id);
  if (known?.isConnected) return known;
  const found = cardEl(id);
  if (found) els.set(id, found);
  else els.delete(id);
  return found;
}

function mark(id: string, on: boolean) {
  if (on) hidden.add(id);
  else hidden.delete(id);
  elementOf(id)?.toggleAttribute(ATTR, on);
}

function pass(need: Box, z: number, s: Size) {
  const mx = s.w / z,
    my = s.h / z;
  const keep: Box = { l: need.l - mx, t: need.t - my, r: need.r + mx, b: need.b + my };
  const pins = pinned(),
    hide: string[] = [],
    show: string[] = [];
  let was = 0;
  for (const c of session.board.cards) {
    const marked = hidden.has(c.id);
    if (marked) was++;
    const want = outside(c, keep) && !session.sel.has(c.id) && !pins.has(c.id);
    if (want !== marked) (want ? hide : show).push(c.id);
  }
  for (const id of hide) mark(id, true);
  for (const id of show) mark(id, false);
  // an id left behind by a card that has gone would stay for ever
  if (hidden.size > was - show.length + hide.length) {
    const here = new Set(session.board.cards.map(c => c.id));
    for (const id of hidden) if (!here.has(id)) hidden.delete(id);
  }
}

/** Works out which cards are drawn, from the cards' places and the view. A view that has moved little since the last
 *  pass leaves the answer as it was; `full` is for a change to the cards, which no view comparison can see. Runs at once,
 *  never later, because what it hides is what a person is about to click or type in. */
export function recount(full = false) {
  if (!session.board || !drawing()) return;
  const s = windowSize(),
    view = session.view;
  let need = windowOf(view, s);
  if (glide) {
    if (sliding()) need = glide = union(glide, need);
    else {
      glide = null;
      full = true;
    }
  }
  if (!full && last && Math.abs(view.z / last.z - 1) < ZOOM_SLACK && within(need, last.need, last.qx, last.qy)) return;
  pass(need, view.z, s);
  last = { need, z: view.z, qx: s.w / view.z / 4, qy: s.h / view.z / 4 };
}

/** The page is about to slide to another view over a transition, so session.view will name the end while the board is
 *  still drawn at the start. Call it before session.view is set; the end of the slide drops what it remembers. */
export function startGlide() {
  if (!session.board || !drawing()) return;
  const now = windowOf(session.view, windowSize());
  glide = glide ? union(glide, now) : now;
}

/** Called each time paintCard draws a card on the board: the mark follows the card through every redraw. */
export function cardDrawn(el: HTMLElement, id: string) {
  // a plan's preview paints copies that are not on the board
  if (el.parentElement !== cardsEl) return;
  els.set(id, el);
  el.toggleAttribute(ATTR, hidden.has(id));
}

/** The board is about to be drawn again from nothing. */
export function forgetCards() {
  els.clear();
  last = null;
}

/** Draws this card now, before something that needs it drawn (focus() does nothing on a card that is not). */
export function showCard(id: string) {
  if (hidden.has(id)) mark(id, false);
}

/** The cards that are selected are drawn now, wherever they are. */
export function showSelected() {
  for (const id of hidden) if (session.sel.has(id)) mark(id, false);
}

function sync() {
  if (drawing()) {
    recount(true);
    return;
  }
  for (const id of [...hidden]) mark(id, false);
  last = null;
}

/** Turns hiding off or on for the whole app, for a person whose screen reader needs every card in the page. */
export function setOffView(on: boolean) {
  allowed = on;
  sync();
}

/** Every card is drawn until the returned function is called, for a picture of the window. */
export function showAll() {
  holds++;
  sync();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds--;
    sync();
  };
}

export function initOffView() {
  // a screen reader reads the page and not the board's numbers, so while one runs every card is in it
  setOffView(!assistiveOn());
  onAssistive(on => setOffView(!on));
  watchTab(showCard);
  // a save that moves cards (a saveNow moves none) may carry one into or out of the window with no change to the view
  whenSaved(s => {
    if (!s.now) recount(true);
  });
  // the slide has ended, so the cards it passed can go
  world.addEventListener('transitionend', e => {
    if (e.target === world) recount(true);
  });
  addEventListener('resize', () => {
    size = null;
    last = null;
    recount(true);
  });
}

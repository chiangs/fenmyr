// Popups and menus: the one place that knows whether one is open, so a press that closes one isn't also taken as
// a click on what lies under it, and where the tools' popups open.
import { $ } from '../core/dom.ts';
import { GAP, place } from '../selbar/place.ts';

type Dismissal = { inside: string; isOpen: () => boolean; close: () => void };

const dismissals: Dismissal[] = [];
// popups that close by their own rules, only counted here
const others: (() => boolean)[] = [];
// popups that a press anywhere outside them removes
const transient = new Set<Element>();
// the button that opened a popup, when a second press on it is to close the popup and not open it again
const openedBy = new Map<Element, Element>();

type Press = { id: number; x: number; y: number; travel: number; release: (travel: number) => void };
const watchers: ((e: PointerEvent) => ((travel: number) => void) | null)[] = [];
let presses: Press[] = [];

/** Whether any popup or menu is open. */
export const menuOpen = () =>
  [...transient].some(p => p.isConnected) || dismissals.some(d => d.isOpen()) || others.some(isOpen => isOpen());

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  addEventListener(
    'pointerdown',
    e => {
      // watchers see the press before it closes anything, so menuOpen() still says what was open under it
      for (const watch of watchers) {
        const release = watch(e);
        if (release) presses.push({ id: e.pointerId, x: e.clientX, y: e.clientY, travel: 0, release });
      }
      const target = e.target instanceof Element ? e.target : null;
      for (const d of dismissals) if (d.isOpen() && !target?.closest(d.inside)) d.close();
      for (const p of transient)
        if (!p.isConnected || !target || !p.contains(target)) {
          // a press of the main button on what opened it leaves it for the click to close, which a removal here would
          // answer by opening it again
          if (p.isConnected && e.button === 0 && target && openedBy.get(p)?.contains(target)) continue;
          p.remove();
          transient.delete(p);
        }
    },
    true,
  );
  addEventListener(
    'pointermove',
    e => {
      for (const p of presses)
        if (p.id === e.pointerId) p.travel = Math.max(p.travel, Math.hypot(e.clientX - p.x, e.clientY - p.y));
    },
    true,
  );
  addEventListener(
    'pointerup',
    e => {
      const ended = presses.filter(p => p.id === e.pointerId);
      presses = presses.filter(p => p.id !== e.pointerId);
      for (const p of ended) p.release(Math.max(p.travel, Math.hypot(e.clientX - p.x, e.clientY - p.y)));
    },
    true,
  );
  addEventListener(
    'pointercancel',
    e => {
      presses = presses.filter(p => p.id !== e.pointerId);
    },
    true,
  );
}

/** While `isOpen` says so, a press anywhere outside `inside` (a CSS selector) calls `close`. */
export function closeOnOutsidePress(inside: string, isOpen: () => boolean, close: () => void) {
  listen();
  dismissals.push({ inside, isOpen, close });
}

/** Counts a popup that closes by its own rules as an open menu while `isOpen` says so. */
export function countAsMenu(isOpen: () => boolean) {
  others.push(isOpen);
}

/** Removes a popup that was just opened at the next press outside it. Given its `opener`, a press of the main button on
 *  that button leaves the popup alone, so the button's click can close it with `closeMenuOf`. */
export function removeOnOutsidePress(popup: Element, opener?: Element) {
  listen();
  for (const p of openedBy.keys()) if (!p.isConnected) openedBy.delete(p);
  if (opener) openedBy.set(popup, opener);
  // the press that opened it is still on its way
  setTimeout(() => {
    if (popup.isConnected) transient.add(popup);
  });
}

/** Removes the menu that `opener` opened, and says whether there was one: the click that finds it closes it and goes no
 *  further, so a second press on the button shuts its menu where the first opened it. */
export function closeMenuOf(opener: Element) {
  let closed = false;
  for (const [popup, by] of openedBy)
    if (by === opener && popup.isConnected) {
      popup.remove();
      transient.delete(popup);
      closed = true;
    }
  return closed;
}

/** Calls `watch` on every press, before any popup closes for it. When it returns a function, that runs at the
 *  release with the farthest the pointer travelled from the press, so a click can be told from a drag. */
export function watchPresses(watch: (e: PointerEvent) => ((travel: number) => void) | null) {
  listen();
  watchers.push(watch);
}

const EDGE = 10;

// Nudges a popup that was placed at the pointer back inside the window.
export function keepOnScreen(popup: HTMLElement) {
  const r = popup.getBoundingClientRect();
  if (r.bottom > innerHeight - EDGE) popup.style.top = `${Math.max(EDGE, innerHeight - r.height - EDGE)}px`;
  if (r.right > innerWidth - EDGE) popup.style.left = `${innerWidth - r.width - EDGE}px`;
}

// Where a button rests: a tool on its way to a new place as its side folds (ui/sideFold.ts) is drawn off it by `translate`
function restingBox(el: Element) {
  const r = el.getBoundingClientRect(),
    [x = 0, y = 0] = getComputedStyle(el)
      .translate.split(' ')
      .map(v => Number.parseFloat(v) || 0);
  return new DOMRect(r.x - x, r.y - y, r.width, r.height);
}

/** Opens a popup to the left of the tools panel, level with `button`, or with ··· while the button is tucked in it.
 *  It takes another side only when the window has no room on the left. The mode card waits under it, as CSS says. */
export function openLeftOfPanel(popup: HTMLElement, button: Element) {
  popup.classList.add('left-of-panel');
  const panel = $('tools').getBoundingClientRect(),
    b = restingBox(button.classList.contains('tb-over') ? $('tbMore') : button),
    at = place(
      { box: { l: panel.left, t: b.top, r: panel.right, b: b.bottom }, prefer: 'left' },
      { l: EDGE, t: EDGE, r: innerWidth - EDGE, b: innerHeight - EDGE },
      { w: popup.offsetWidth, h: popup.offsetHeight },
    );
  popup.style.left = `${Math.round(at.x)}px`;
  popup.style.top = `${Math.round(at.y)}px`;
}

/** Opens a popup on one side of `panel`, its top level with `button`. It is held by the edge nearest the panel, so words that
 *  grow once it is shown (see openBelow) grow away from it. */
export function openBeside(popup: HTMLElement, panel: Element, button: Element, side: 'left' | 'right') {
  const p = panel.getBoundingClientRect(),
    top = button.getBoundingClientRect().top;
  popup.style.left = side === 'left' ? 'auto' : `${Math.round(p.right + GAP)}px`;
  popup.style.right = side === 'left' ? `${Math.round(innerWidth - p.left + GAP)}px` : 'auto';
  popup.style.top = `${Math.round(Math.max(EDGE, Math.min(top, innerHeight - EDGE - popup.offsetHeight)))}px`;
}

/** Opens a popup under `button` with their right edges level, or above it when the window has no room below. It is
 *  held by its right edge because a menu's words can still grow once it is shown (⌘ becomes Ctrl), and it grows left. */
export function openBelow(popup: HTMLElement, button: Element) {
  const b = button.getBoundingClientRect(),
    h = popup.offsetHeight,
    fits = b.bottom + 8 + h <= innerHeight - EDGE;
  popup.style.left = 'auto';
  popup.style.right = `${Math.round(innerWidth - b.right)}px`;
  popup.style.top = `${Math.round(fits ? b.bottom + 8 : Math.max(EDGE, b.top - 8 - h))}px`;
}

/** Opens a popup above `button` with their right edges level, or below it when the window has no room above. */
export function openAbove(popup: HTMLElement, button: Element) {
  const b = button.getBoundingClientRect(),
    h = popup.offsetHeight,
    fits = b.top - 8 - h >= EDGE;
  popup.style.left = 'auto';
  popup.style.right = `${Math.round(innerWidth - b.right)}px`;
  popup.style.top = `${Math.round(fits ? b.top - 8 - h : b.bottom + 8)}px`;
}

/** Opens a fixed-position flyout beside `menu`: on its right, the side the Right arrow opens it towards, when the window has
 *  room there, else its left, above or below. Beside it the flyout's bottom edge is level with the menu's, so a menu opened up from the window's foot
 *  doesn't have its flyout run off that foot. */
export function openFlyout(flyout: HTMLElement, menu: HTMLElement) {
  const m = menu.getBoundingClientRect(),
    size = { w: flyout.offsetWidth, h: flyout.offsetHeight },
    frame = { l: EDGE, t: EDGE, r: innerWidth - EDGE, b: innerHeight - EDGE },
    at = place({ box: { l: m.left, t: m.top, r: m.right, b: m.bottom }, prefer: 'right' }, frame, size),
    beside = at.side === 'left' || at.side === 'right';
  flyout.style.left = `${Math.round(at.x)}px`;
  flyout.style.top = `${Math.round(beside ? Math.max(EDGE, m.bottom - size.h) : at.y)}px`;
}

export function showDialog(html: string, id?: string) {
  const wrap = document.createElement('div');
  if (id) wrap.id = id;
  wrap.className = 'tdlg-wrap';
  wrap.innerHTML = html;
  document.body.appendChild(wrap);
  return wrap;
}

import type { Card } from '../../shared/model.ts';
import { sitsIn } from '../../shared/processSeed.ts';
import { world } from '../core/dom.ts';
import { whenSaved } from '../core/history.ts';
import { session } from '../core/state.ts';
import { cardEl, oneIn } from '../ui/dom.ts';

// ---------- name tabs of nested sections. A section's name tab sits on its top edge, so a section started at the same
// corner as the one that holds it, as the first part named in a layout is, has its tab right over the outer one's. Each
// tab is moved to the right of the tabs of the sections that hold it when they would overlap. It is worked out from where
// the sections are and how big their tabs are, and left as a style on the card (--tab-shift, read by the tab's margin), so
// the board keeps nothing of it ----------
const SHIFT = '--tab-shift';
// the room kept between two tabs, in the same units as the tab's own size
const GAP = 4;

type Tab = { x0: number; x1: number; y0: number; y1: number };

const shiftOf = (el: HTMLElement) => Number.parseFloat(el.style.getPropertyValue(SHIFT)) || 0;
const area = (c: Card) => c.w * c.h;

// the tab's box on the board and where it would start with no shift. The tab grows from its bottom left corner as the
// board is zoomed out (--secz), so its size on the board is its own size times that.
function tabOf(c: Card, el: HTMLElement, secz: number) {
  const tab = oneIn(el, '.sec-name');
  if (!tab?.offsetWidth) return null;
  const free = c.x + tab.offsetLeft - shiftOf(el),
    bottom = c.y + tab.offsetTop + tab.offsetHeight;
  return { free, w: tab.offsetWidth * secz, y0: bottom - tab.offsetHeight * secz, y1: bottom };
}

function setShift(el: HTMLElement, by: number) {
  if (by === shiftOf(el)) return;
  if (by) el.style.setProperty(SHIFT, `${by}px`);
  else el.style.removeProperty(SHIFT);
}

/** Moves each section's name tab clear of the tabs of the sections that hold it, and puts back one that is no longer in the
 *  way. Reads the page only when a section holds another, so a board without nested sections costs a loop over its cards. */
function placeTabs() {
  if (!session.board) return;
  const sections = session.board.cards.filter(c => c.type === 'section' && !c.hidden),
    held = new Map(sections.map(s => [s, sections.filter(h => sitsIn(h, s))])),
    holding = new Set([...held.values()].flat()),
    secz = Number.parseFloat(world.style.getPropertyValue('--secz')) || 1,
    done = new Map<Card, Tab>();
  // a holder is always bigger, so by the time a section is placed the sections that hold it are
  for (const s of [...sections].sort((a, b) => area(b) - area(a))) {
    const el = cardEl(s.id),
      holders = held.get(s) ?? [];
    if (!el) continue;
    if (!holders.length && !holding.has(s)) {
      setShift(el, 0);
      continue;
    }
    const mine = tabOf(s, el, secz);
    if (!mine) continue;
    const over = holders
      .flatMap(h => done.get(h) ?? [])
      .filter(h => h.y0 < mine.y1 && mine.y0 < h.y1)
      .sort((a, b) => a.x1 - b.x1);
    let x0 = mine.free;
    // past the end of each tab it would be over, nearest first, so passing one never lands it on one already passed
    for (const h of over) if (x0 < h.x1 + GAP * secz && h.x0 < x0 + mine.w + GAP * secz) x0 = h.x1 + GAP * secz;
    setShift(el, x0 - mine.free);
    done.set(s, { x0, x1: x0 + mine.w, y0: mine.y0, y1: mine.y1 });
  }
}

let queued = false;

/** Places the tabs once the code that asked has finished: a redraw of every card asks for each section in turn. */
export function tabsSoon() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    placeTabs();
  });
}

export function initSectionTabs() {
  // each key typed in a tab is a save, and so is a move, a resize, an Undo and a section made or dropped
  whenSaved(tabsSoon);
}

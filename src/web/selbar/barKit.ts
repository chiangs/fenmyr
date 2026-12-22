import type { Card } from '../../shared/model.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { $ } from '../core/dom.ts';
import { remember, save, visitChange } from '../core/history.ts';
import { openColor } from '../ui/colorPicker.ts';
import { closestTo, htmlIn, oneIn } from '../ui/dom.ts';
import { CARET } from '../ui/dropdown.ts';
import { closeOnOutsidePress } from '../ui/popover.ts';
import { setSlider } from '../ui/slider.ts';
import { opensUp } from './float.ts';

// the bar's icons, drawn once the icon set has loaded
export let ICON: Record<string, string> = {};

// one undo step per visit to a dropdown: set on the first change, cleared when the dropdown closes
export const marks = { fs: false, sk: false, sp: false, sq: false, fill: false, corners: false };

// the first change in a dropdown visit makes the undo step
export function markOnce(k: keyof typeof marks) {
  if (marks[k]) return;
  remember();
  marks[k] = true;
}

// the dropdown whose changes are building one undo step
let visited: Element | null = null;

/** Makes a change from inside a dropdown whose every change, however far apart, undoes as one step until it closes. */
export function inVisit(from: Element, change: () => void) {
  const w = from.closest('.sb-popw');
  visitChange(w !== visited, change);
  visited = w;
}

/** Ends the visit once its dropdown has closed, however it closed: a pick, Esc, a press elsewhere, its own trigger or
 *  another dropdown opening. Runs every frame. */
export function endVisit() {
  if (visited && !visited.classList.contains('open')) visited = null;
}

// a slider and its number box sit side by side in a row: a change in one moves the other. Returns the one that changed,
// the slider, and the setting it's for (the attribute's value), or null when the event isn't from this pair.
export function syncPair(target: EventTarget | null, rangeAttr: string, numAttr: string) {
  const r = closestTo(target, `[${rangeAttr}], [${numAttr}]`, HTMLInputElement),
    row = r?.closest('.sbc-top'),
    rg = row?.querySelector(`[${rangeAttr}]`),
    nb = row?.querySelector(`[${numAttr}]`);
  if (!r || r.value === '' || !(rg instanceof HTMLInputElement) || !(nb instanceof HTMLInputElement)) return null;
  if (r === rg) nb.value = rg.value;
  else rg.value = nb.value;
  setSlider(rg, Number(rg.value));
  return { r, rg, key: r.getAttribute(rangeAttr) || r.getAttribute(numAttr) || '' };
}

// a little dropdown inside the bar (its options use the same buttons, so they work exactly like before). Its contents sit
// in a tooltip zone of their own, so a tip there is placed by its control and not past the whole bar's edge.
export const pop = (id: string, trig: string, body: string, tip: string, read?: string) => {
  const hasWords = trig.replace(/<[^>]*>/g, '').trim() !== '',
    label = read ?? (hasWords ? '' : tip),
    name = label ? ` aria-label="${label}"` : '';
  return `<span class="sb-popw" data-popw="${id}"><button class="sb-poptrig" data-pop="${id}" data-tip="${tip}" aria-expanded="false"${name}>${trig}</button><div class="sb-pop sb-pop-${id}" data-tip-zone="off">${body}</div></span>`;
};

// the dropdown is open or shut; its button says so, which is also when the shared tooltip keeps its words to itself
function setPopOpen(w: Element, open: boolean) {
  w.classList.toggle('open', open);
  oneIn(w, ':scope > [data-pop]')?.setAttribute('aria-expanded', String(open));
}

// a group that folds into the ··· menu when the bar runs out of room (higher numbers fold first, 0 last)
export const G = (fold: number, html: string) => `<span class="sb-g" data-fold="${fold}">${html}</span>`;

// Size and Align ▾ on a wireframe piece fold before the groups the bar had before them, so the picker, which narrows
// the room, tucks no more of those away than it did
export const FOLD_PIECE = 7;

export const SEP = '<span class="sb-sep"></span>';

export const btn = (a: string, icon: string, tip: string, on?: boolean, disabled?: boolean) => {
  const cls = on ? 'on' : '',
    svg = ICON[icon] ?? '',
    off = disabled ? ' disabled' : '';
  return `<button class="sb-ic ${cls}" data-sb="${a}" data-tip="${tip}" aria-label="${tip}"${off}>${svg}</button>`;
};

export const caret = () => CARET;

// Fill, Colour and Stroke all show a dot of their colour, so a glyph before it says which one this is. It takes the
// caret's place: with both, the wider triggers fold Fill off a phone's strip.
export const colourTrig = (glyph: string, dot: string) => {
  const g = Icon(glyph, { cls: 'sb-glyph' });
  return `${g}${dot}`;
};

// how far each key moves a slider, in its steps, as the browser moves one: Home and End go all the way, as the values
// are clamped to the slider's range
export const SLIDER_KEYS: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
  Home: -Infinity,
  End: Infinity,
};

// the bar's dropdowns: open on click (on the side of the bar with room), close on a pick or a click elsewhere
export function closeSbPops() {
  const was = document.querySelector('.sb-popw.open');
  htmlIn(document, '.sb-popw.open').forEach(w => {
    setPopOpen(w, false);
  });
  marks.fs = marks.sp = marks.sk = marks.sq = false;
  endVisit();
  if (was) $('selbar').dataset.key = '';
}

// the colour wheel for one of the bar's colour settings, on the side of the bar away from the selection
export function openBarColor(o: {
  title: string;
  hex: string;
  presets: string[];
  apply: (hex: string) => void;
  reset: () => void;
}) {
  const bar = $('selbar'),
    r = bar.getBoundingClientRect();
  closeSbPops();
  openColor({
    tint: true,
    boardColors: true,
    fromBar: true,
    at: { x: r.left + r.width / 2 - 140, y: opensUp(bar, 480) ? r.top - 480 : r.bottom + 12 },
    ...o,
  });
}

/** Gives the keyboard back to a bar button after its dropdown or picker closed, or to ··· when it folded in there. */
export function focusBar(sel: string) {
  const bar = $('selbar'),
    b = oneIn(bar, sel);
  (b?.closest('.sb-morebody') ? oneIn(bar, '[data-pop="more"]') : b)?.focus();
}

// the bar is rebuilt on the next frame
export const rebuildBar = () => {
  $('selbar').dataset.key = '';
};

// after a change made from the bar: the cards, then the bar
export function redraw(cs: Card[]) {
  cs.forEach(c => {
    renderCard(c);
  });
  selectOnly(cs.map(c => c.id));
  rebuildBar();
  save();
}

// the ··· menu that groups fold into, hidden while it holds none
export const moreHtml = () => {
  const more = pop('more', Icon('more', { cls: 'sb-l24' }), '<div class="sb-morebody"></div>', 'More');
  return `<span class="sb-sep sb-moresep"></span>${more}`;
};

// When the bar runs out of room (a narrow window, or bigger icons), groups move into the ··· menu, least important
// first, and then the label goes. The side panels paint over the board, so a bar wider than the room between them
// would lose its last buttons under one.
export function foldSelbar(bar: HTMLElement, room: number) {
  const body = bar.querySelector('.sb-morebody'),
    wrap = htmlIn(bar, '[data-popw="more"]')[0],
    sep = htmlIn(bar, '.sb-moresep')[0],
    label = oneIn(bar, ':scope > .sb-label');
  if (body && wrap && sep) {
    const groups = htmlIn(bar, '.sb-g').sort((a, b) => +(b.dataset.fold ?? 0) - +(a.dataset.fold ?? 0));
    // ··· takes room only once something folds into it
    wrap.hidden = sep.hidden = true;
    for (const g of groups) {
      if (bar.scrollWidth <= room) break;
      wrap.hidden = sep.hidden = false;
      htmlIn(g, ':scope > .sb-sep').forEach(x => {
        x.remove();
      });
      body.appendChild(g);
    }
    const empty = !body.children.length;
    wrap.hidden = empty;
    sep.hidden = empty;
  }
  if (label) label.hidden = bar.scrollWidth > room;
}

// pixel-snap: nudge each toolbar icon by the fraction of a screen pixel it sits off-grid, so its lines stay razor sharp
function snapIcons(root: HTMLElement) {
  const d = devicePixelRatio || 1;
  root.querySelectorAll('svg').forEach(svg => {
    svg.style.translate = '';
    const r = svg.getBoundingClientRect();
    if (!r.width) return;
    const fx = (Math.round(r.left * d) - r.left * d) / d,
      fy = (Math.round(r.top * d) - r.top * d) / d;
    if (Math.abs(fx) > 0.01 || Math.abs(fy) > 0.01) svg.style.translate = `${fx}px ${fy}px`;
  });
}

export const snapSoon = () =>
  requestAnimationFrame(() => {
    snapIcons($('tools'));
    snapIcons($('selbar'));
  });

export function initIcons() {
  ICON = {
    tags: Icon('tag'),
    tag: Icon('berry-label'),
    del: Icon('trash'),
    head: Icon('header'),
    color: Icon('palette'),
    name: Icon('name'),
    hex: Icon('hex'),
    crop: Icon('crop'),
    open: Icon('open'),
    link: Icon('link'),
    flip: Icon('refresh'),
    count: Icon('count'),
  };
  addEventListener('resize', snapSoon);
  setTimeout(snapSoon, 300);
}

export function initPops() {
  closeOnOutsidePress('.sb-popw', () => !!document.querySelector('.sb-popw.open'), closeSbPops);

  addEventListener(
    'keydown',
    e => {
      const open = document.querySelector('.sb-popw.open');
      if (e.key !== 'Escape' || !open) return;
      // focus inside the closing dropdown goes back to the button that opened it, not to the page
      const trigger = open.contains(document.activeElement) ? oneIn(open, ':scope > [data-pop]') : null;
      closeSbPops();
      trigger?.focus();
      e.stopPropagation();
    },
    true,
  );

  $('selbar').addEventListener(
    'click',
    e => {
      const w = closestTo(e.target, '[data-pop]')?.closest('.sb-popw');
      if (!w) return;
      e.stopImmediatePropagation();
      const was = w.classList.contains('open');
      htmlIn(document, '.sb-popw.open').forEach(x => {
        if (x === w || !x.contains(w)) setPopOpen(x, false);
      }); // a dropdown inside the ··· menu keeps the menu open
      if (was) return;
      setPopOpen(w, true);
      // a dropdown inside the ··· menu opens to its side
      const p = oneIn(w, ':scope > .sb-pop');
      if (p && !w.closest('.sb-morebody')) w.classList.toggle('down', !opensUp($('selbar'), p.offsetHeight + 14));
    },
    true,
  );
}

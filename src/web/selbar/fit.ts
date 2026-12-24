import { htmlIn, oneIn } from '../ui/dom.ts';
import { placeSegs } from '../ui/seg.ts';
import { keepFocus } from './barKeys.ts';
import { snapSoon } from './barKit.ts';
import { MAX_ROWS, type Part, type Rows, rowsFor } from './rows.ts';

/** One part of a set as it stands on the bar: a group, or the name. `width` is null until it has been seen, which the
 *  lists, drawn with every note and shown while it is typed in, are not before then. */
type Slot = { el: HTMLElement; key: string; rank: number | null; width: number | null };

/** What the page said about the bar's width when its markup was last written, so a change of room can be answered
 *  without reading it again. */
type Seen = {
  sets: HTMLElement[];
  slots: Slot[][];
  /** The crop bar's own buttons, on the row beside the sets. */
  loose: HTMLElement[];
  more: HTMLElement | null;
  gap: number;
  padding: number;
  /** How wide the loose buttons are, and ··· . */
  alone: number;
  dots: number;
  /** Whether this was the phone's layout, which changes every width. */
  phone: boolean;
};

const phone = () => document.body.classList.contains('phone');

let seen: Seen | null = null;
let fitted: { room: number; typing: boolean; least: number } | null = null;

/** The bar's markup was just written, so what it needs is worked out again at its next frame. */
export function unfit() {
  seen = null;
  fitted = null;
}

const span = (els: Element[]) => {
  const rs = els.map(e => e.getBoundingClientRect()).filter(r => r.width > 0);
  return rs.length ? Math.max(...rs.map(r => r.right)) - Math.min(...rs.map(r => r.left)) : 0;
};

// the width of a slot with ··· left out, which is counted once something tucks into it
const widthOf = (el: HTMLElement, more: HTMLElement | null) =>
  el.classList.contains('sb-g') ? span([...el.children].filter(c => c !== more)) : span([el]);

// Every part's natural width, read in one pass: the markup is as it was written, one row with nothing tucked, so
// nothing is shrunk or hidden.
function measure(bar: HTMLElement): Seen {
  // the markup is one row, so the bar is not stacked: a bar left stacked by the last selection has no padding of its own to
  // read, its rows have it
  bar.classList.remove('sb-stacked');
  const more = oneIn(bar, '[data-popw="more"]'),
    style = getComputedStyle(bar),
    sets = htmlIn(bar, ':scope > .sb-row > .sb-set'),
    loose = htmlIn(bar, ':scope > .sb-row > :not(.sb-set, .sb-plate)'),
    typing = bar.classList.contains('typing');
  const slots = sets.map(s =>
    htmlIn(s, ':scope > *').map((el): Slot => {
      const fold = el.dataset.fold,
        shown = typing || !el.classList.contains('sb-typing');
      return {
        el,
        key: el.dataset.bar ?? 'name',
        rank: fold === undefined ? null : Number(fold),
        width: shown ? widthOf(el, more) : null,
      };
    }),
  );
  return {
    sets,
    slots,
    loose,
    more,
    gap: Number.parseFloat(style.columnGap) || 0,
    padding: (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0),
    alone: span(loose),
    dots: more?.getBoundingClientRect().width ?? 0,
    phone: phone(),
  };
}

// a row or a set holds these, in this order: only what is out of place is moved
function reconcile(parent: Element, wanted: readonly Element[]) {
  let at = parent.firstElementChild;
  for (const el of wanted) {
    if (el === at) at = at.nextElementSibling;
    else parent.insertBefore(el, at);
  }
}

// A row of a stacked bar is a panel (web/style.css): it has a plate under it for its shadow, and strips over the 6 px to the rows
// beside it, as wide as the two rows are, so a bar held by the pointer on one row is held as it crosses to the next. Which side of
// a row each strip is on follows the order the rows are shown in, which the stylesheet turns, so only their widths are set here.
function panels(rows: HTMLElement[]) {
  for (const row of rows) {
    if (row.querySelector(':scope > .sb-plate')) continue;
    const plate = document.createElement('i');
    plate.className = 'sb-plate';
    plate.setAttribute('aria-hidden', 'true');
    row.append(plate);
  }
  const widths = rows.map(row => row.getBoundingClientRect().width);
  const shared = (i: number, j: number) => `${Math.min(widths[i] ?? 0, widths[j] ?? 0)}px`;
  rows.forEach((row, i) => {
    row.style.setProperty('--sb-next', i + 1 < rows.length ? shared(i, i + 1) : '0px');
    row.style.setProperty('--sb-prev', i > 0 ? shared(i, i - 1) : '0px');
  });
}

const rowsNow = (bar: HTMLElement, sets: HTMLElement[]) =>
  htmlIn(bar, ':scope > .sb-row').map(r => htmlIn(r, ':scope > .sb-set').map(s => sets.indexOf(s)));

// Puts the bar as `out` says, moving only what is different. Returns whether it did.
function arrange(bar: HTMLElement, s: Seen, out: Rows, showMore = false) {
  const wanted = out.rows.map(r => r.filter(i => i < s.sets.length)),
    body = oneIn(bar, '.sb-morebody'),
    name = s.slots[0]?.find(p => p.key === 'name')?.el,
    inMore = body ? htmlIn(body, ':scope > .sb-g').map(g => g.dataset.bar) : [],
    hidden = !showMore && out.tucked.length === 0;
  const same =
    JSON.stringify(wanted) === JSON.stringify(rowsNow(bar, s.sets)) &&
    JSON.stringify(out.tucked) === JSON.stringify(inMore) &&
    (!name || name.hidden === out.hideName) &&
    (!s.more || s.more.hidden === hidden);
  if (same) return false;
  keepFocus(bar, () => {
    const rows = htmlIn(bar, ':scope > .sb-row');
    while (rows.length < wanted.length) {
      const row = document.createElement('span');
      row.className = 'sb-row';
      bar.append(row);
      rows.push(row);
    }
    wanted.forEach((at, j) => {
      const row = rows[j],
        last = j === wanted.length - 1;
      if (row) reconcile(row, [...at.flatMap(i => s.sets[i] ?? []), ...(last ? s.loose : [])]);
    });
    for (const row of rows.slice(wanted.length)) row.remove();
    const tucked = new Set(out.tucked);
    s.sets.forEach((set, i) => {
      reconcile(
        set,
        (s.slots[i] ?? []).filter(p => !tucked.has(p.key)).map(p => p.el),
      );
    });
    const by = new Map(s.slots.flat().map(p => [p.key, p.el]));
    if (body)
      reconcile(
        body,
        out.tucked.flatMap(k => by.get(k) ?? []),
      );
    if (s.more) s.more.hidden = hidden;
    if (name) name.hidden = out.hideName;
    bar.classList.toggle('sb-stacked', wanted.length > 1);
    if (wanted.length > 1) panels(rows.slice(0, wanted.length));
    placeSegs(bar);
  });
  return true;
}

// the layout the measured widths make in this room
const layout = (s: Seen, room: number, typing: boolean, onPhone: boolean, least = 1): Rows => {
  // the lists a note shows while it is typed in take their width once they are there
  for (const p of s.slots.flat()) if (p.width === null && typing) p.width = widthOf(p.el, s.more);
  const sets = s.slots.map(set =>
    set.flatMap((p): Part[] => {
      const shown = p.width !== null && (typing || !p.el.classList.contains('sb-typing'));
      return shown ? [{ key: p.key, rank: p.rank, width: p.width ?? 0 }] : [];
    }),
  );
  if (s.alone) sets.push([{ key: 'crop', rank: null, width: s.alone }]);
  return rowsFor({
    sets,
    gap: s.gap,
    padding: s.padding,
    more: s.dots,
    room,
    maxRows: onPhone || s.loose.length ? 1 : MAX_ROWS,
    least,
  });
};

// whether the bar can be read and changed now: it waits for an open dropdown to close, and for the bar to be on screen
const ready = (bar: HTMLElement) => !bar.querySelector('.sb-popw.open') && bar.getClientRects().length > 0;

// what the bar measured, read again when the markup is new or the layout changed under it
function seenOf(bar: HTMLElement) {
  if (seen && seen.phone !== phone()) {
    // the widths were read in the other layout: the bar goes back to the one row the markup was, to be read again
    arrange(bar, seen, { rows: [seen.sets.map((_, i) => i)], tucked: [], hideName: false }, true);
    seen = null;
    fitted = null;
  }
  seen = seen ?? measure(bar);
  return seen;
}

/** How many rows the bar would take in this room, 0 when it can't be read now. It changes nothing, so the page can ask it
 *  for more than one room while it works out where the bar goes. */
export function rowsIn(bar: HTMLElement, room: number) {
  if (!ready(bar)) return 0;
  return layout(seenOf(bar), room, bar.classList.contains('typing'), phone()).rows.length;
}

/** Works out the bar's rows and what tucks into ··· for this room, and puts the bar so, in at least `least` rows. It
 *  measures the bar once, when its markup is new, and after that only moves what the room, the least rows, typing in a
 *  note or the phone switch changes, so a frame with nothing new reads and writes nothing. */
export function fitSelbar(bar: HTMLElement, room: number, least = 1) {
  if (!ready(bar)) return;
  const typing = bar.classList.contains('typing'),
    onPhone = phone();
  if (
    seen &&
    fitted &&
    seen.phone === onPhone &&
    fitted.typing === typing &&
    fitted.least === least &&
    Math.abs(fitted.room - room) <= 1
  )
    return;
  const s = seenOf(bar);
  fitted = { room, typing, least };
  if (arrange(bar, s, layout(s, room, typing, onPhone, least))) snapSoon();
}

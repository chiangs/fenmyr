import type { Card } from '../../shared/model.ts';
import { canTurn, realBox, tiltOf } from '../canvas/handles.ts';
import { wireGeom } from '../canvas/wires.ts';
import { $, stage } from '../core/dom.ts';
import { session } from '../core/state.ts';
import { freeOf } from '../myra/chatRules.ts';
import { chatOverBoard, setModeBar } from '../myra/chatWindow.ts';
import { type BarContext, findContext } from './context.ts';
import { type Anchor, type Box, GAP, place } from './place.ts';
import { barHeight, MAX_ROWS } from './rows.ts';

/** The stage pixels a bar spans from top to bottom. */
type Row = { t: number; b: number };

// the turn dot stands this far above a selection on screen, at any zoom
const TURN_DOT = 42;

// a wire's end dot is this big on the board, so it grows with the zoom, and so does the room the bar leaves it
const END_DOT = 6;

const onPhone = () => document.body.classList.contains('phone');

const snap = (v: number) => {
  const d = devicePixelRatio || 1;
  return Math.round(v * d) / d;
};

const toStage = (p: { x: number; y: number }) => {
  const { x, y, z } = session.view;
  return { x: p.x * z + x, y: p.y * z + y };
};

// the selected cards' outline on the board, each turned card counted by the box around it
function worldBox(cs: readonly Card[]): Box {
  const box = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
  for (const c of cs) {
    const { w, h } = realBox(c),
      a = (tiltOf(c) * Math.PI) / 180,
      cos = Math.abs(Math.cos(a)),
      sin = Math.abs(Math.sin(a)),
      hw = (w * cos + h * sin) / 2,
      hh = (w * sin + h * cos) / 2,
      cx = c.x + w / 2,
      cy = c.y + h / 2;
    box.l = Math.min(box.l, cx - hw);
    box.t = Math.min(box.t, cy - hh);
    box.r = Math.max(box.r, cx + hw);
    box.b = Math.max(box.b, cy + hh);
  }
  return box;
}

function anchorFor(ctx: BarContext): Anchor {
  switch (ctx.kind) {
    case 'selection': {
      const w = worldBox(ctx.cards),
        lt = toStage({ x: w.l, y: w.t }),
        rb = toStage({ x: w.r, y: w.b }),
        // The bar never covers the dot, so turning still works. The room is kept whenever the selection has a dot, not
        // only while it is up: it hides under a press or an edit, and the bar would drop and then jump back.
        dot = canTurn(ctx.cards) ? TURN_DOT : 0;
      return { box: { l: lt.x, t: lt.y - dot, r: rb.x, b: rb.y }, prefer: 'above' };
    }
    case 'wire': {
      const g = wireGeom(ctx.wire, ...ctx.ends),
        p = toStage(g.handle),
        route = [g.p0, g.p2, g.handle, ...(g.pts ?? [])].map(toStage),
        xs = route.map(q => q.x),
        ys = route.map(q => q.y),
        r = END_DOT * session.view.z,
        whole = { l: Math.min(...xs) - r, t: Math.min(...ys) - r, r: Math.max(...xs) + r, b: Math.max(...ys) + r };
      return {
        box: { l: p.x, t: p.y, r: p.x, b: p.y },
        prefer: Math.abs(g.n.y) >= Math.abs(g.n.x) ? 'above' : 'left',
        whole,
      };
    }
    case 'find': {
      const d = $('dock').getBoundingClientRect(),
        s = stage.getBoundingClientRect();
      return {
        box: { l: d.left - s.left, t: d.top - s.top, r: d.right - s.left, b: d.bottom - s.top },
        prefer: 'above',
      };
    }
    default: {
      const unknown: never = ctx;
      return unknown;
    }
  }
}

const rectsIn = (id: string) =>
  [...(document.getElementById(id)?.children ?? [])]
    // a widget fading out as its side folds (ui/sideFold.ts) covers nothing any more
    .filter(el => el.checkVisibility() && !el.classList.contains('fold-out'))
    .map(el => el.getBoundingClientRect())
    .filter(r => r.width && r.height);

// The open Pieces picker counts as a side column on the side it docked, or as a floor when it is a sheet across the
// bottom, so the selection bar keeps clear of it. Given the bar's row, a side column counts only where the picker
// comes within a gap of that row: docked top-aligned beside a screen taller than it, it leaves the bar under the screen
// the whole width. The bar above a screen ends exactly a gap over the picker's top, and the page rounds the picker's
// top to a 64th of a pixel, so a pixel of slack keeps the two from meeting by a rounding. The mode bar sits over the
// bottom bar, below it, and stays put.
function pickerColumn(placing?: HTMLElement, row?: Row): { l: number[]; r: number[]; b: number[] } {
  const p = document.getElementById('piecePick');
  if (!p || p === placing || placing?.id === 'modebar' || p.hidden || onPhone()) return { l: [], r: [], b: [] };
  const r = p.getBoundingClientRect(),
    s = stage.getBoundingClientRect(),
    side = p.dataset.dock === 'left' || p.dataset.dock === 'right',
    near = GAP - 1,
    reaches = !row || (r.top - s.top < row.b + near && r.bottom - s.top > row.t - near);
  if (side && !reaches) return { l: [], r: [], b: [] };
  if (p.dataset.dock === 'left') return { l: [r.right - s.left + GAP], r: [], b: [] };
  if (p.dataset.dock === 'right') return { l: [], r: [r.left - s.left - GAP], b: [] };
  return { l: [], r: [], b: [r.top - s.top - GAP] };
}

// What the part of the board nothing else covers is made of, in stage pixels: right of the left widgets, left of the right
// ones, the tools and the mode card beside them, under the header and its saved line, above the bottom bar and the mode bar
// on it (unless that is the bar being placed). Read from the screen, so moved widgets, a folded tray and a prototype's
// narrower board all count.
type Edges = { l: number; top: number; topUnder: number; beside: number; clear: number; b: number };

function readEdges(placing?: HTMLElement, row?: Row): Edges {
  const s = stage.getBoundingClientRect(),
    picker = pickerColumn(placing, row),
    head = [document.querySelector('.top'), document.getElementById('saved')]
      .filter(el => el?.checkVisibility())
      .map(el => el?.getBoundingClientRect().bottom ?? 0),
    column = [document.getElementById('tools'), document.getElementById('modeCard')]
      .filter((el): el is HTMLElement => !!el?.checkVisibility())
      .map(el => el.getBoundingClientRect())
      .filter(r => r.height),
    floor = [document.getElementById('dock'), document.getElementById('modebar')]
      .filter((el): el is HTMLElement => !!el && el !== placing)
      .map(el => el.getBoundingClientRect())
      .filter(r => r.height)
      .map(r => r.top - s.top - GAP);
  const l = Math.max(
      GAP,
      ...rectsIn('side')
        .filter(r => r.right > s.left)
        .map(r => r.right - s.left + GAP),
      ...picker.l,
    ),
    rightOf = (rects: DOMRect[]) =>
      Math.min(s.width - GAP, ...rects.filter(r => r.left < s.right).map(r => r.left - s.left - GAP), ...picker.r),
    top = (bottoms: number[]) => Math.max(GAP, ...bottoms.map(b => b - s.top + GAP));
  return {
    l,
    top: top(head),
    topUnder: top([...head, ...column.map(r => r.bottom)]),
    beside: rightOf([...rectsIn('sideR'), ...column]),
    clear: rightOf(rectsIn('sideR')),
    b: Math.min(s.height - GAP, ...floor, ...picker.b),
  };
}

// A bar the tools and the card leave too little board for beside them, as on a narrow prototype board, goes under them
// instead, when it is as wide as it is.
function frameOf(e: Edges, width?: number): Box {
  const under = width !== undefined && e.beside < e.clear && e.beside - e.l < width;
  return { l: e.l, t: under ? e.topUnder : e.top, r: under ? e.clear : e.beside, b: e.b };
}

const readFrame = (placing?: HTMLElement, row?: Row): Box => frameOf(readEdges(placing, row), placing?.offsetWidth);

/** How wide the bar may grow: the free view on its row. */
const roomOf = (e: Edges) => e.beside - e.l;

/** The free view less an open chat, in stage pixels, for something docked beside a card on the board. */
export function dockFrame(docking: HTMLElement): Box {
  const s = stage.getBoundingClientRect(),
    chat = chatOverBoard();
  return freeOf(
    readFrame(docking),
    chat && { l: chat.l - s.left, t: chat.t - s.top, r: chat.r - s.left, b: chat.b - s.top },
  );
}

// a row no picker reaches
const NO_ROW: Row = { t: Infinity, b: -Infinity };

// The row of a bar h tall, from where it goes when the picker docked beside a screen is left out. Beside a selection the
// bar sits above or below it, so the row holds once the picker narrows the room. None without such a picker, so the bar
// reads the frame once a frame.
function barRow(bar: HTMLElement, anchor: Anchor, h: number): Row | undefined {
  const p = document.getElementById('piecePick');
  if (!p || p.hidden || (p.dataset.dock !== 'left' && p.dataset.dock !== 'right')) return undefined;
  const at = place(anchor, readFrame(bar, NO_ROW), { w: bar.offsetWidth, h });
  return { t: at.y, b: at.y + h };
}

/** How the page lays the bar out: how many rows it takes in a room, and the layout for a room in at least so many rows. */
type BarFit = { rows: (room: number) => number; apply: (room: number, least: number) => void };

// What the bar was last laid out for, so a bar drawn again while it is paused is laid out for the room it had, as nothing
// reads the frame then.
const laidFor = new WeakMap<HTMLElement, { room: number; rows: number }>();

// The rows a bar was placed with, which it takes at least while it is held: one row given back by its own spot would stand
// where its room was never read. Only a bar placed anew sets it, so a held bar's rows from a narrower window go back
// when the room does.
const placedWith = new WeakMap<HTMLElement, number>();

// Reads the edges of the free view on the row a bar of `least`, then more, up to MAX_ROWS rows would stand on, and stops
// at the first whose room holds the rows the bar then needs. The row hangs on the height, which hangs on the rows, so this
// asks what each would be and never what the bar is now, which would let the room and the rows feed each other: a bar
// that fits one row above a screen stays there and isn't put under it, in the picker's rows, by a height it never takes.
// The bar then takes the rows the edges were read for, even where the room there holds it in fewer: it is put where a bar
// of that height goes, and one row there would stand where the room was not read. A frame with no picker beside the bar
// has one room for every height.
function edgesFor(
  bar: HTMLElement,
  rowAt: (h: number) => Row | undefined,
  fit?: BarFit,
  least = 1,
): { e: Edges; rows: number } {
  let rows = Math.min(least, MAX_ROWS),
    row = rowAt(barHeight(rows)),
    e = readEdges(bar, row);
  if (fit && row)
    while (rows < MAX_ROWS && fit.rows(roomOf(e)) > rows) {
      rows += 1;
      row = rowAt(barHeight(rows));
      e = readEdges(bar, row);
    }
  const room = roomOf(e);
  fit?.apply(room, rows);
  if (fit) laidFor.set(bar, { room, rows });
  return { e, rows };
}

const writeData = (el: HTMLElement, key: 'side' | 'stuck', value: string) => {
  if (el.dataset[key] !== value) el.dataset[key] = value;
};

// what a bar was placed beside, so a bar held in place never stays put for something else: the crop bar is a bar of
// its own, beside the picture's whole frame
const placedFor = new WeakMap<HTMLElement, string>();
const whatOf = (ctx: BarContext) => {
  switch (ctx.kind) {
    case 'selection':
      return `${ctx.cards.map(c => c.id).join()}${ctx.crop ? ' crop' : ''}`;
    case 'wire':
      return `wire ${ctx.wire.id}`;
    case 'find':
      return 'find';
    default: {
      const unknown: never = ctx;
      return unknown;
    }
  }
};

// The bars the pointer has moved on or pressed since they were last placed. One that appears under a pointer at rest is
// not in use yet, so it still goes where the board around it sends it, as when the Pieces picker closes.
const touched = new WeakSet<HTMLElement>();
const heard = new WeakSet<HTMLElement>();
function hear(bar: HTMLElement) {
  if (heard.has(bar)) return;
  heard.add(bar);
  const touch = () => touched.add(bar);
  bar.addEventListener('pointermove', touch);
  bar.addEventListener('pointerdown', touch);
}

// A bar in use stays where it is, as an open popover does: with the pointer on it or on one of its dropdowns, or the
// keyboard on one of its controls. A change it makes can move what it is for (a wire's new shape moves its middle, a
// bigger font a card's top), and a bar that followed would jump from under the pointer. It goes to its new place once
// the pointer leaves it.
const inUse = (bar: HTMLElement) =>
  (touched.has(bar) && bar.matches(':hover')) || !!bar.querySelector(':focus-visible');

// The bar's height when it was last placed, so a held bar whose rows change can keep the edge nearest its card
const heightAt = new WeakMap<HTMLElement, number>();

// the bar grows toward the side away from its card: upward above it, whose rows then stack with the start of the order
// at the bottom, and downward everywhere else
const growsUp = (bar: HTMLElement) => bar.dataset.side === 'above' && !bar.dataset.stuck;

// where the bar was put, as written to its translate
function putAt(bar: HTMLElement): { x: number; y: number } | null {
  const [x, y] = bar.style.translate.split(' ').map(v => Number.parseFloat(v));
  return x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y) ? null : { x, y };
}

// On a phone the bar is the strip in the bottom bar: the room is the dock's, beside Myra.
function phoneRoom() {
  const s = stage.getBoundingClientRect(),
    m = document.getElementById('mPill')?.getBoundingClientRect();
  return Math.max(260, (m && m.left > s.left ? m.left - 16 : s.right - 16) - (s.left + 16));
}

/** Puts the bar beside what it is for, or holds it where it is while it is in use, after `fit` has divided the bar into
 *  rows for the room its row has: the bar is placed by the height that leaves it. It writes only what changed, and reads
 *  nothing while paused, when it fades out where it is. On a phone the bar is the strip in the bottom bar, so it is left
 *  where the dock puts it, and `fit` is given the strip's room. */
export function floatBar(bar: HTMLElement, ctx: BarContext | null, paused: boolean, fit?: BarFit) {
  if (onPhone()) {
    if (bar.style.translate) bar.style.translate = '';
    delete bar.dataset.side;
    delete bar.dataset.stuck;
    bar.classList.remove('paused');
    if (ctx) fit?.apply(phoneRoom(), 1);
    return;
  }
  if (paused) {
    bar.classList.add('paused');
    // a bar drawn again for another selection as it fades out is laid out for the room it had, not left as one row
    const last = laidFor.get(bar);
    if (ctx && last) fit?.apply(last.room, last.rows);
    return;
  }
  if (!ctx) return;
  hear(bar);
  const what = whatOf(ctx),
    spot = placedFor.get(bar) === what && inUse(bar) ? putAt(bar) : null;
  if (spot) {
    // A bar in use stays where it is, kept inside the free board as the selection scrolls away or the window narrows.
    // The frame is read on the bar's own row, as it was placed: the Pieces picker docked beside a screen reaches only the
    // rows beside it, and a frame that counted it on every row pushed the bar under the screen sideways as soon as the
    // pointer came onto it. When its rows change the edge nearest the card stays, so a control under the pointer does.
    const was = heightAt.get(bar) ?? bar.offsetHeight,
      { e } = edgesFor(
        bar,
        h => (growsUp(bar) ? { t: spot.y + was - h, b: spot.y + was } : { t: spot.y, b: spot.y + h }),
        fit,
        placedWith.get(bar),
      );
    const w = bar.offsetWidth,
      h = bar.offsetHeight,
      f = frameOf(e, w),
      y = growsUp(bar) ? spot.y + was - h : spot.y,
      at = `${snap(Math.max(f.l, Math.min(f.r - w, spot.x)))}px ${snap(Math.max(f.t, Math.min(f.b - h, y)))}px`;
    if (bar.style.translate !== at) bar.style.translate = at;
    heightAt.set(bar, h);
    bar.classList.remove('paused');
    return;
  }
  const anchor = anchorFor(ctx),
    { e, rows } = edgesFor(bar, h => barRow(bar, anchor, h), fit);
  const w = bar.offsetWidth,
    h = bar.offsetHeight,
    p = place(anchor, frameOf(e, w), { w, h }),
    at = `${snap(p.x)}px ${snap(p.y)}px`;
  if (bar.style.translate !== at) bar.style.translate = at;
  heightAt.set(bar, h);
  placedWith.set(bar, rows);
  placedFor.set(bar, what);
  touched.delete(bar);
  writeData(bar, 'side', p.side);
  writeData(bar, 'stuck', p.stuck ?? '');
  bar.classList.remove('paused');
}

/** Holds the mode card, drawing's bar or the Wireframe tools, 12 px left of the tools panel and level with its top,
 *  where the panel's pickers open, in window pixels as it sits outside the board. Where its column would cover the
 *  header or a tool's hint, as in a narrow window, it starts 12 px under them instead. On a phone it is the strip in the
 *  bottom bar, so it is left where the dock puts it. */
export function floatModeCard() {
  const card = $('modeCard');
  if (onPhone()) {
    if (card.style.translate) card.style.translate = '';
    return;
  }
  // with no mode on it holds nothing, and reads no layout, so a frame of a zoom or a drag pays nothing for it
  if ($('drawbar').hidden && $('screenbar').hidden) return;
  const panel = $('tools').getBoundingClientRect(),
    r = panel.left - GAP,
    l = r - card.offsetWidth,
    under = [document.querySelector('.top'), $('saved'), $('placeHint')]
      .filter((el): el is Element => !!el?.checkVisibility())
      .map(el => el.getBoundingClientRect())
      .filter(b => b.width && b.left < r && b.right > l)
      .map(b => b.bottom + GAP),
    at = `${snap(l)}px ${snap(Math.max(panel.top, ...under))}px`;
  if (card.style.translate !== at) card.style.translate = at;
}

/** Holds the mode bar, find's, 12 px over the bottom bar and in its middle, pinned to it, not the board, so no gesture
 *  moves it. It lifts Myra's bubble, her timer and a wide chat by its height. */
export function floatModeBar() {
  const bar = $('modebar'),
    ctx = findContext(),
    shown = ctx && !onPhone() && !stage.classList.contains('doc-open'),
    lift = shown ? bar.offsetHeight + GAP : 0;
  if (document.body.style.getPropertyValue('--mode-h') !== `${lift}px`)
    document.body.style.setProperty('--mode-h', `${lift}px`);
  floatBar(bar, ctx, false);
  setModeBar(lift);
}

/** Whether a popup h px tall opens above the bar: on the side away from what the bar is for, unless only the other
 *  side has room on screen. A popup stands off its own trigger, so with one given the room is counted from that
 *  trigger's row: from a row below the first there is more room above than the bar's top says, and from one above the
 *  last more below, and the popup may cover the bar's other rows but not the card when there is room on the far side. */
export function opensUp(bar: HTMLElement, h: number, from?: Element | null) {
  const r = bar.getBoundingClientRect(),
    t = from?.getBoundingClientRect(),
    pad = Number.parseFloat(getComputedStyle(bar).paddingTop) || 0,
    up = (t ? t.top - pad : r.top) - h >= GAP,
    down = (t ? t.bottom + pad : r.bottom) + h <= innerHeight - GAP;
  return bar.dataset.side !== 'below' && bar.dataset.stuck !== 'top' ? up || !down : up && !down;
}

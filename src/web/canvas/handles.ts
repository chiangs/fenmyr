import { typesWith } from '../../shared/cardTypes.ts';
import type { Card, View } from '../../shared/model.ts';
import { cropping } from '../cards/crop.ts';
import { layoutAll } from '../cards/kanban.ts';
import { clamp } from '../core/base.ts';
import { stage, world } from '../core/dom.ts';
import { appState, byId, session } from '../core/state.ts';
import { freeOf, type Rect } from '../myra/chatRules.ts';
import { chatOverBoard } from '../myra/chatWindow.ts';
import { drawOn } from '../tools/draw.ts';
import { vec } from '../tools/penEdit.ts';
import { whileLooking } from '../ui/away.ts';
import { cardEl } from '../ui/dom.ts';
import { boxOf, nearestEmptySpot } from './emptySpot.ts';
import { recount, startGlide } from './offView.ts';
import { applyView } from './view.ts';

let rh: HTMLElement;
export let rhEl: HTMLElement;

// what the resize corner is on: a card's id, 'g:' and a group's id, or 'm' for several things
export let rhFor: string | null = null;

export const realBox = (k: Card) => {
  const el = k.type === 'bigTitle' ? cardEl(k.id) : null;
  return { w: el?.offsetWidth || k.w, h: el?.offsetHeight || k.h };
};
export let mrot: HTMLElement;

export const ROT_FIXED = typesWith('noRotate');
// a group you turned: { key, anchor } (the dot stays on the piece that was on top)
export const selKey = (cs: Card[]) =>
  cs
    .map(k => k.id)
    .sort()
    .join();

// The angle a card is drawn at: its tilt, and a wireframe piece's turn. body.neat sits every card straight but a stamp, and
// a stamp nobody has turned stands upright.
const drawnAt = (k: Card, tilt = k.r) => {
  if (k.type === 'stamp') return k.tilted ? tilt || 0 : 0;
  return document.body.classList.contains('neat') ? 0 : (k.rot || 0) + (tilt || 0);
};
export const tiltOf = (k: Card) => drawnAt(k, ROT_FIXED.includes(k.type) ? 0 : k.r);

// which piece carries the dot: one thing is itself; for several, the one on top (and it keeps the dot after you turn them)
export function anchorOf(cs: Card[]): Card | undefined {
  if (cs.length === 1) return cs[0];
  const keep = appState.mrotKeep,
    kept = keep && keep.key === selKey(cs) && cs.find(k => k.id === keep.anchor);
  if (kept) return kept;
  let best: { k: Card; y: number } | null = null;
  for (const k of cs) {
    const b = realBox(k),
      y = k.y + b.h / 2 - (b.h / 2) * Math.cos((tiltOf(k) * Math.PI) / 180);
    if (!best || y < best.y) best = { k, y };
  }
  return best?.k;
}

function placeDot(x: number, y: number, ang: number) {
  mrot.style.left = `${x}px`;
  mrot.style.top = `${y}px`;
  mrot.style.rotate = `${ang || 0}deg`;
  mrot.style.setProperty('--iz', (1 / session.view.z).toFixed(4));
}

// Whether a selection has a turn dot at all. The dot hides while a press, an edit, a crop or a drawing is under way, so
// anything that holds its place for the dot, such as the selection bar, asks this and not whether the dot is up.
export function canTurn(selected: readonly Card[]) {
  const free = selected.filter(k => !k.locked),
    one = free.length === 1 ? free[0] : undefined;
  return free.length > 1 || (!!one && !ROT_FIXED.includes(one.type) && one.type !== 'section');
}

function syncMrot() {
  const ids = session.board ? [...session.sel] : [];
  const cs = ids.map(byId).filter((k): k is Card => !!k && !k.locked);
  const on =
    canTurn(cs) &&
    !drawOn &&
    !session.editing &&
    !cropping &&
    !(appState.drag && ['move', 'gresize', 'resize'].includes(appState.drag.mode)) &&
    !vec;
  mrot.classList.toggle('on', !!on);
  if (!on) return;
  const turn = appState.drag;
  if (turn?.mode === 'mrotate') {
    const t = ((turn.cur || 0) * Math.PI) / 180,
      dx = turn.dot0.x - turn.cx,
      dy = turn.dot0.y - turn.cy; // held by the cursor, going round with the turn
    return placeDot(
      turn.cx + dx * Math.cos(t) - dy * Math.sin(t),
      turn.cy + dx * Math.sin(t) + dy * Math.cos(t),
      turn.ang0 + (turn.cur || 0),
    );
  }
  const k = anchorOf(cs);
  if (!k) return;
  const b = realBox(k),
    d = tiltOf(k),
    t = (d * Math.PI) / 180; // the top piece's own top middle, turned with it
  placeDot(k.x + b.w / 2 + (b.h / 2) * Math.sin(t), k.y + b.h / 2 - (b.h / 2) * Math.cos(t), d);
}

function syncRH() {
  syncMrot();
  const ids = session.board ? [...session.sel] : [],
    c = ids.length === 1 ? byId(ids[0] ?? '') : null;
  const ok =
    c &&
    !c.locked &&
    !['drawing'].includes(c.type) &&
    session.editing !== c.id &&
    !drawOn &&
    !(appState.drag && appState.drag.mode === 'move') &&
    !cropping;
  // a whole group selected (a button, an input…): one corner for the group
  const g = !c && ids.length > 1 && byId(ids[0] ?? '')?.group,
    grp =
      g &&
      ids.every(i => byId(i)?.group === g && !byId(i)?.locked) &&
      !drawOn &&
      !(appState.drag && appState.drag.mode === 'move');
  if (grp) {
    const cs = ids.map(byId).filter(k => k !== undefined);
    rhFor = `g:${g}`;
    rh.classList.add('on');
    rh.style.left = `${Math.max(...cs.map(k => k.x + k.w))}px`;
    rh.style.top = `${Math.max(...cs.map(k => k.y + (k.type === 'bigTitle' ? cardEl(k.id)?.offsetHeight || k.h : k.h)))}px`;
    return;
  }
  const multi =
    !c &&
    !grp &&
    ids.length > 1 &&
    !drawOn &&
    !(appState.drag && appState.drag.mode === 'move') &&
    !cropping &&
    !session.editing;
  if (multi) {
    const cs = ids.map(byId).filter((k): k is Card => !!k && !k.locked && k.type !== 'drawing');
    if (cs.length > 1) {
      const R = realBox;
      rhFor = 'm';
      rh.classList.add('on');
      const rs_ = cs.map(k => cardEl(k.id)?.getBoundingClientRect()).filter((r): r is DOMRect => !!r && !!r.width); // the real bottom-right of what you see (turned things included)
      const pt = rs_.length
        ? toWorld(Math.max(...rs_.map(r => r.right)), Math.max(...rs_.map(r => r.bottom)))
        : { x: Math.max(...cs.map(k => k.x + R(k).w)), y: Math.max(...cs.map(k => k.y + R(k).h)) };
      rh.style.left = `${pt.x}px`;
      rh.style.top = `${pt.y}px`;
      return;
    }
  }
  rhFor = ok ? c.id : null;
  rh.classList.toggle('on', !!ok);
  if (ok && c) {
    const el = cardEl(c.id);
    const h = (c.type === 'bigTitle' && el?.offsetHeight) || c.h;
    // a title's real width (its saved width lags a moment after the text, size or font changes, which left the corner floating off to the side)
    const w = c.type === 'bigTitle' && el && el.offsetWidth ? el.offsetWidth : c.w;
    if (c.type === 'bigTitle' && !c.fixedW && Math.abs(w - c.w) > 1) c.w = w;
    // follow the card's own turn (tilt, or a wireframe's rotation) so the corner sits exactly on it
    const deg = drawnAt(c),
      a = (deg * Math.PI) / 180,
      cx = c.x + w / 2,
      cy = c.y + h / 2,
      dx = w / 2,
      dy = h / 2;
    rh.style.left = `${cx + dx * Math.cos(a) - dy * Math.sin(a)}px`;
    rh.style.top = `${cy + dx * Math.sin(a) + dy * Math.cos(a)}px`;
  }
}
// starts after the rest of the app is set up
export const toWorld = (cx: number, cy: number, v: View = session.view) => {
  const r = stage.getBoundingClientRect();
  return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z };
};

// a trackpad sends several scroll/pinch steps per frame: do the math for each one, but draw only once per frame
let viewRaf = 0;

export const viewSoon = () => {
  if (!viewRaf)
    viewRaf = requestAnimationFrame(() => {
      viewRaf = 0;
      applyView();
    });
};

export const MIN_ZOOM = 0.15;

export function zoomAt(cx: number, cy: number, z: number, soon = false) {
  const r = stage.getBoundingClientRect(),
    p = toWorld(cx, cy);
  session.view.z = clamp(z, MIN_ZOOM, 3);
  session.view.x = cx - r.left - p.x * session.view.z;
  session.view.y = cy - r.top - p.y * session.view.z;
  if (soon) viewSoon();
  else applyView();
}

// Ctrl + mouse wheel moves one step along these, so every notch is the same size and 100% is always one of them
export const ZOOM_STEPS = [0.15, 0.2, 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

export function stepZoom(cx: number, cy: number, dir: number) {
  const z = session.view.z,
    next = dir > 0 ? ZOOM_STEPS.find(s => s > z + 0.001) : [...ZOOM_STEPS].reverse().find(s => s < z - 0.001);
  if (next) zoomAt(cx, cy, next);
}

// the part of the stage the left boxes, the right ones and Myra's open chat leave free, in stage pixels
function freeArea(r: DOMRect): Rect {
  if (document.body.classList.contains('phone')) return { l: 0, t: 0, r: r.width, b: r.height };
  const chat = chatOverBoard();
  return freeOf(
    { l: 270, t: 0, r: r.width - 260, b: r.height },
    chat && { l: chat.l - r.left, t: chat.t - r.top, r: chat.r - r.left, b: chat.b - r.top },
  );
}

// where something sits on the board: a card, or a box drawn where one would go
export type Bounds = { x: number; y: number; w: number; h: number };

// the view that fits these cards, without moving to it; a small free area gets a smaller margin
function fitted(cards: readonly Bounds[], pad: number, maxZ: number, fromCorner = false): View {
  const r = stage.getBoundingClientRect();
  const x0 = Math.min(...cards.map(c => c.x)),
    y0 = Math.min(...cards.map(c => c.y)),
    x1 = Math.max(...cards.map(c => c.x + c.w)),
    y1 = Math.max(...cards.map(c => c.y + c.h));
  const ph = document.body.classList.contains('phone'),
    f = freeArea(r),
    fw = f.r - f.l,
    fh = f.b - f.t,
    z = clamp(
      Math.min((fw - Math.min(pad, fw / 4)) / (x1 - x0), (fh - 2 * Math.min(pad, fh / 4)) / (y1 - y0)),
      0.2,
      maxZ,
    );
  const view = {
    z,
    x: f.l + (fw - (x1 - x0) * z) / 2 - x0 * z,
    y: f.t + (fh - (ph ? 90 : 0) - (y1 - y0) * z) / 2 - y0 * z + (ph ? 20 : 0),
  };
  // cards too wide or tall to fit even at the farthest zoom: centred, their top left corner, where a board's title and
  // read-me sit, would be under a panel or off the screen
  if (!fromCorner) return view;
  const edge = Math.min(pad, fw / 4) / 2;
  return {
    z,
    x: (x1 - x0) * z > fw - 2 * edge ? f.l + edge - x0 * z : view.x,
    y: (y1 - y0) * z > fh - 2 * edge ? f.t + edge - y0 * z : view.y,
  };
}

const sameView = (a: View, b: View) =>
  Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.z - b.z) < 0.0001;

function glideTo(v: View) {
  // a glide to the view the board has would move nothing, and still hold a transition and a timer for half a second
  if (sameView(session.view, v)) return;
  startGlide();
  Object.assign(session.view, v);
  world.style.transition = 'transform .5s cubic-bezier(.2,.8,.3,1)';
  applyView(520);
  setTimeout(() => {
    world.style.transition = '';
    // the slide is over, so the cards it passed can go
    recount(true);
  }, 520);
}

/** The view that fits these cards in this window, as `fit` glides to it, for a board that is not open. When they are too
 *  big to fit, it shows their top left corner rather than their middle. */
export const viewFitting = (cards: readonly Bounds[], pad = 120, maxZ = 1.4) => fitted(cards, pad, maxZ, true);

export function fit(cards: readonly Bounds[], pad = 120, maxZ = 1.4) {
  if (cards.length) glideTo(fitted(cards, pad, maxZ));
}
// the middle of the part of the view that panels don't cover, in board coordinates
export function openCentre() {
  const r = stage.getBoundingClientRect(),
    f = freeArea(r),
    { x: vx, y: vy, z } = session.view;
  return { x: ((f.l + f.r) / 2 - vx) / z, y: ((f.t + f.b) / 2 - vy) / z };
}

// The view that shows cards just placed in `box`: the view as it is when they're on screen, else one that moves to
// them without zooming in, so placing something never changes how close you were looking.
export function viewShowing(made: Card[], box: Bounds) {
  const f = freeArea(stage.getBoundingClientRect()),
    { x: vx, y: vy, z } = session.view,
    left = box.x * z + vx,
    top = box.y * z + vy,
    onScreen = left >= f.l && left + box.w * z <= f.r && top >= f.t && top + box.h * z <= f.b;
  return onScreen ? session.view : fitted(made, 120, z);
}

export function showPlaced(made: Card[], box: Bounds) {
  const v = viewShowing(made, box);
  if (v !== session.view) glideTo(v);
}

// New cards go in the empty space nearest the middle of the view.
export function placeInView(made: Card[]) {
  if (!made.length) return;
  const { x: x0, y: y0, w, h } = boxOf(made),
    isNew = new Set(made),
    others = session.board.cards.filter(c => !isNew.has(c)),
    spot = nearestEmptySpot({ w, h }, openCentre(), others);
  made.forEach(c => {
    c.x += spot.x - x0;
    c.y += spot.y - y0;
    const el = cardEl(c.id);
    if (el) {
      el.style.left = `${c.x}px`;
      el.style.top = `${c.y}px`;
    }
  });
  layoutAll();
  showPlaced(made, { x: spot.x, y: spot.y, w, h });
}

export function initHandles() {
  // ---------- the resize corner lives on its own layer above every card (like Figma), so a neighbor that overlaps can never hide it ----------
  rh = document.createElement('div');
  rhEl = rh;
  rh.id = 'rh';
  rh.setAttribute('aria-label', 'Resize');
  world.appendChild(rh);
  // titles size themselves to their words
  mrot = document.createElement('div');
  mrot.id = 'mrot';
  mrot.ariaLabel = mrot.dataset.tip = 'Drag to turn them together (Shift: 15° steps)';
  world.appendChild(mrot);
  // these stay upright (they only move around the turn)
  // the turn dot is a handle attached to what you selected: on top when it's straight, and it turns with it (and stays there after) like a real handle
  appState.mrotKeep = null;

  // no event says when a card moved, turned or grew, so the resize corner reads the cards in every frame of the loop in ui/away.ts to stay on them
  whileLooking(syncRH);
}

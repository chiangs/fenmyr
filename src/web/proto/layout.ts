import type { Board } from '../../shared/model.ts';
import { $ } from '../core/dom.ts';
import { myraOpen } from '../myra/chatWindow.ts';
import { dockReset, gooFrom, hopFrom, wonderIfEmpty } from '../myra/perch.ts';
import { heightGrip } from '../settings/panelHeights.ts';
import { applyLayout } from '../settings/widgets.ts';
import { applyBoxes } from '../ui/boxes.ts';
import { applyRails } from '../ui/rails.ts';
import { checkNewest } from './buildCheck.ts';
import { watchCaptures } from './capture.ts';
import { initChatPictures } from './chatPictures.ts';
import { renderCode } from './code.ts';
import { renderDockHead } from './dockHead.ts';
import {
  DEFAULT_LAYOUT,
  DIVIDER,
  defaultLayout,
  FOLD_ORDER,
  type Foldable,
  fit,
  type Layout,
  MIN,
  type Pane,
  STRIP,
} from './fit.ts';
import { dragOverFrame, renderPreview } from './preview.ts';
import { closeRail } from './rail.ts';

// A prototype board's screen: Myra's chat docked on the left and always open, then the preview, the code and the
// canvas. The canvas is the ordinary board, moved into its column, so everything on it works as on any other board.
const KEY = 'fenmyr:protoLayout';
const PANES: Pane[] = ['preview', 'code', 'canvas'];
const LABEL: Record<Pane, string> = { preview: 'Preview', code: 'Code', canvas: 'Board' };

let layouts: Record<string, Layout> = {};
let boardId = '';
let isProcess = false;
let root: HTMLElement | null = null;
// the board Fenmyr opens as it starts has no board before it for Myra to hop from
let shown = false;

const readLayouts = (): Record<string, Layout> => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (typeof saved !== 'object' || saved === null) return {};
    return Object.fromEntries(
      Object.entries(saved).map(([id, l]) => {
        const n = (k: 'chat' | 'preview' | 'code') => {
          const v = typeof l === 'object' && l !== null ? Reflect.get(l, k) : undefined;
          return typeof v === 'number' && v >= MIN[k] ? Math.min(v, 1600) : DEFAULT_LAYOUT[k];
        };
        const closed = typeof l === 'object' && l !== null ? Reflect.get(l, 'closed') : [];
        return [
          id,
          {
            chat: n('chat'),
            preview: n('preview'),
            code: n('code'),
            closed: FOLD_ORDER.filter(p => Array.isArray(closed) && closed.includes(p)),
          },
        ];
      }),
    );
  } catch {
    return {};
  }
};
const layout = () => (layouts[boardId] ??= defaultLayout(isProcess));
const remember = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(layouts));
    // ignores on purpose: storage can be blocked or full; the layout holds until the app closes
  } catch {}
};

// left to right: the board, the preview, the code, then Myra's chat
const ORDER: Pane[] = ['canvas', 'preview', 'code'];
// the way each folding column folds: the board to the window's left edge, the code towards Myra. Its arrow points
// that way while it's open, and back the other way on the strip it folds into.
const FOLD_TO: Partial<Record<Pane, 'left' | 'right'>> = { canvas: 'left', code: 'right' };
const MOVE_MS = 240;
let animate = false;
const moving = () =>
  animate && !document.body.classList.contains('calm') && !matchMedia('(prefers-reduced-motion: reduce)').matches;

function build() {
  const panes = ORDER.map((p, i) => {
    const label = LABEL[p],
      divider = i ? `<div class="pr-div" data-d="${p}"></div>` : '',
      side = FOLD_TO[p],
      shut = side ? Icon(`caret-${side}`, { size: 14 }) : '',
      open = side ? Icon(side === 'left' ? 'caret-right' : 'caret-left', { size: 14 }) : '',
      fold = side ? `<button class="pr-fold" data-fold="${p}" data-tip="Fold" aria-label="Fold">${shut}</button>` : '',
      strip = side
        ? `<button class="pr-strip" data-open="${p}" data-tip="Open">${open}<span>${label}</span></button>`
        : '';
    return `${divider}<section class="pr-pane" data-p="${p}"><header class="pr-head"><b>${label}</b>${fold}</header><div class="pr-body" id="pr-${p}"></div>${strip}</section>`;
  }).join('');
  const el = document.createElement('div');
  el.className = 'pr-root';
  el.id = 'proto';
  el.innerHTML = `<div class="pr-row">${panes}</div><div class="pr-div" data-d="chat"></div><div class="pr-chat" id="prChat"></div>`;
  document.body.appendChild(el);
  el.addEventListener('click', e => {
    const t = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-fold], [data-open]') : null;
    const p = FOLD_ORDER.find(x => x === (t?.dataset.fold ?? t?.dataset.open));
    if (!p || !t) return;
    const l = layout();
    l.closed = t.dataset.fold ? [...l.closed, p] : l.closed.filter(x => x !== p);
    // opening a column the window had folded makes room by folding the other one that folds first
    if (t.dataset.open && fit(l, innerWidth).includes(p)) l.closed.push(p === 'canvas' ? 'code' : 'canvas');
    remember();
    animate = true;
    place();
    animate = false;
  });
  for (const d of el.querySelectorAll<HTMLElement>('.pr-div')) dragDivider(d);
  inputGrip();
  initChatPictures();
  watchCaptures();
  new ResizeObserver(placeStage).observe(el.querySelector('[data-p="canvas"] .pr-body') ?? el);
  addEventListener('resize', place);
  return el;
}

// A divider resizes the column to its right: the preview, the code or Myra's chat. The board takes what's left.
function dragDivider(d: HTMLElement) {
  d.onpointerdown = e => {
    const right = d.dataset.d === 'preview' ? 'preview' : d.dataset.d === 'code' ? 'code' : 'chat';
    const l = layout(),
      start = l[right],
      x0 = e.clientX;
    dragOverFrame(
      d,
      e,
      m => {
        l[right] = Math.max(MIN[right], Math.min(1200, start - (m.clientX - x0)));
        place();
      },
      remember,
    );
  };
}

// the ordinary canvas, moved to sit exactly over its column
function placeStage() {
  const slot = root?.querySelector<HTMLElement>('[data-p="canvas"] .pr-body');
  if (!slot) return;
  const r = slot.getBoundingClientRect(),
    s = document.body.style;
  s.setProperty('--slot-l', `${r.left}px`);
  s.setProperty('--slot-t', `${r.top}px`);
  s.setProperty('--slot-w', `${r.width}px`);
  s.setProperty('--slot-h', `${r.height}px`);
}

// A column folding or opening slides: every column's width moves together, the folding one's content stays until it's
// a strip, and an opening one shows its content as it grows. Dragging and window resizes stay immediate.
function slide(pane: HTMLElement, p: Pane, isFolded: boolean) {
  const r = root;
  if (!r) return;
  r.classList.add('pr-animating');
  if (p === 'canvas') document.body.classList.add('proto-canvas-moving');
  if (!isFolded) {
    pane.classList.remove('folded');
    if (p === 'canvas') document.body.classList.remove('proto-canvas-folded');
  }
  setTimeout(() => {
    r.classList.remove('pr-animating');
    if (p === 'canvas') document.body.classList.remove('proto-canvas-moving');
    // the window may have changed meanwhile, so what's folded is worked out again
    const now = fit(layout(), innerWidth).some(f => f === p);
    pane.classList.toggle('folded', now);
    if (p === 'canvas') document.body.classList.toggle('proto-canvas-folded', now);
    placeStage();
  }, MOVE_MS);
}

function place() {
  if (!root) return;
  const l = layout(),
    folded = fit(l, innerWidth),
    // the first open column, the board unless it's folded, takes what's left
    flexer = ORDER.find(p => !folded.some(f => f === p));
  root.style.setProperty('--chat-w', `${l.chat}px`);
  const slides = moving();
  for (const p of PANES) {
    const pane = root.querySelector<HTMLElement>(`[data-p="${p}"]`);
    if (!pane) continue;
    const isFolded = folded.some(f => f === p);
    if (slides && pane.classList.contains('folded') !== isFolded) slide(pane, p, isFolded);
    else if (!root.classList.contains('pr-animating')) pane.classList.toggle('folded', isFolded);
    // the last open column takes what's left; the others keep the width they were dragged to
    pane.style.flex = isFolded
      ? `0 0 ${STRIP}px`
      : p === flexer
        ? '1 1 0'
        : `0 0 ${p === 'canvas' ? MIN.canvas : l[p]}px`;
  }
  for (const d of root.querySelectorAll<HTMLElement>('.pr-div')) d.style.flex = `0 0 ${DIVIDER}px`;
  if (!root.classList.contains('pr-animating'))
    document.body.classList.toggle('proto-canvas-folded', folded.includes('canvas'));
  placeStage();
}

// Myra's chat moves into the left column on a prototype board, and back to her box everywhere else.
// Her pixel-art self sits in the chat's header there, on the spot she perches on elsewhere; her box is hidden.
function dockChat(on: boolean) {
  const chat = $('mChat'),
    home = on ? $('prChat') : $('myra');
  if (chat.parentElement !== home) home.prepend(chat);
  // docked, it is a panel of its own beside the preview, with no board behind it to show through
  chat.classList.toggle('vitre', !on);
  const slot = $('gooSlot'),
    spot = on ? $('mcPerch') : $('mPill');
  if (slot.parentElement !== spot) spot.prepend(slot);
  dockReset();
}

const INPUT_KEY = 'fenmyr:protoInputH',
  INPUT_H = 140;
const inputHeight = (h: number) => {
  const px = Math.round(Math.max(64, Math.min(innerHeight * 0.6, h)));
  $('prChat').style.setProperty('--input-h', `${px}px`);
  return px;
};

// the panels' height grip, above Myra's input: drag it up for more room to write a build request
function inputGrip() {
  const grip = heightGrip('Drag to change the height · double-click for automatic', {
    start: () => {
      const h0 = $('mcInput').offsetHeight;
      return dy => localStorage.setItem(INPUT_KEY, String(inputHeight(h0 - dy)));
    },
    reset: () => {
      localStorage.removeItem(INPUT_KEY);
      inputHeight(INPUT_H);
    },
  });
  grip.classList.add('mc-grip');
  $('mcForm').before(grip);
  inputHeight(Number(localStorage.getItem(INPUT_KEY)) || INPUT_H);
}

// A folded column opened by something other than its strip, such as Myra's Show files. It settles once the column has
// its width, after the slide, so what it shows can be fitted to it.
export function openColumn(p: Foldable) {
  const l = layout();
  if (!l.closed.includes(p)) return Promise.resolve();
  l.closed = l.closed.filter(x => x !== p);
  remember();
  animate = true;
  const slides = moving();
  place();
  animate = false;
  return new Promise<void>(done => setTimeout(done, slides ? MOVE_MS : 0));
}

// A column folded by something other than its arrow, such as a new prototype's board taking the code column's room.
// The board has only just opened, so it folds at once.
export function foldColumn(p: Foldable) {
  const l = layout();
  if (l.closed.includes(p)) return;
  l.closed.push(p);
  remember();
  place();
}

/** Opens a folded column for a while, such as for a step of the tour, making room as its strip does by folding the other
 *  one. Settles once it is open, with what puts both columns back as they were. A column that is open already, or that
 *  this window has no room for even then, is left as it is. */
export async function openForAWhile(p: Foldable): Promise<() => void> {
  const l = layout(),
    other = p === 'canvas' ? 'code' : 'canvas',
    board = boardId,
    fits = (closed: Foldable[]) => !fit({ ...l, closed }, innerWidth).includes(p),
    rest = l.closed.filter(x => x !== p),
    makeRoom = !fits(rest) && !rest.includes(other);
  if (fits(l.closed) || !fits(makeRoom ? [...rest, other] : rest)) return () => {};
  const chosen = l.closed.includes(p);
  if (makeRoom) foldColumn(other);
  await openColumn(p);
  return () => {
    if (boardId !== board) {
      // another board shows by now, so only the first one's saved columns go back
      const open = l.closed.filter(x => !(chosen && x === p) && !(makeRoom && x === other));
      l.closed = chosen ? [...open, p] : open;
      return remember();
    }
    if (chosen) foldColumn(p);
    if (makeRoom) void openColumn(other);
  };
}

/** Whether the window is too narrow for a column the person left open, so it stays folded. */
export const crowdedOut = (p: Foldable) => !layout().closed.includes(p) && fit(layout(), innerWidth).includes(p);

export function showProto(b: Board) {
  const on = b.kind === 'prototype',
    was = document.body.classList.contains('proto'),
    first = !shown;
  shown = true;
  if (!on && !was) return;
  // read while the board you're leaving is still drawn, before her box or the prototype's screen takes her
  const from = on !== was && !first ? gooFrom() : null;
  root ??= build();
  if (!Object.keys(layouts).length) layouts = readLayouts();
  boardId = b.id;
  isProcess = b.kind === 'prototype' && b.proto.kind === 'process';
  // a widget open from one prototype's rail is not left open over the next board
  closeRail();
  document.body.classList.toggle('proto', on);
  applyRails();
  applyLayout();
  applyBoxes();
  dockChat(on);
  myraOpen(on);
  if (on) {
    place();
    renderDockHead(b);
    void renderCode(b);
    // a build that landed while another board was open is checked now
    void renderPreview(b).then(() => checkNewest());
  }
  // last, so the panes' first render doesn't eat her wind-up
  hopFrom(from);
  // an empty chat: once she has landed she tilts her head, wondering what you'll build
  if (on) wonderIfEmpty();
}

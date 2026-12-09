import type { CardOf } from '../../shared/model.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { renderWires } from '../canvas/wires.ts';
import { clamp } from '../core/base.ts';
import { $, cardsEl, stage } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { closestTo } from '../ui/dom.ts';
import { dragLoop } from '../ui/dragLoop.ts';

type Box = { x: number; y: number; w: number; h: number };
type ImageCard = CardOf<'image'>;

// ---------- crop an image: see the whole picture, drag the box or its corners, then Done ----------
// prevH, prevCrop: how it was, for Cancel
export let cropping: { c: ImageCard; nw: number; nh: number; prevH: number; prevCrop?: Box; box: Box } | null = null;

export function startCrop(c: ImageCard) {
  const img = cardsEl.querySelector(`[data-id="${c.id}"] img`),
    pic = img instanceof HTMLImageElement ? img : null,
    nw = pic?.naturalWidth || c.w,
    nh = pic?.naturalHeight || c.h;
  cropping = { c, nw, nh, prevH: c.h, box: { x: 0, y: 0, w: 1, h: 1, ...c.crop } };
  if (c.crop) cropping.prevCrop = c.crop;
  c.cropEdit = true;
  c.h = Math.round(((c.w - 16) * nh) / nw + 16);
  renderCard(c);
  selectOnly([c.id]);
  $('selbar').dataset.key = '';
  renderWires();
}

export function endCrop(how?: 'reset' | 'done' | 'cancel') {
  if (!cropping) return;
  const { c, nw, nh, prevH, prevCrop, box } = cropping;
  if (how === 'reset') {
    cropping.box = { x: 0, y: 0, w: 1, h: 1 };
    renderCard(c);
    selectOnly([c.id]);
    return;
  }
  if (how === 'done') {
    const full = box.w > 0.995 && box.h > 0.995;
    if (full) delete c.crop;
    else c.crop = { ...box };
    c.h = Math.round(((c.w - 16) * (nh * box.h)) / (nw * box.w) + 16);
  } else {
    c.h = prevH;
    if (prevCrop) c.crop = prevCrop;
    else delete c.crop;
  }
  delete c.cropEdit;
  cropping = null;
  renderCard(c);
  selectOnly([c.id]);
  $('selbar').dataset.key = '';
  renderWires();
  if (how === 'done') save();
}

// the box as the crop shows it, over the whole picture
function showBox(c: ImageCard, b: Box) {
  const box = cardsEl.querySelector(`[data-id="${c.id}"] .crop-box`);
  if (box instanceof HTMLElement)
    Object.assign(box.style, {
      left: `${b.x * 100}%`,
      top: `${b.y * 100}%`,
      width: `${b.w * 100}%`,
      height: `${b.h * 100}%`,
    });
}

// h: what's dragged, 'move' or the corners and edges it names (n, e, s, w); r: the picture's rect; b0: the box when it started
export function cropDown(e: PointerEvent) {
  const crop = cropping;
  if (!crop) return;
  const img = cardsEl.querySelector(`[data-id="${crop.c.id}"] img`);
  if (!img) return;
  const h = closestTo(e.target, '[data-h]')?.dataset.h || 'move',
    r = img.getBoundingClientRect(),
    b0 = { ...crop.box };
  // a drag the system takes back leaves the box where it was before the drag
  dragLoop(e, {
    capture: stage,
    move: ev => {
      if (cropping !== crop) return;
      const dx = (ev.clientX - e.clientX) / r.width,
        dy = (ev.clientY - e.clientY) / r.height,
        MIN = 0.08,
        b = { ...b0 };
      if (h === 'move') {
        b.x = clamp(b0.x + dx, 0, 1 - b0.w);
        b.y = clamp(b0.y + dy, 0, 1 - b0.h);
      }
      if (h.includes('w')) {
        b.x = clamp(b0.x + dx, 0, b0.x + b0.w - MIN);
        b.w = b0.x + b0.w - b.x;
      }
      if (h.includes('e')) b.w = clamp(b0.w + dx, MIN, 1 - b0.x);
      if (h.includes('n')) {
        b.y = clamp(b0.y + dy, 0, b0.y + b0.h - MIN);
        b.h = b0.y + b0.h - b.y;
      }
      if (h.includes('s')) b.h = clamp(b0.h + dy, MIN, 1 - b0.y);
      crop.box = b;
      showBox(crop.c, b);
    },
    end: how => {
      if (how !== 'cancelled' || cropping !== crop) return;
      crop.box = b0;
      showBox(crop.c, b0);
    },
  });
}

import { type InkPoint, isRecord } from '../../shared/model.ts';
import { PEN_SIZE, penW } from '../../shared/pen.ts';
import { removeCards } from '../../shared/removeCards.ts';
import { toWorld } from '../canvas/handles.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { colorLabel } from '../core/base.ts';
import { $, stage, world } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { session } from '../core/state.ts';
import { card } from '../model/boards.ts';
import { hold } from '../myra/status.ts';
import { onBoard } from '../ui/cover.ts';
import { cardEl, child, closestTo, elementById, htmlIn, isTyping } from '../ui/dom.ts';
import { dragLoop } from '../ui/dragLoop.ts';
import { setSlider, sliderHtml } from '../ui/slider.ts';
import { INKS, inkPath } from './ink.ts';
import { stopPlacing } from './place.ts';
import { noteStroke, penPutAway, strokeDown } from './sketchNudge.ts';
import { SLOT, strokeSample } from './strokeSample.ts';

// the drawing in progress: points with times, and the pen it's drawn with
type Stroke = { pts: InkPoint[]; tool: string; size: number; color: string };

// ---------- drawing: a soft ink (it swells when you slow down and tapers at the ends), plus a marker, a highlighter and an easy eraser ----------
// your pen: the tool, its old s / m / l size, the colour, and each tool's own thickness
const pen: { tool: string; size: string; color: string; sizes: Record<string, number> } = {
  tool: 'pen',
  size: 'm',
  color: 'ink',
  sizes: {},
};

export let drawOn = false;
let stroke: Stroke | null = null;
let erasing = false;
let liveSvg: SVGSVGElement | null = null;
let sizingT: ReturnType<typeof setTimeout> | undefined;

// any thickness, not just three: each tool keeps its own (old drawings saved as s / m / l still read from PEN_SIZE)
const PEN_RANGE: Record<string, [number, number]> = { pen: [2, 48], marker: [2, 40], hi: [8, 72], eraser: [10, 90] };

// the biggest the bubble over the knob grows, in px
const BUBBLE_MAX = 110;

const range = (): [number, number] => PEN_RANGE[pen.tool] || [2, 48];

const curSize = () => pen.sizes[pen.tool] || 9;

const sizeToT = (v: number) => {
  const [a, b] = range();
  return ((v - a) / (b - a)) ** (1 / 1.7);
};
// the slider runs 0 to 1000 along that curve, so a drag keeps its fine control at the thin end
const SLIDER_MAX = 1000;
const sliderPos = (v: number) => Math.round(sizeToT(v) * SLIDER_MAX);
// a gentle curve: fine control at the thin end
const tToSize = (t: number) => {
  const [a, b] = range();
  return Math.round(a + (b - a) * Math.min(1, Math.max(0, t)) ** 1.7);
};

function setSize(v: number) {
  const [a, b] = range();
  pen.sizes[pen.tool] = Math.min(b, Math.max(a, Math.round(v)));
  paintSize();
  try {
    localStorage.setItem('fenmyr:pen', JSON.stringify(pen));
    // ignores on purpose: storage can be blocked or full; the pen's size is not kept for the next start
  } catch (_e) {}
}

// the size row's stroke sample, and the bubble's over the knob, which shows the true size on the board right now (at this
// zoom). The eraser is a size on screen, like its ring, so it ignores the zoom.
function paintSample() {
  const v = curSize(),
    zoom = pen.tool === 'eraser' ? 1 : session.view.z;
  $('dbsDot').innerHTML = strokeSample(pen.tool, v, pen.color, { kind: 'slot', ...SLOT });
  $('dbsBub').innerHTML = strokeSample(pen.tool, v, pen.color, { kind: 'board', zoom, cap: BUBBLE_MAX });
}

function paintSize() {
  const v = curSize();
  setSlider(elementById('dbsInput', HTMLInputElement), sliderPos(v), `${v} px`);
  $('dbsVal').textContent = String(v);
  paintSample();
  const ring = document.getElementById('eraseRing');
  if (ring) Object.assign(ring.style, { width: `${v}px`, height: `${v}px`, margin: `${-v / 2}px 0 0 ${-v / 2}px` });
}

function renderDrawbar() {
  // the pens are drawn once and then only marked, so a newly chosen one can grow into its disc as it presses in
  const colours = $('dbColors');
  if (!colours.firstElementChild)
    colours.innerHTML = Object.entries(INKS)
      .map(([n, c]) => {
        const label = colorLabel(n),
          bg = n === 'ink' ? 'var(--pen-ink)' : c;
        return `<button data-ink="${n}" data-tip="${label}" aria-label="${label}" style="--sw:${bg}"></button>`;
      })
      .join('');
  for (const b of htmlIn(colours, '[data-ink]')) b.classList.toggle('on', b.dataset.ink === pen.color);
  for (const b of htmlIn($('drawbar'), '[data-pen]')) {
    b.classList.toggle('on', b.dataset.pen === pen.tool);
    b.ariaPressed = String(b.dataset.pen === pen.tool);
  }
  paintSize();
  stage.classList.toggle('erasing', drawOn && pen.tool === 'eraser');
  stage.classList.toggle('drawing', drawOn && pen.tool !== 'eraser');
  try {
    localStorage.setItem('fenmyr:pen', JSON.stringify(pen));
    // ignores on purpose: storage can be blocked or full; the pen is not kept for the next start
  } catch (_e) {}
}

export function enterDraw() {
  if (pen.tool === 'eraser') pen.tool = 'pen';
  stopPlacing();
  selectOnly([]);
  session.selWire = null;
  drawOn = true;
  hold('palette', true);
  $('drawbar').hidden = false;
  renderDrawbar();
  if (!liveSvg) {
    liveSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    liveSvg.classList.add('live-ink');
    world.appendChild(liveSvg);
    const ring = document.createElement('div');
    ring.className = 'erase-ring';
    ring.id = 'eraseRing';
    stage.appendChild(ring);
  }
}

export function exitDraw() {
  drawOn = false;
  hold('palette', false);
  stroke = null;
  erasing = false;
  $('drawbar').hidden = true;
  stage.classList.remove('drawing', 'erasing');
  if (liveSvg) liveSvg.innerHTML = '';
  penPutAway();
}

export const O = 5000;

// a stroke the system takes back (a pen lifted off the screen) is kept as far as it was drawn, as letting go keeps it
export function drawDown(e: PointerEvent) {
  strokeDown();
  const w = toWorld(e.clientX, e.clientY);
  dragLoop(e, { capture: stage, move: strokeMove, end: strokeUp });
  if (pen.tool === 'eraser') {
    erasing = true;
    eraseAt(e);
    return;
  }
  stroke = { pts: [[w.x, w.y, performance.now()]], tool: pen.tool, size: curSize(), color: pen.color };
  if (liveSvg) liveSvg.innerHTML = '';
}

function eraseAt(e: PointerEvent) {
  const w = toWorld(e.clientX, e.clientY),
    r = (pen.sizes.eraser || 28) / 2 / session.view.z;
  let hit = false; // the eraser is a size on screen, like the ring you see
  session.board.cards.forEach(c => {
    // a locked stroke can't be deleted, and a sweep isn't asked for it by name, so nothing is said
    if (c.type !== 'drawing' || c.locked) return;
    {
      const sx = c.w / c.ow,
        sy = c.h / c.oh,
        half = penW(c.pen, c.size) / 2;
      if (w.x < c.x - r - half || w.x > c.x + c.w + r + half || w.y < c.y - r - half || w.y > c.y + c.h + r + half)
        return;
      if (c.pts.some(p => Math.hypot(c.x + p[0] * sx - w.x, c.y + p[1] * sy - w.y) < r + half)) {
        hit = true;
        removeCards(session.board, [c.id], { respectLock: true });
        const el = cardEl(c.id);
        if (el) {
          el.classList.add('fading');
          setTimeout(() => el.remove(), 260);
        }
      }
    }
  });
  if (hit) save();
}
export function initPen() {
  let saved: unknown = null;
  try {
    saved = JSON.parse(localStorage.getItem('fenmyr:pen') || '{}');
    // ignores on purpose: storage can be blocked or hold something unreadable; the pen starts at its defaults
  } catch {}
  const kept: Record<string, number> = {};
  if (isRecord(saved)) {
    for (const k of ['tool', 'size', 'color'] as const) {
      const v = saved[k];
      if (typeof v === 'string') pen[k] = v;
    }
    if (isRecord(saved.sizes)) for (const [k, v] of Object.entries(saved.sizes)) if (typeof v === 'number') kept[k] = v;
  }
  pen.sizes = {
    pen: PEN_SIZE.pen?.[pen.size] || 9,
    marker: PEN_SIZE.marker?.[pen.size] || 8,
    hi: PEN_SIZE.hi?.[pen.size] || 24,
    eraser: 28,
    ...kept,
  };

  {
    const bubble = '<span class="dbs-bub" id="dbsBub"></span>',
      attrs = 'id="dbsInput" data-board-keys';
    $('dbsSlot').outerHTML = sliderHtml({
      label: 'Size',
      min: 0,
      max: SLIDER_MAX,
      step: 1,
      value: sliderPos(curSize()),
      attrs,
      inner: bubble,
    });
    const input = elementById('dbsInput', HTMLInputElement),
      wrap = child($('dbSize'), '.slider');
    input.addEventListener('input', () => setSize(tToSize(input.valueAsNumber / SLIDER_MAX)));
    input.addEventListener('pointerdown', e => {
      paintSample(); // the board may have zoomed since the bubble was last drawn
      $('dbSize').classList.add('sizing');
      dragLoop(e, { end: () => $('dbSize').classList.remove('sizing') });
    });
    // in real pixels, because a native step would move the handle along the curve
    input.addEventListener('keydown', e => {
      const step = Math.max(1, Math.round(curSize() * 0.08)),
        [lo, hi] = range(),
        goes: Record<string, number> = {
          ArrowRight: curSize() + step,
          ArrowUp: curSize() + step,
          ArrowLeft: curSize() - step,
          ArrowDown: curSize() - step,
          PageUp: curSize() + 4 * step,
          PageDown: curSize() - 4 * step,
          Home: lo,
          End: hi,
        },
        to = goes[e.key];
      if (to === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      setSize(to);
    });
    wrap.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        e.stopPropagation();
        setSize(curSize() + (e.deltaY < 0 || e.deltaX > 0 ? 1 : -1) * Math.max(1, Math.round(curSize() * 0.06)));
      },
      { passive: false },
    );
  }

  // [ and ] while drawing: smaller / bigger, with the bubble flashing up so you can see it
  onBoard('keydown', e => {
    if (!drawOn || e.metaKey || e.ctrlKey || isTyping(e.target)) return;
    const d = e.key === ']' ? 1 : e.key === '[' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    setSize(curSize() + d * Math.max(1, Math.round(curSize() * 0.12)));
    $('dbSize').classList.add('sizing');
    clearTimeout(sizingT);
    sizingT = setTimeout(() => $('dbSize').classList.remove('sizing'), 700);
  });

  $('drawbar').addEventListener('pointerdown', e => e.stopPropagation());

  $('drawbar').onclick = e => {
    const t = closestTo(e.target, '[data-pen]'),
      k = closestTo(e.target, '[data-ink]');
    if (closestTo(e.target, '[data-db="done"]')) return exitDraw();
    if (t) pen.tool = t.dataset.pen ?? 'pen';
    if (k) {
      pen.color = k.dataset.ink ?? 'ink';
      if (pen.tool === 'eraser') pen.tool = 'pen';
    }
    renderDrawbar();
  };

  addEventListener('pointermove', e => {
    if (!drawOn) return;
    const ring = document.getElementById('eraseRing');
    if (!ring) return;
    const r = stage.getBoundingClientRect();
    ring.style.left = `${e.clientX - r.left}px`;
    ring.style.top = `${e.clientY - r.top}px`;
  });
}

function strokeMove(e: PointerEvent) {
  if (!drawOn) return;
  if (erasing) return eraseAt(e);
  if (!stroke) return;
  const w = toWorld(e.clientX, e.clientY),
    last = stroke.pts.at(-1);
  if (last && Math.hypot(w.x - last[0], w.y - last[1]) < 1.5 / session.view.z) return;
  stroke.pts.push([w.x, w.y, performance.now()]);
  if (!liveSvg) return;
  liveSvg.innerHTML = inkPath(
    stroke.pts.map((p): InkPoint => [p[0] + O, p[1] + O, p[2]]),
    stroke.tool,
    stroke.size,
    stroke.color,
    false,
  );
}

function strokeUp() {
  if (!drawOn) return;
  erasing = false;
  if (!stroke) return;
  const s2 = stroke;
  stroke = null;
  if (liveSvg) liveSvg.innerHTML = '';
  const pad = penW(s2.tool, s2.size) + 4,
    xs = s2.pts.map(p => p[0]),
    ys = s2.pts.map(p => p[1]);
  const x0 = Math.min(...xs) - pad,
    y0 = Math.min(...ys) - pad,
    w = Math.max(...xs) - x0 + pad,
    h = Math.max(...ys) - y0 + pad;
  const pts = s2.pts.map((p): InkPoint => [+(p[0] - x0).toFixed(1), +(p[1] - y0).toFixed(1), Math.round(p[2] ?? 0)]);
  const c = card('drawing', {
    x: x0,
    y: y0,
    w,
    h,
    ow: w,
    oh: h,
    r: 0,
    pts,
    pen: s2.tool,
    size: s2.size,
    ink: s2.color,
  });
  session.board.cards.push(c);
  renderCard(c);
  save();
  noteStroke(c.id);
}

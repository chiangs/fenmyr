import { cornersOf, typesWith } from '../../shared/cardTypes.ts';
import type { Card } from '../../shared/model.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { $ } from '../core/dom.ts';
import { remember, save } from '../core/history.ts';
import { drawVec, syncCornerPop, vec, vecCard } from '../tools/penEdit.ts';
import { closestTo, htmlIn } from '../ui/dom.ts';
import { setSlider, sliderHtml } from '../ui/slider.ts';
import { DEVICES, isDevice } from '../wireframe/wireframes.ts';
import { caret, closeSbPops, G, markOnce, marks, pop, rebuildBar, syncPair } from './barKit.ts';
import { every, group } from './group.ts';
import { selCards } from './selected.ts';

const CHIPS = [0, 4, 8, 12, 16, 24, 32];

const ROUNDABLE = typesWith('roundable');
const roundable = (c: Card) =>
  ROUNDABLE.includes(c.type) && (c.type !== 'shape' || ['rect', 'tri', 'star'].includes(c.shape || 'rect'));

// a picture is drawn a little round without a radius of its own; any other card is square
const radiusOf = (c: Card) => c.radius ?? (c.type === 'image' ? (cornersOf('image') ?? 0) : 0);
// Reset gives a card the corners it was made with (a piece's box its own, a web screen 12). One made before cards
// remembered them gets what a new one of its kind is made with: a screen its device's, a box and a picture the table's.
// Anything else loses a radius of its own, which leaves a rectangle shape rounded in proportion to its size.
const ownRadius = (c: Card) =>
  c.startRadius ?? (c.type === 'screen' && isDevice(c.device) ? DEVICES[c.device][2] : cornersOf(c.type));
const atDefault = (cs: Card[]) => cs.every(c => radiusOf(c) === (ownRadius(c) ?? 0));
function resetRadius(c: Card) {
  const own = ownRadius(c);
  if (own === undefined) delete c.radius;
  else c.radius = own;
}

function cornersHtml(rnd: [Card, ...Card[]]) {
  const first = rnd[0],
    cr = radiusOf(first),
    same = rnd.every(c => radiusOf(c) === cr),
    label = same ? (cr >= 999 ? 'Pill' : String(cr)) : '–',
    range = Math.min(80, cr),
    slide = sliderHtml({
      label: 'Corners',
      min: 0,
      max: 80,
      step: 1,
      value: range,
      unit: 'px',
      attrs: 'data-corners-range',
    }),
    num = cr >= 999 ? 0 : cr,
    chips = CHIPS.map(v => {
      const cls = same && cr === v ? 'on' : '',
        r = Math.min(v, 14);
      return `<button data-corners="${v}" class="${cls}"><i style="border-top-left-radius:${r}px"></i>${v}</button>`;
    }).join(''),
    pill = same && cr >= 999 ? 'on' : '',
    home = atDefault(rnd) ? 'on' : '',
    refresh = Icon('refresh'),
    icon = Icon('corners'),
    CARET = caret();
  return G(
    'corners',
    pop(
      'corners',
      `${icon}<b>${label}</b>${CARET}`,
      `<div class="sb-corners"><div class="sbc-top"><span>Corners</span>${slide}<input type="number" min="0" max="999" value="${num}" data-corners-num><button class="pop-reset ${home}" data-corners-reset data-tip="Back to its own corners">${refresh}Reset</button></div>
         <div class="sbc-chips">${chips}<button data-corners="999" class="${pill}"><i style="border-top-left-radius:14px"></i>Pill</button></div></div>`,
      'Corners',
    ),
  );
}

// the open dropdown and its trigger show what the cards now have, leaving alone a field being typed in
function showCorners(cs: Card[]) {
  const p = document.querySelector('.sb-pop-corners'),
    first = cs[0];
  if (!p || !first) return;
  const v = radiusOf(first),
    same = cs.every(c => radiusOf(c) === v);
  htmlIn(p, '[data-corners]').forEach(b => {
    b.classList.toggle('on', same && +(b.dataset.corners ?? NaN) === v);
  });
  p.querySelector('[data-corners-reset]')?.classList.toggle('on', atDefault(cs));
  const t = document.querySelector('[data-pop="corners"] b');
  if (t) t.textContent = same ? (v >= 999 ? 'Pill' : String(v)) : '–';
  const range = p.querySelector('[data-corners-range]'),
    num = p.querySelector('[data-corners-num]');
  if (!same) return;
  if (range instanceof HTMLInputElement && +range.value !== Math.min(80, v)) setSlider(range, Math.min(80, v));
  if (num instanceof HTMLInputElement && num !== document.activeElement) num.value = String(v >= 999 ? 0 : v);
}

// Reset: each card's corners back to what it was made with, in one undo step, the dropdown left open to show them
function resetCorners() {
  const editing = vec?.sel.size ? vecCard() : null;
  if (vec && editing) {
    remember();
    vec.sel.forEach(i => {
      const p = editing.pts[i];
      if (p) delete p.r;
    });
    renderCard(editing);
    drawVec();
    syncCornerPop();
    save();
    return;
  } // editing points: the picked corners take the shape's own radius again
  const cs = selCards().filter(roundable);
  if (!cs.length) return;
  remember();
  cs.forEach(c => {
    resetRadius(c);
    renderCard(c);
  });
  selectOnly(cs.map(c => c.id));
  save();
  showCorners(cs);
}

function setCorners(raw: string | number, keepOpen?: boolean) {
  const editing = vec?.sel.size ? vecCard() : null;
  if (vec && editing) {
    const v = Math.max(0, Math.round(+raw || 0));
    vec.sel.forEach(i => {
      const p = editing.pts[i];
      if (p) p.r = v;
    });
    renderCard(editing);
    drawVec();
    syncCornerPop();
    save();
    return;
  } // editing points: round just the picked corners
  const cs = selCards().filter(roundable);
  if (!cs.length) return;
  const v = Math.max(0, Math.min(999, Math.round(+raw || 0)));
  cs.forEach(c => {
    c.radius = v;
    renderCard(c);
  });
  selectOnly(cs.map(c => c.id));
  save();
  showCorners(cs);
  if (!keepOpen) {
    rebuildBar();
    closeSbPops();
  }
}

function initCorners() {
  $('selbar').addEventListener('input', e => {
    const p = syncPair(e.target, 'data-corners-range', 'data-corners-num');
    if (!p) return;
    markOnce('corners');
    setCorners(p.r.value, true);
  });

  $('selbar').addEventListener('change', () => {
    marks.corners = false;
  });

  $('selbar').addEventListener('keydown', e => {
    if (!closestTo(e.target, '[data-corners-num]')) return;
    e.stopPropagation();
    if (e.key === 'Enter') {
      closeSbPops();
      rebuildBar();
    }
  });

  $('selbar').addEventListener(
    'click',
    e => {
      if (!closestTo(e.target, '[data-corners-reset]')) return;
      e.stopImmediatePropagation();
      resetCorners();
    },
    true,
  );

  $('selbar').addEventListener(
    'click',
    e => {
      const v = closestTo(e.target, '[data-corners]')?.dataset.corners;
      if (v === undefined) return;
      e.stopImmediatePropagation();
      remember();
      setCorners(v);
    },
    true,
  );
}

export const corners = group({ on: every(roundable), html: cornersHtml, init: initCorners });

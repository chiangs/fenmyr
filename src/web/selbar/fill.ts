import { typesWith } from '../../shared/cardTypes.ts';
import type { Card, CardOf } from '../../shared/model.ts';
import { renderCard, STROKE_TEXT } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { SHAPE_FILL } from '../cards/shapes.ts';
import { colorLabel } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { remember, save } from '../core/history.ts';
import { cssToHex } from '../ui/color.ts';
import { cardEl, closestTo, htmlIn } from '../ui/dom.ts';
import { closeSbPops, colourTrig, G, marks, openBarColor, pop, rebuildBar } from './barKit.ts';
import type { SelBarContext } from './context.ts';
import { every, group } from './group.ts';
import { opacityHtml } from './opacity.ts';
import { selCards } from './selected.ts';

const BOX_FILLS = [
  '#ffffff',
  '#f4f4f5',
  '#e4e4e7',
  '#a1a1aa',
  '#27272a',
  '#ffdcd8',
  '#ffe3bd',
  '#e0edd3',
  '#d9e7f3',
  '#ebe1f2',
  '#f1ebe2',
  '#f6b45e',
];
const TEXT_FILLS = ['#27272a', '#ffffff', '#ff5a6e', '#f6b45e', '#f7b955', '#5fc795', '#4f9dff', '#9b7bff'];

const ANY_FILL = typesWith('anyFill'),
  TEXT_COLOUR = typesWith('textColour');
// a box holding a picture has nothing to fill, nor has an open pen shape or an open icon (an arrow)
const fillable = (c: Card) =>
  ANY_FILL.includes(c.type) &&
  !(c.type === 'box' && c.src) &&
  !(c.type === 'penShape' && !c.closed) &&
  !(c.type === 'icon' && !iconClosed(c.icon || 'star'));
const takesFill = (c: Card): c is CardOf<'box' | 'screen' | 'penShape' | 'icon'> =>
  c.type === 'box' || c.type === 'screen' || c.type === 'penShape' || c.type === 'icon';
const isTextFill = (c: Card) => TEXT_COLOUR.includes(c.type);
// an icon's colour has no hollow version, so No fill is left out wherever one is selected
const colourTip = (cs: readonly Card[]) => (cs.every(c => c.type === 'icon') ? 'Colour' : 'Text colour');

// going to No fill: if it has no border yet, it gets one in the color the fill had, so it never just disappears
function autoBorder(c: Card, was: string | null | undefined) {
  if (c.stroke && (c.sw ?? 0) > 0) return;
  c.stroke = cssToHex(was ?? '') || '#27272a';
  c.sw = STROKE_TEXT.includes(c.type) ? 1 : 2;
}

const fillOf = (c: Card) =>
  c.type === 'box'
    ? c.fill || '#e4e4e7'
    : c.type === 'screen'
      ? c.fill || '#ffffff'
      : c.type === 'penShape'
        ? c.fill
        : c.type === 'icon'
          ? c.fill || 'none'
          : '';

const dot = (attr: string, v: string, on: boolean) => {
  const cls = on ? 'on' : '';
  return `<button data-${attr}="${v}" data-tip="${v}" aria-label="${v}"
    style="background:${v}" class="${cls}"></button>`;
};

// box (and screen) fill: wireframe grays, your pastels, and any color
function boxFillHtml(cs: [Card, ...Card[]]) {
  const f = cs[0],
    cur = fillOf(f) || '#ffffff',
    none = cur === 'none',
    noneCls = none ? ' sb-none' : '',
    bg = none ? '' : cur,
    noneOn = none ? 'on' : '',
    dots = BOX_FILLS.map(v => dot('bfill', v, cur.toLowerCase() === v)).join(''),
    opacity = opacityHtml(cs),
    trig = colourTrig('fill', `<i class="sb-cur${noneCls}" style="background:${bg}"></i>`);
  return G(
    'fill',
    pop(
      'fill',
      trig,
      `<div class="sb-fillbox"><div class="sb-dots sb-fills"><button data-bfill="none" data-tip="No fill" aria-label="No fill" class="sb-nofill ${noneOn}"></button>${dots}<button class="sb-anycolor" data-bfwheel="1" data-tip="Any colour" aria-label="Any colour"></button></div>${opacity}</div>`,
      'Fill',
    ),
  );
}

// the colour a new card of its kind has: an icon's and wireframe text's is set (tools/place.ts), a title has none of
// its own and follows the theme
const defaultOf = (c: Card) => (c.type === 'bigTitle' ? '' : '#27272a');
const colourOf = (c: Card) => (c.type === 'bigTitle' ? c.tc || '' : c.color || '#27272a');
const allDefault = (cs: readonly Card[]) => cs.every(c => colourOf(c) === defaultOf(c));
// the trigger's dot: the colour, or the theme's ink for a title that follows it (No fill crosses it out instead)
const dotColour = (v: string) => (v && v !== 'none' ? v : 'var(--ink)');

// the colour of titles' and wireframe text's letters, with No fill (hollow letters), and of icons
function textFillHtml(key: 'iconColour' | 'textColour', cs: [Card, ...Card[]]) {
  const f = cs[0],
    icons = cs.some(c => c.type === 'icon'),
    tip = colourTip(cs),
    cur = colourOf(f),
    none = cur === 'none',
    noneCls = none ? ' sb-none' : '',
    c = dotColour(cur),
    noneOn = none ? 'on' : '',
    noFill = icons
      ? ''
      : `<button data-tf="none" data-tip="No fill" aria-label="No fill" class="sb-nofill ${noneOn}"></button>`,
    // Default looks like a connector's Default, half light and half dark, so it stands apart from the colours
    defOn = allDefault(cs) ? 'on' : '',
    def = `<button data-tf="default" data-tip="Default" aria-label="Default" class="sb-wdef ${defOn}"></button>`,
    dots = TEXT_FILLS.map(v => dot('tf', v, cur.toLowerCase() === v)).join(''),
    glyph = tip === 'Colour' ? 'drop' : 'text-colour',
    trig = colourTrig(glyph, `<i class="sb-cur sb-tcur${noneCls}" style="--c:${c}"></i>`);
  return G(
    key,
    pop(
      'tfill',
      trig,
      `<div class="sb-dots sb-fills">${noFill}${def}${dots}<button class="sb-anycolor" data-tfwheel="1" data-tip="Any colour" aria-label="Any colour"></button></div>`,
      tip,
      tip,
    ),
  );
}

// a shape's colour: the named shape colours, No fill (not for lines), or any colour
export function shapeFillHtml(one: CardOf<'shape'>) {
  const fill = one.fill || 'gray',
    named = !!SHAPE_FILL[fill],
    cur = named ? `var(--sh-${fill})` : fill,
    noneOn = one.fill === 'none' ? 'on' : '',
    noFill =
      one.shape === 'line'
        ? ''
        : `<button data-sf="none" data-tip="No fill" aria-label="No fill" class="sb-nofill ${noneOn}"></button>`,
    dots = Object.keys(SHAPE_FILL)
      .map(n => {
        const label = colorLabel(n),
          cls = fill === n ? 'on' : '';
        return `<button data-sf="${n}" data-tip="${label}" aria-label="${label}"
          style="background:var(--sh-${n})" class="${cls}"></button>`;
      })
      .join(''),
    anyCls = named ? '' : 'on',
    anyStyle = named ? '' : ` style="--any:${fill}"`,
    anyValue = named ? '#f6b45e' : fill,
    trig = colourTrig('fill', `<i class="sb-cur" style="background:${cur}"></i>`);
  return pop(
    'color',
    trig,
    `<div class="sb-dots">${noFill}${dots}<label class="sf-any ${anyCls}" data-tip="Any colour"${anyStyle}><input type="color" data-sfany value="${anyValue}"></label></div>`,
    'Colour',
  );
}

// v is a colour, 'none' for hollow letters, or 'default' for the colour each card's kind starts with
function setTextFill(v: string) {
  const cs = selCards().filter(isTextFill),
    first = cs[0];
  if (!first) return;
  cs.forEach(c => {
    const el = cardEl(c.id)?.querySelector(c.type === 'bigTitle' ? '.text' : '.tx'),
      had = c.type === 'bigTitle' ? c.tc : c.color,
      to = v === 'default' ? defaultOf(c) : v;
    if (to === 'none' && had !== 'none') autoBorder(c, had && had !== 'none' ? had : el && getComputedStyle(el).color);
    if (c.type === 'bigTitle') {
      if (to === '') delete c.tc;
      else c.tc = to;
    } else c.color = to;
    renderCard(c);
  });
  selectOnly(cs.map(c => c.id));
  save();
  const t = htmlIn($('selbar'), '.sb-tcur')[0],
    cur = colourOf(first),
    def = allDefault(cs);
  if (t) {
    t.classList.toggle('sb-none', cur === 'none');
    t.style.setProperty('--c', dotColour(cur));
  }
  htmlIn($('selbar'), '[data-tf]').forEach(b => {
    b.classList.toggle('on', b.dataset.tf === 'default' ? def : b.dataset.tf === cur.toLowerCase());
  });
}

function setFill(v: string, keep?: boolean) {
  const cs = selCards().filter(fillable);
  if (!cs.length) return;
  cs.forEach(c => {
    // an icon without its fill still shows its glyph, so it needs no border to stay seen
    if (v === 'none' && c.type !== 'icon' && fillOf(c) !== 'none') autoBorder(c, fillOf(c));
    if (takesFill(c)) c.fill = v;
    renderCard(c);
  });
  selectOnly(cs.map(c => c.id));
  save();
  const t = htmlIn(document, '[data-pop="fill"] .sb-cur')[0];
  if (t) {
    t.style.background = v === 'none' ? '' : v;
    t.classList.toggle('sb-none', v === 'none');
  }
  htmlIn(document, '[data-bfill]').forEach(b => {
    b.classList.toggle('on', b.dataset.bfill === v);
  });
  if (!keep) {
    rebuildBar();
    closeSbPops();
  }
}

export function initShapeFill() {
  $('selbar').addEventListener('click', e => {
    const v = closestTo(e.target, '[data-sf]')?.dataset.sf,
      cs = selCards(),
      one = cs[0];
    if (v === undefined || one?.type !== 'shape') return;
    if (v === 'none' && one.fill !== 'none' && one.shape !== 'line')
      autoBorder(one, SHAPE_FILL[one.fill || 'gray'] || one.fill);
    one.fill = v;
    cs.forEach(c => {
      renderCard(c);
    });
    selectOnly(cs.map(c => c.id));
    rebuildBar();
    save();
  });

  $('selbar').addEventListener('input', e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.matches('[data-sfany]')) return;
    const one = selCards()[0];
    if (one?.type !== 'shape') return;
    one.fill = t.value;
    renderCard(one);
    selectOnly([one.id]);
    closestTo(t, '.sf-any')?.style.setProperty('--any', t.value);
    save();
  });
}

function initTextFill() {
  $('selbar').addEventListener(
    'click',
    e => {
      const b = closestTo(e.target, '[data-tf], [data-tfwheel]');
      if (!b) return;
      e.stopImmediatePropagation();
      remember();
      if (b.dataset.tf !== undefined) return setTextFill(b.dataset.tf);
      const cs = selCards().filter(isTextFill),
        first = cs[0],
        was = cs.map(c => ({ tc: c.tc, color: c.color, stroke: c.stroke, sw: c.sw }));
      openBarColor({
        title: colourTip(cs),
        hex: cssToHex((first?.type === 'bigTitle' ? first.tc : first?.color) ?? '') || '#27272a',
        presets: TEXT_FILLS,
        apply: hex => setTextFill(hex),
        reset: () => {
          cs.forEach((c, i) => {
            Object.assign(c, was[i]);
            renderCard(c);
          });
          save();
        },
      });
    },
    true,
  );
}

function initFill() {
  $('selbar').addEventListener(
    'click',
    e => {
      const v = closestTo(e.target, '[data-bfill]')?.dataset.bfill;
      if (v === undefined) return;
      e.stopImmediatePropagation();
      remember();
      setFill(v);
    },
    true,
  );

  $('selbar').addEventListener(
    'click',
    e => {
      if (!closestTo(e.target, '[data-bfwheel]')) return;
      e.stopImmediatePropagation();
      const cs = selCards().filter(fillable),
        first = cs[0];
      if (!first) return;
      remember();
      const was = cs.map(c => (takesFill(c) ? c.fill : undefined));
      openBarColor({
        title: 'Fill',
        hex: cssToHex(fillOf(first)) || '#ffffff',
        presets: ['#ffffff', '#e4e4e7', '#27272a', '#ffdcd8', '#ffe3bd', '#e0edd3', '#d9e7f3', '#ebe1f2', '#f6b45e'],
        apply: hex => setFill(hex, true),
        reset: () => {
          cs.forEach((c, i) => {
            const v = was[i];
            if (takesFill(c)) {
              if (v === undefined) delete c.fill;
              else c.fill = v;
            }
            renderCard(c);
          });
          save();
        },
      });
    },
    true,
  );

  $('selbar').addEventListener('input', e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.matches('[data-bfany]')) return;
    if (!marks.fill) {
      remember();
      marks.fill = true;
    }
    setFill(t.value, true);
  });

  $('selbar').addEventListener('change', e => {
    if (e.target instanceof Element && e.target.matches('[data-bfany]')) {
      marks.fill = false;
      rebuildBar();
    }
  });
}

const isIcon = (c: Card) => c.type === 'icon';
const everyFillable = every(fillable);
// a box's fill and an icon's are one dropdown; a selection of both has no fill to offer, as each has its own look
const fills = (ctx: SelBarContext) => {
  const cs = everyFillable(ctx);
  return cs && (cs.every(isIcon) || !cs.some(isIcon)) ? cs : null;
};
export const fill = group({ on: fills, html: boxFillHtml, init: initFill });

const everyText = every(isTextFill);
// Colour, for icons alone: it came with Change icon, and an icon's colour has no hollow version
const icons = (ctx: SelBarContext) => {
  const cs = everyText(ctx);
  return cs?.every(isIcon) ? cs : null;
};
const words = (ctx: SelBarContext) => (icons(ctx) ? null : everyText(ctx));
export const iconColour = group({ on: icons, html: cs => textFillHtml('iconColour', cs) });
export const textColour = group({ on: words, html: cs => textFillHtml('textColour', cs), init: initTextFill });

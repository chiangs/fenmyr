import type { Wire } from '../../shared/model.ts';
import { type Arrow, arrowOf, isArrow, setArrow } from '../../shared/wireArrow.ts';
import { applyKind, isKind, type Kind, kindOf } from '../../shared/wireKind.ts';
import { cleanLabel } from '../../shared/wireLabel.ts';
import { renderWires, wireColor, wireW } from '../canvas/wires.ts';
import { editWireWords } from '../canvas/wireWords.ts';
import { $ } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { session, wireById } from '../core/state.ts';
import { keepSettings, type Settings, settings } from '../settings/settings.ts';
import { closestTo, oneIn } from '../ui/dom.ts';
import { segHtml, setSeg } from '../ui/seg.ts';
import { caret, closeSbPops, colourTrig, G, ICON, moreHtml, openBarColor, pop } from './barKit.ts';
import type { SelBarContext } from './context.ts';
import { group } from './group.ts';

const WCOL = [
  ['Default (follows the theme)', ''],
  ['Ink', '#3b342d'],
  ['Snow', '#ffffff'],
  ['Lingonberry', '#dc4b3e'],
  ['Cloudberry', '#f0b04a'],
  ['Moss', '#6fae5a'],
  ['Fjord', '#4f8fc9'],
  ['Heather', '#a98ad6'],
  ['Birch', '#c9b49a'],
];

const WEIGHTS: [number, string][] = [
  [2, 'Regular'],
  [4, 'Medium'],
  [6, 'Bold'],
];

const ARROW_NAMES: [Arrow, string][] = [
  ['none', 'No arrow'],
  ['end', 'Arrow at the end'],
  ['both', 'Arrows at both ends'],
];

const KIND_NAMES: [Kind, string, string][] = [
  ['flow', 'Flow', 'goes next'],
  ['hierarchy', 'Hierarchy', 'is part of'],
  ['plain', 'Plain', 'relates to'],
];

const SHAPES = [
  { value: 'curve', text: 'Curved', title: 'Curved wire (drag the middle dot to bend it)' },
  { value: 'straight', text: 'Straight', title: 'Straight wire' },
  {
    value: 'angled',
    text: 'Angled',
    title: 'Angled wire: square corners, for charts and trees (drag the middle dot to move the turn)',
  },
];
type Shape = 'curve' | 'straight' | 'angled';
const isShape = (a: string | undefined): a is Shape => a === 'curve' || a === 'straight' || a === 'angled';
const shapeOf = (lw: Wire): Shape => (lw.angled ? 'angled' : lw.bend === 0 ? 'straight' : 'curve');

const tb = (a: string, label: string, on: boolean, tip: string, disabled = false) => {
  const cls = on ? 'on' : '',
    off = disabled ? ' disabled' : '';
  return `<button class="sb-txt ${cls}" data-wb="${a}" data-tip="${tip}"${off}>${label}</button>`;
};

const wline = (n: number) =>
  `<svg class="sb-wl" width="26" height="14" viewBox="0 0 26 14"><line x1="3" y1="7" x2="23" y2="7" stroke="currentColor" stroke-width="${n}" stroke-linecap="round"/></svg>`;

// a line with the arrowheads a wire has, drawn like wline
const aline = (a: Arrow) => {
  const tail = a === 'both' ? '<polyline points="9 3 3 7 9 11"/>' : '',
    head = a === 'none' ? '' : '<polyline points="17 3 23 7 17 11"/>';
  return `<svg class="sb-wl" width="26" height="14" viewBox="0 0 26 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="7" x2="23" y2="7"/>${tail}${head}</svg>`;
};

// what the bar shows depends on all of these and the window's width; the bar is rebuilt only when this changes
export const wireKey = (lw: Wire) => {
  const room = Math.round(innerWidth / 30),
    ends = !!(lw.pa || lw.pb),
    words = cleanLabel(lw.label);
  return `w${room}${lw.id}${lw.bend}${lw.angled}${lw.turn}${lw.dash}${kindOf(lw)}${arrowOf(lw)}${ends}${lw.w}${lw.color}${words}`;
};

const colourHtml = (lw: Wire) => {
  const cw = wireColor(lw),
    colours = WCOL.map(([n, hex]) => {
      const cls = (cw === hex ? 'on' : '') + (hex ? '' : ' sb-wdef'),
        style = hex ? `background:${hex}` : '';
      return `<button data-wb="col:${hex}" data-tip="${n}" aria-label="${n}" class="${cls}" style="${style}"></button>`;
    }).join(''),
    dots = `${colours}<button data-wb="colcustom" data-tip="Pick another colour…" aria-label="Pick another colour…"
      class="sb-wcustom"></button>`,
    curCls = cw ? '' : ' sb-wdef',
    curStyle = cw ? `background:${cw}` : '',
    trig = colourTrig('pen', `<i class="sb-cur${curCls}" style="${curStyle}"></i>`);
  return G('wireColour', pop('wcol', trig, `<div class="sb-dots">${dots}</div>`, 'Wire colour'));
};

const weightHtml = (lw: Wire) => {
  const ww = wireW(lw),
    CARET = caret(),
    weights = WEIGHTS.map(([n, t]) => {
      const cls = ww === n ? 'on' : '',
        line = wline(n);
      return `<button data-wb="w:${n}" class="${cls}">${line}<span>${t}</span></button>`;
    }).join(''),
    current = wline(ww);
  return G('wireWeight', pop('wwt', `${current}${CARET}`, `<div class="sb-sizelist">${weights}</div>`, 'Wire weight'));
};

const kindHtml = (lw: Wire) => {
  const CARET = caret(),
    kind = kindOf(lw),
    kinds = KIND_NAMES.map(([k, t, hint]) => {
      const cls = kind === k ? 'on' : '';
      return `<button data-wb="kind:${k}" class="${cls}"><span>${t}</span><em>${hint}</em></button>`;
    }).join(''),
    shownKind = KIND_NAMES.find(([k]) => k === kind)?.[1] ?? '';
  return G(
    'wireKind',
    pop('wkind', `<b>${shownKind}</b>${CARET}`, `<div class="sb-sizelist">${kinds}</div>`, 'Kind of wire'),
  );
};

const arrowsHtml = (lw: Wire) => {
  const CARET = caret(),
    heads = arrowOf(lw),
    arrows = ARROW_NAMES.map(([a, t]) => {
      const cls = heads === a ? 'on' : '',
        line = aline(a);
      return `<button data-wb="arrow:${a}" class="${cls}">${line}<span>${t}</span></button>`;
    }).join(''),
    shown = aline(heads);
  return G('wireArrows', pop('warr', `${shown}${CARET}`, `<div class="sb-sizelist">${arrows}</div>`, 'Arrowheads'));
};

// Flip swaps which end has the arrow, so with none or both there is nothing it could change
const flipHtml = (lw: Wire) => {
  const flips = arrowOf(lw) === 'end',
    flipTip = flips ? 'Swap which end has the arrow' : 'Flip needs an arrow at one end only';
  return G('wireFlip', tb('flip', 'Flip', false, flipTip, !flips));
};

const moreAndDeleteHtml = () => {
  const del = ICON.del ?? '',
    more = moreHtml();
  return G(
    'wireMoreAndDelete',
    `${more}<button class="sb-ic" data-wb="del" data-tip="Delete" aria-label="Delete">${del}</button>`,
  );
};

function initWireBar(place: () => void) {
  $('selbar').addEventListener(
    'click',
    e => {
      const a = closestTo(e.target, '[data-wb]')?.dataset.wb ?? closestTo(e.target, '[data-wshape] button')?.dataset.v,
        l = session.selWire ? wireById(session.selWire) : undefined;
      if (!a || !l) return;
      e.stopImmediatePropagation();
      // an angled wire keeps its bend, so Curved brings the curve back
      if (a === 'curve') {
        delete l.angled;
        if (l.bend === 0) delete l.bend;
      }
      if (a === 'straight') {
        delete l.angled;
        l.bend = 0;
      }
      if (a === 'angled') l.angled = true;
      // the next connector you draw starts like this one: its weight and colour, straight or angled (curved is the default),
      // and its kind unless it is plain
      const keepStyle = () => {
        const shape: NonNullable<Settings['wireStyle']> = l.angled ? { angled: true } : l.bend === 0 ? { bend: 0 } : {},
          kind = kindOf(l),
          style = {
            ...(l.w ? { w: l.w } : {}),
            ...(l.color ? { color: l.color } : {}),
            ...shape,
            ...(kind === 'plain' ? {} : { kind }),
          };
        if (Object.keys(style).length) settings.wireStyle = style;
        else delete settings.wireStyle;
        keepSettings();
      };
      // A new shape changes nothing else on the bar, so the bar stays and its pill slides to the shape
      if (isShape(a)) {
        keepStyle();
        const shapes = oneIn($('selbar'), '[data-wshape]');
        if (shapes) setSeg(shapes, shapeOf(l));
        $('selbar').dataset.key = wireKey(l);
        renderWires();
        save();
        place();
        return;
      }
      if (a.startsWith('kind:')) {
        const k = a.slice(5);
        if (isKind(k)) {
          applyKind(l, k);
          keepStyle();
        }
        closeSbPops();
      }
      if (a.startsWith('col:')) {
        const hex = a.slice(4);
        if (hex) l.color = hex;
        else delete l.color;
        keepStyle();
        closeSbPops();
      }
      if (a.startsWith('w:')) {
        const n = +a.slice(2);
        if (n === 4 || n === 6) l.w = n;
        else delete l.w;
        keepStyle();
        closeSbPops();
      }
      if (a === 'reset') {
        delete l.w;
        delete l.color;
        // the shape stays, as Reset is for the weight and colour
        const kept = settings.wireStyle;
        if (kept) {
          delete kept.w;
          delete kept.color;
          if (!Object.keys(kept).length) delete settings.wireStyle;
        }
        keepSettings();
      }
      if (a === 'colcustom') {
        openBarColor({
          title: 'Wire colour',
          hex: wireColor(l) || '#6b6259',
          presets: ['#3b342d', '#ffffff', '#dc4b3e', '#f0b04a', '#6fae5a', '#4f8fc9', '#a98ad6', '#c9b49a'],
          apply: hex => {
            l.color = hex;
            keepStyle();
            renderWires();
            save();
          },
          reset: () => {
            delete l.color;
            keepStyle();
            renderWires();
            save();
          },
        });
        return;
      }
      if (a === 'label') {
        editWireWords(l.id);
        return;
      }
      if (a === 'dash') l.dash = !l.dash;
      if (a.startsWith('arrow:')) {
        const heads = a.slice(6);
        if (isArrow(heads)) setArrow(l, heads);
        closeSbPops();
      }
      if (a === 'flip') {
        [l.a, l.b] = [l.b, l.a];
        const { pa, pb } = l;
        if (pb) l.pa = pb;
        else delete l.pa;
        if (pa) l.pb = pa;
        else delete l.pb;
        if (l.bend) l.bend = -l.bend;
        // the bar stays where it was, now measured from the other end
        if (l.turn !== undefined) l.turn = Math.round((1 - l.turn) * 1000) / 1000;
      }
      if (a === 'auto') {
        delete l.pa;
        delete l.pb;
      }
      if (a === 'del') {
        session.board.wires = session.board.wires.filter(x => x !== l);
        session.selWire = null;
      }
      $('selbar').dataset.key = '';
      renderWires();
      save();
      place();
    },
    true,
  );
}

// The wire's bar is made of groups like any other: colour, weight, label, kind, curved, straight or angled, dashes,
// arrowheads, flip, auto ends and reset. Its handlers are wired once, on the first.
const wireOf = (ctx: SelBarContext) => (ctx.kind === 'wire' ? ctx.wire : null);
const onWire = (html: (lw: Wire) => string) => group({ on: wireOf, html });

export const wireColour = group({ on: wireOf, html: colourHtml, init: initWireBar });
export const wireWeight = onWire(weightHtml);
export const wireLabel = onWire(lw =>
  G('wireLabel', tb('label', 'Label', !!cleanLabel(lw.label), 'Label the wire (or double-click it)')),
);
export const wireKind = onWire(kindHtml);
export const wireShape = onWire(lw =>
  G('wireShape', segHtml({ label: 'Wire shape', options: SHAPES, value: shapeOf(lw), attrs: 'data-wshape' })),
);
export const wireDash = onWire(lw =>
  G('wireDash', tb('dash', 'Dashed', !!lw.dash, 'Dashed wire: an optional or maybe path')),
);
export const wireArrows = onWire(arrowsHtml);
export const wireFlip = onWire(flipHtml);
export const wireAuto = group({
  on: ctx => {
    const lw = wireOf(ctx);
    return lw?.pa || lw?.pb ? lw : null;
  },
  html: () => G('wireAuto', tb('auto', 'Auto ends', false, 'Let the wire choose where it meets each card again')),
});
export const wireReset = group({
  on: ctx => {
    const lw = wireOf(ctx);
    return lw?.w || lw?.color ? lw : null;
  },
  html: () => G('wireReset', tb('reset', 'Reset', false, 'Back to the default weight and colour')),
});
export const wireMoreAndDelete = onWire(moreAndDeleteHtml);

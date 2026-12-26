import { labelOf } from '../../shared/cardTypes.ts';
import type { Card } from '../../shared/model.ts';
import { $ } from '../core/dom.ts';
import { syncScreenBar } from '../tools/screenTool.ts';
import { initSketchNudge } from '../tools/sketchNudge.ts';
import { whileLooking } from '../ui/away.ts';
import { placeSegs } from '../ui/seg.ts';
import { syncMore } from '../ui/toolbarConfig.ts';
import { autoPieces } from '../wireframe/pieceAuto.ts';
import { initPiecePick, syncPicker } from '../wireframe/piecePick.ts';
import { initScreenHints } from '../wireframe/screenHint.ts';
import { arrange, pieceAlign } from './arrange.ts';
import { initBarKeys, keepFocus } from './barKeys.ts';
import { closeSbPops, endVisit, initIcons, initPops, snapSoon } from './barKit.ts';
import { collectionHeader, colour } from './colours.ts';
import { type BarContext, barContext, barPaused, type SelBarContext } from './context.ts';
import { corners } from './corners.ts';
import {
  grouping,
  moreAndDelete,
  newSection,
  newSketch,
  prototype,
  removeSection,
  renameSection,
  tilt,
} from './end.ts';
import { fill, iconColour, textColour } from './fill.ts';
import { fitSelbar, rowsIn, unfit } from './fit.ts';
import { floatBar, floatModeBar, floatModeCard } from './float.ts';
import { initFontPop } from './fontPop.ts';
import { type BarGroup, group } from './group.ts';
import { lineStyle } from './lineStyle.ts';
import { opacity } from './opacity.ts';
import { type BarKey, ORDER, SETS } from './order.ts';
import { drawOverlays } from './overlays.ts';
import {
  canvas,
  colourCard,
  crop,
  cropBar,
  doc,
  due,
  imageSpot,
  label,
  link,
  spotify,
  tags,
  vaultNote,
} from './own.ts';
import { changeIcon } from './pieceIcon.ts';
import { size, syncSize } from './pieceSize.ts';
import { pieces } from './pieces.ts';
import { pieceFont, pieceType, syncType } from './pieceType.ts';
import { spacing } from './spacing.ts';
import { stroke } from './stroke.ts';
import { align, font, lists, styles, syncAlign, syncTypingFormats, textSize } from './textBar.ts';
import { initTypingFocus } from './typingFocus.ts';
import {
  wireArrows,
  wireAuto,
  wireColour,
  wireDash,
  wireFlip,
  wireKey,
  wireKind,
  wireLabel,
  wireMoreAndDelete,
  wireReset,
  wireShape,
  wireWeight,
} from './wireBar.ts';

// the bar is rebuilt only when one of these changes on a selected card: moving and resizing don't count (the size
// fields follow them without a rebuild), nor does alignment (its pill slides in the bar it keeps), but dropping into a
// screen does, since the bar then offers Align ▾
const KEY_FIELDS = [
  'id',
  'tcase',
  'tc',
  'fill',
  'squig',
  'lh',
  'ls',
  'stroke',
  'sw',
  'sdash',
  'dl',
  'dg',
  'radius',
  'color',
  'head',
  'count',
  'label',
  'hideName',
  'hideHex',
  'url',
  'fs',
  'font',
  'bold',
  'italic',
  'under',
  'strike',
  'group',
  'onFrame',
  'device',
  'name',
  'icon',
  'locked',
  'opacity',
];
function cardKey(c: Card) {
  const r: Record<string, unknown> = c,
    fields = KEY_FIELDS.map(k => String(r[k])).join();
  return `${fields}${(c.tags || []).join('|')}${Math.round(c.r || 0)}${!!c.tilted}${!!r.cropEdit}${!!r.src}`;
}

const headingOf = (cs: Card[]) => {
  const one = cs.length === 1 ? cs[0] : undefined;
  if (!one) return `${cs.length} selected`;
  // a kanban is a collection drawn as columns, and named for how it looks
  return one.type === 'collection' && one.kanban ? 'Kanban' : labelOf(one.type);
};

const heading = group({
  on: ctx => (ctx.kind === 'wire' ? 'Wire' : ctx.crop ? 'Crop' : headingOf(ctx.cards)),
  html: words => `<span class="sb-label">${words}</span>`,
});

// Every group the bar can show, one for each row of order.ts, so a row with no group fails tsc. Each one says for
// itself whether it shows.
const GROUPS: Record<BarKey, BarGroup> = {
  name: heading,
  arrange,
  pieceAlign,
  colour,
  iconColour,
  fill,
  textColour,
  stroke,
  wireColour,
  wireWeight,
  lineStyle,
  opacity,
  label,
  wireLabel,
  tags,
  due,
  changeIcon,
  colourCard,
  collectionHeader,
  renameSection,
  font,
  pieceFont,
  styles,
  lists,
  align,
  spacing,
  textSize,
  pieceType,
  size,
  corners,
  tilt,
  wireKind,
  wireShape,
  wireDash,
  wireArrows,
  doc,
  canvas,
  vaultNote,
  spotify,
  link,
  crop,
  imageSpot,
  pieces,
  newSketch,
  newSection,
  prototype,
  grouping,
  removeSection,
  wireFlip,
  wireAuto,
  wireReset,
  moreAndDelete,
  wireMoreAndDelete,
};

// Each set is one element around its groups, in the table's order and left out when none of them shows, and the sets
// are in a row, which fit.ts divides into more when the bar is too long for the room. The crop bar is no part of the
// table: its three buttons follow the name in the row.
const SET_GROUPS = SETS.map(set => ({ set, groups: ORDER.filter(r => r.set === set).map(r => GROUPS[r.key]) }));

const barHtml = (ctx: SelBarContext) => {
  const sets = SET_GROUPS.map(({ set, groups }) => {
    const inside = groups.map(g => g.html(ctx)).join('');
    return inside && `<span class="sb-set" data-set="${set}">${inside}</span>`;
  });
  const inRow = sets.join('') + cropBar.html(ctx);
  return `<span class="sb-row">${inRow}</span>`;
};

function drawCards(bar: HTMLElement, ctx: Extract<BarContext, { kind: 'selection' }>) {
  const cs = ctx.cards;
  if (bar.classList.contains('typing') !== ctx.typing) {
    bar.classList.toggle('typing', ctx.typing);
    syncTypingFormats();
  }
  const key = (document.body.classList.contains('dark') ? 'd' : 'l') + cs.map(cardKey).join();
  // never rebuild under an open dropdown for the SAME things (it would yank the slider out from under you); a new selection always gets a fresh bar
  const ids = cs.map(c => c.id).join();
  if (bar.dataset.ids !== ids) {
    closeSbPops();
    bar.dataset.ids = ids;
  }
  if (bar.dataset.key === key || bar.querySelector('.sb-popw.open')) {
    syncSize(bar, cs);
    syncType(bar);
    syncAlign(bar);
    return;
  }
  bar.dataset.key = key;
  keepFocus(bar, () => {
    bar.innerHTML = barHtml(ctx);
    unfit();
    placeSegs(bar);
  });
  snapSoon();
}

function drawWire(bar: HTMLElement, ctx: Extract<BarContext, { kind: 'wire' }>) {
  const key = wireKey(ctx.wire);
  if (bar.dataset.key === key) return;
  bar.dataset.key = key;
  keepFocus(bar, () => {
    bar.innerHTML = barHtml(ctx);
    unfit();
    placeSegs(bar);
  });
}

// this runs every frame, so it only writes when something changed
function clearBar(bar: HTMLElement) {
  closeSbPops();
  if (bar.dataset.ids) bar.dataset.ids = '';
  if (bar.dataset.key !== '') bar.dataset.key = '';
}

function drawBar(bar: HTMLElement, ctx: SelBarContext | null) {
  const show = (on: boolean) => {
    $('dock').classList.toggle('ctx', on); // on a phone the strip takes the hub's place
    bar.classList.toggle('on', on);
  };
  if (!ctx) {
    show(false);
    return clearBar(bar);
  }
  switch (ctx.kind) {
    case 'selection':
      show(true);
      return drawCards(bar, ctx);
    case 'wire':
      show(true);
      return drawWire(bar, ctx);
    default: {
      const unknown: never = ctx;
      return unknown;
    }
  }
}

// The content stays current during a gesture though no one sees it: Ctrl+B presses the bar's own Bold, and the bar
// is back the moment the gesture ends. The mode card and the mode bar go first, as the selection bar keeps clear of them.
export function placeSelbar() {
  const bar = $('selbar'),
    ctx = barContext();
  floatModeCard();
  floatModeBar();
  drawBar(bar, ctx);
  floatBar(bar, ctx, barPaused(), {
    rows: room => rowsIn(bar, room),
    apply: (room, least) => fitSelbar(bar, room, least),
  });
}

export function initSelbar() {
  initIcons();
  initFontPop();
  initPiecePick();
  initScreenHints();
  initSketchNudge();

  // the bars and overlays are placed again in every frame of the loop in ui/away.ts, which runs after input, a resize, a change to the board's elements or a transition, because other code moves the cards they follow
  const tick = () => {
    syncScreenBar();
    syncMore();
    autoPieces();
    syncPicker();
    endVisit();
    placeSelbar();
    drawOverlays();
  };
  tick();
  whileLooking(tick);

  $('selbar').addEventListener('pointerdown', e => e.stopPropagation());
  // each group's handlers answer only its own buttons, so the order they are wired in doesn't matter
  for (const g of Object.values(GROUPS)) g.init(placeSelbar);
  cropBar.init(placeSelbar);
  initPops();
  initTypingFocus();
  initBarKeys();
}

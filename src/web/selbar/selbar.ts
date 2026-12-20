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
import { arrange } from './arrange.ts';
import { initBarKeys, keepFocus } from './barKeys.ts';
import { closeSbPops, endVisit, foldSelbar, initIcons, initPops, initTips, snapSoon } from './barKit.ts';
import { collectionColours, noteColours } from './colours.ts';
import { type BarContext, barContext, barPaused, type SelBarContext } from './context.ts';
import { corners } from './corners.ts';
import { grouping, moreAndDelete, newSection, newSketch, prototype, section, sectionColour, tilt } from './end.ts';
import { fill, iconFill, shapeFill, textColour } from './fill.ts';
import { barRoom, floatBar, floatModeBar, floatModeCard } from './float.ts';
import { initFontPop } from './fontPop.ts';
import { group } from './group.ts';
import { lineStyle } from './lineStyle.ts';
import { opacity } from './opacity.ts';
import { drawOverlays } from './overlays.ts';
import { canvas, colour, crop, doc, due, image, imageSpot, label, link, spotify, tags, vaultNote } from './own.ts';
import { changeIcon } from './pieceIcon.ts';
import { size, syncSize } from './pieceSize.ts';
import { pieces } from './pieces.ts';
import { font, syncType, type } from './pieceType.ts';
import { stroke } from './stroke.ts';
import { syncAlign, syncTypingFormats, text } from './textBar.ts';
import { initTypingFocus } from './typingFocus.ts';
import { wire, wireKey } from './wireBar.ts';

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

// Every group the bar can show, in the order it shows them. Each one says for itself whether it shows.
const GROUPS = [
  heading,
  sectionColour,
  pieces,
  arrange,
  size,
  font,
  type,
  changeIcon,
  collectionColours,
  noteColours,
  colour,
  imageSpot,
  image,
  label,
  tags,
  due,
  doc,
  vaultNote,
  canvas,
  link,
  spotify,
  lineStyle,
  shapeFill,
  text,
  fill,
  opacity,
  textColour,
  stroke,
  iconFill,
  corners,
  tilt,
  newSection,
  newSketch,
  prototype,
  section,
  grouping,
  moreAndDelete,
  wire,
  crop,
];

const barHtml = (ctx: SelBarContext) => GROUPS.map(g => g.html(ctx)).join('');

function drawCards(bar: HTMLElement, ctx: Extract<BarContext, { kind: 'selection' }>) {
  const cs = ctx.cards;
  if (bar.classList.contains('typing') !== ctx.typing) {
    bar.classList.toggle('typing', ctx.typing);
    syncTypingFormats();
  }
  const key =
    (document.body.classList.contains('dark') ? 'd' : 'l') + Math.round(innerWidth / 30) + cs.map(cardKey).join();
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
    foldSelbar(bar, barRoom(bar, ctx));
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
    foldSelbar(bar, barRoom(bar, ctx));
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
  floatBar(bar, ctx, barPaused());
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
  for (const g of GROUPS) g.init(placeSelbar);
  initTips();
  initPops();
  initTypingFocus();
  initBarKeys();
}

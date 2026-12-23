// A side folding into a rail, or opening again, as one panel. Script reads where things are drawn at the press, makes the
// change, reads where they end and hands CSS the difference in --fold-* variables. The .fold-* rules in web/style.css run all
// of the motion. The layout is final from the first frame, so what is pressed is where it will be, and a second press part way
// starts from where things are drawn.
import { $, stage } from '../core/dom.ts';
import { htmlIn } from './dom.ts';
import { motionOff } from './motion.ts';
import { springFor } from './seg.ts';

export type FoldSide = 'l' | 'r';
type Box = { l: number; t: number; r: number; b: number };
/** A surface as drawn: its outline and its corners. */
type Panel = { box: Box; radius: string };
/** Something on a surface as drawn: where it is, and how far a fade has got (1 is whole). */
type Seen = { box: Box; shown: number };
type Look = {
  // the widgets' outline while the side is open, the rail's while it is folded
  panel: Panel | null;
  widgets: Map<HTMLElement, Seen>;
  buttons: Map<HTMLElement, Seen>;
  // the right side's toolbar, which goes to one column
  toolbar: Panel | null;
  tools: Map<HTMLElement, Seen>;
  title: Box | null;
};

const CLASSES = [
  'fold-panel',
  'fold-keep',
  'fold-move',
  'fold-tuck',
  'fold-in',
  'fold-out',
  'fold-clip',
  'fold-clip-in',
];
const COLUMN = { l: 'side', r: 'sideR' } as const;
const RAIL = { l: 'rail', r: 'railR' } as const;

const hooks: (() => void)[] = [];
// what each side's running fold has marked, to clear when it ends
const running: Record<FoldSide, Set<HTMLElement> | null> = { l: null, r: null };

/** Runs `fn` at every fold, once the side has changed and before the places it ends in are read. */
export function onFold(fn: () => void) {
  hooks.push(fn);
}

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { l: r.left, t: r.top, r: r.right, b: r.bottom };
};
const shownOf = (el: Element) => Number(getComputedStyle(el).opacity);
const seen = (els: readonly HTMLElement[]) =>
  new Map(els.filter(el => el.checkVisibility()).map(el => [el, { box: boxOf(el), shown: shownOf(el) }]));

// a surface's glass is drawn by its ::after, which is all that grows, so that is where the surface is
function surfaceOf(el: HTMLElement): Panel {
  const at = boxOf(el),
    layer = getComputedStyle(el, '::after'),
    px = (v: string) => Number.parseFloat(v) || 0;
  return {
    box: { l: at.l + px(layer.left), t: at.t + px(layer.top), r: at.r - px(layer.right), b: at.b - px(layer.bottom) },
    radius: layer.borderTopLeftRadius,
  };
}

// one outline round every widget, no taller than the column, which scrolls
function outlineOf(column: HTMLElement, widgets: Look['widgets']): Panel | null {
  const [first] = widgets.keys();
  if (!first) return null;
  const boxes = [...widgets.values()].map(w => w.box),
    room = boxOf(column);
  return {
    box: {
      l: Math.min(...boxes.map(b => b.l)),
      t: Math.max(room.t, Math.min(...boxes.map(b => b.t))),
      r: Math.max(...boxes.map(b => b.r)),
      b: Math.min(room.b, Math.max(...boxes.map(b => b.b))),
    },
    radius: getComputedStyle(first).borderTopLeftRadius,
  };
}

function look(side: FoldSide): Look {
  const column = $(COLUMN[side]),
    rail = $(RAIL[side]),
    widgets = seen(htmlIn(column, ':scope > :is(.box, .tray):not(.rail-pop)')),
    railShows = rail.checkVisibility(),
    right = side === 'r',
    top = document.querySelector('.top');
  return {
    panel: railShows ? surfaceOf(rail) : outlineOf(column, widgets),
    widgets,
    buttons: seen(railShows ? htmlIn(rail, ':scope > *') : []),
    toolbar: right ? surfaceOf($('tools')) : null,
    tools: seen(right ? htmlIn($('tools'), ':scope > button') : []),
    title: !right && top ? boxOf(top) : null,
  };
}

const setPx = (el: HTMLElement, name: string, v: number) => el.style.setProperty(name, `${v}px`);

function clear(els: Iterable<HTMLElement>) {
  for (const el of els) {
    el.classList.remove(...CLASSES);
    el.inert = false;
    for (const name of [...el.style]) if (name.startsWith('--fold-')) el.style.removeProperty(name);
  }
}

function endFold(side: FoldSide) {
  const els = running[side];
  running[side] = null;
  if (els) clear(els);
}

const bars = () => [$('selbar'), $('modeCard')];
const setBars = (on: boolean) => {
  for (const bar of bars()) bar.classList.toggle('fold-glide', on);
};

/** Takes one element out of the fold it is in, for a widget that is opened from its rail while it still fades out. */
export function leaveFold(el: HTMLElement) {
  for (const els of [running.l, running.r]) if (els?.delete(el)) clear([el]);
}

/** Puts both sides where they end at once. */
export function endFolds() {
  if (!running.l && !running.r) return;
  endFold('l');
  endFold('r');
  setBars(false);
}

const foldsOn = (els: ReadonlySet<Element>) =>
  document
    .getAnimations()
    .filter(
      a =>
        a instanceof CSSAnimation &&
        a.animationName.startsWith('fold-') &&
        a.effect instanceof KeyframeEffect &&
        !!a.effect.target &&
        els.has(a.effect.target),
    );
// a cancelled animation rejects, and is over too
const over = (as: readonly Animation[]) => Promise.allSettled(as.map(a => a.finished));

async function clearWhenOver(side: FoldSide, els: Set<HTMLElement>) {
  await over(foldsOn(els));
  if (running[side] !== els) return;
  endFold(side);
  // the bars set off a frame after the side, when the frame loop has placed them
  await over(bars().flatMap(b => b.getAnimations()));
  if (!running.l && !running.r) setBars(false);
}

// the surface's layers go from one outline to another, each side said as how far in from the element's own box it is
function growPanel(el: HTMLElement, host: Box, from: Panel, to: Panel) {
  el.classList.add('fold-panel');
  setPx(el, '--fold-l0', from.box.l - host.l);
  setPx(el, '--fold-l1', to.box.l - host.l);
  setPx(el, '--fold-r0', host.r - from.box.r);
  setPx(el, '--fold-r1', host.r - to.box.r);
  setPx(el, '--fold-t0', from.box.t - host.t);
  setPx(el, '--fold-t1', to.box.t - host.t);
  setPx(el, '--fold-b0', host.b - from.box.b);
  setPx(el, '--fold-b1', host.b - to.box.b);
  el.style.setProperty('--fold-c0', from.radius);
  el.style.setProperty('--fold-c1', to.radius);
  const wide = Math.max(Math.abs(from.box.l - to.box.l), Math.abs(from.box.r - to.box.r));
  el.style.setProperty('--fold-ease', springFor(wide));
}

// draws an element that the change has hidden where it was
function keep(el: HTMLElement, { l, t, r, b }: Box) {
  el.classList.add('fold-keep');
  el.inert = true;
  setPx(el, '--fold-x', l);
  setPx(el, '--fold-y', t);
  setPx(el, '--fold-w', r - l);
  setPx(el, '--fold-h', b - t);
}

function fade(el: HTMLElement, way: 'in' | 'out', from: number) {
  el.classList.add(`fold-${way}`);
  el.style.setProperty('--fold-o', String(from));
  // one that a second press turned round goes on from where it is, with no pause first
  if (way === 'in' && from > 0) el.style.setProperty('--fold-pause', '0s');
}

// a widget's words are cut at the panel's moving edge, as a piece of the panel would be
function clip(el: HTMLElement, box: Box, from: Box, to: Box, way: 'in' | 'out', ease: string) {
  el.classList.add(way === 'in' ? 'fold-clip-in' : 'fold-clip');
  const cut = (p: Box) => `inset(${p.t - box.t}px ${box.r - p.r}px ${box.b - p.b}px ${p.l - box.l}px)`;
  el.style.setProperty('--fold-clip0', cut(from));
  el.style.setProperty('--fold-clip1', cut(to));
  el.style.setProperty('--fold-ease', ease);
}

function glide(el: HTMLElement, from: Box, to: Box) {
  const x = from.l - to.l,
    y = from.t - to.t;
  if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) return;
  el.classList.add('fold-move');
  setPx(el, '--fold-x', x);
  setPx(el, '--fold-y', y);
  el.style.setProperty('--fold-ease', springFor(Math.hypot(x, y)));
}

function moveTools(from: Look, to: Look, mark: (el: HTMLElement) => HTMLElement) {
  const more = $('tbMore'),
    // tools go into ··· where it ends, and come out of it where it was
    into = to.tools.get(more)?.box,
    outOf = from.tools.get(more)?.box,
    corner = { l: more.offsetLeft, t: more.offsetTop };
  for (const [el, end] of to.tools) {
    const was = from.tools.get(el);
    if (el === more && !was && from.toolbar && to.toolbar) {
      // ··· is new, so it comes in with the panel's bottom edge, which it sits on
      const dy = from.toolbar.box.b - to.toolbar.box.b;
      glide(mark(el), { ...end.box, t: end.box.t + dy }, end.box);
      el.style.setProperty('--fold-ease', 'var(--seg-ease-size)');
      fade(el, 'in', 0);
      continue;
    }
    const start = was?.box ?? outOf;
    if (start) glide(mark(el), start, end.box);
    if (!was || was.shown < 1) fade(mark(el), 'in', was?.shown ?? 0);
  }
  if (!into) return;
  for (const [el, was] of from.tools) {
    if (to.tools.has(el)) continue;
    glide(mark(el), was.box, into);
    el.classList.add('fold-tuck');
    el.inert = true;
    setPx(el, '--fold-l', corner.l);
    setPx(el, '--fold-t', corner.t);
    el.style.setProperty('--fold-o', String(was.shown));
  }
}

// a side that nobody sees, and a phone, which has no rails
const unseen = () => document.body.matches('.phone, .clean') || stage.matches('.at-home, .doc-open') || motionOff();

/** Changes a side with `swap` and moves it there, setting off `wait` ms late. */
export function foldSide(side: FoldSide, swap: () => void, wait: number) {
  if (unseen()) {
    endFold(side);
    swap();
    for (const fn of hooks) fn();
    if (!running.l && !running.r) setBars(false);
    return;
  }
  const from = look(side),
    rail = $(RAIL[side]),
    railBox = boxOf(rail);
  endFold(side);
  swap();
  for (const fn of hooks) fn();
  const to = look(side),
    els = new Set<HTMLElement>(),
    mark = (el: HTMLElement) => {
      els.add(el);
      if (wait) el.style.setProperty('--fold-wait', `${wait}ms`);
      return el;
    };
  running[side] = els;

  if (from.panel && to.panel) {
    const folding = rail.checkVisibility(),
      way = folding ? 'out' : 'in',
      wide = Math.max(Math.abs(from.panel.box.l - to.panel.box.l), Math.abs(from.panel.box.r - to.panel.box.r)),
      ease = folding ? springFor(wide) : 'var(--seg-ease-size)',
      widgets = folding ? from.widgets : to.widgets,
      buttons = folding ? to.buttons : from.buttons;
    if (!folding) keep(mark(rail), railBox);
    growPanel(mark(rail), folding ? boxOf(rail) : railBox, from.panel, to.panel);
    for (const [el, { box }] of widgets) {
      mark(el);
      if (folding) keep(el, box);
      clip(el, box, from.panel.box, to.panel.box, way, ease);
      fade(el, way, from.widgets.get(el)?.shown ?? 0);
    }
    for (const [el] of buttons) fade(mark(el), folding ? 'in' : 'out', from.buttons.get(el)?.shown ?? 0);
  }
  if (from.toolbar && to.toolbar) {
    growPanel(mark($('tools')), boxOf($('tools')), from.toolbar, to.toolbar);
    moveTools(from, to, mark);
  }
  const top = document.querySelector('.top');
  if (from.title && to.title && top instanceof HTMLElement) glide(mark(top), from.title, to.title);
  setBars(true);
  void clearWhenOver(side, els);
}

import { TILTS } from '../canvas/render.ts';
import { COLOR_NAMES, COLORS } from '../core/base.ts';
import { remember } from '../core/history.ts';
import { session } from '../core/state.ts';
import { removeSelected } from '../myra/helpers.ts';
import { prototypeThis, readsAsProcess } from '../repo/start.ts';
import { allStrokes, makeSection, nameSketch, renameSection } from '../wireframe/sections.ts';
import { groupSel } from '../wireframe/stack.ts';
import { openTiltPop, removeSection } from '../wireframe/tilt.ts';
import { btn, G, moreHtml, redraw, SEP } from './barKit.ts';
import { colorDot, colorPop } from './colours.ts';
import type { SelBarContext } from './context.ts';
import { cards, group, many, onBar, one, only } from './group.ts';

// Reset lives in the tilt box
export const tilt = group({
  on: ctx => {
    const c = one(ctx);
    return c && TILTS(c) ? c : null;
  },
  html: one => {
    const seen = one.type === 'stamp' && !one.tilted ? 0 : Math.round(one.r || 0),
      off = one.locked ? ' disabled' : '',
      icon = Icon('refresh');
    return G(
      3,
      `${SEP}<button class="sb-tilt" data-sb="tiltpop" data-tip="Tilt" aria-label="Tilt"${off}>${icon}<span class="sb-deg">${seen}°</span></button>`,
    );
  },
  init: () =>
    onBar('sb', (a, [one], b) => {
      if (a === 'tiltpop') openTiltPop(one, b);
    }),
});

const strokes = (ctx: SelBarContext) => {
  const cs = cards(ctx);
  return cs && allStrokes(cs) ? cs : null;
};

// this and Prototype this tuck into ··· before the text controls do. Pen strokes get Name sketch in its place
export const newSection = group({
  on: ctx => (strokes(ctx) ? null : many(ctx)),
  html: () =>
    G(
      9,
      `${SEP}<button class="sb-txt sb-glass" data-sb="section" data-tip="Create section · ⌥⌘G">Create section</button>`,
    ),
  init: () =>
    onBar('sb', (a, cs) => {
      if (a === 'section') makeSection(cs);
    }),
});

export const newSketch = group({
  on: strokes,
  html: () =>
    G(
      9,
      `${SEP}<button class="sb-txt sb-glass" data-sb="sketch" data-tip="Name these strokes as one sketch">Name sketch</button>`,
    ),
  init: () =>
    onBar('sb', (a, cs) => {
      if (a === 'sketch') nameSketch(cs);
    }),
});

const SCREENS_TITLE = 'Make a clickable prototype from these screens';
const PROCESS_TITLE = 'Make a prototype of this process, to walk through case by case';

// screens, or notes (and the sections holding them) joined by wires that read as a process
export const prototype = group({
  on: ctx => {
    const cs = cards(ctx);
    if (!cs || session.board.kind === 'prototype') return null;
    if (cs.some(c => c.type === 'screen')) return { title: SCREENS_TITLE };
    return cs.some(c => c.type === 'note' || c.type === 'section') && readsAsProcess(cs)
      ? { title: PROCESS_TITLE }
      : null;
  },
  html: ({ title }) =>
    G(9, `${SEP}<button class="sb-txt sb-glass" data-sb="prototype" data-tip="${title}">Prototype this</button>`),
  init: () =>
    onBar('sb', (a, cs) => {
      if (a === 'prototype') prototypeThis(cs);
    }),
});

// A section's colour comes first on its bar, ahead of its label and its words, as it is what most changes how one looks
export const sectionColour = group({
  on: ctx => only(ctx, 'section'),
  html: one => {
    const dots = COLOR_NAMES.map(n => colorDot('sc', n, COLORS[n] ?? '', (one.color || 'white') === n)).join('');
    return G(2, colorPop(COLORS[one.color ?? ''] || '#fff', dots) + SEP);
  },
  init: () =>
    onBar('sc', (sc, [one]) => {
      if (one.type !== 'section') return;
      remember();
      one.color = sc;
      redraw([one]);
    }),
});

export const section = group({
  on: ctx => only(ctx, 'section'),
  html: () =>
    `<button class="sb-txt" data-sb="rensection" data-tip="Rename">Rename</button>` +
    `<button class="sb-txt" data-sb="unsection" data-tip="Remove section">Remove section</button>`,
  init: () =>
    onBar('sb', (a, cs) => {
      const [one] = cs;
      if (a === 'unsection') removeSection(cs.filter(c => c.type === 'section'));
      if (a === 'rensection') renameSection(one);
    }),
});

export const grouping = group({
  on: many,
  html: cs => {
    const grouped = cs.every(c => c.group && c.group === cs[0].group),
      act = grouped ? 'ungroup' : 'group',
      tip = grouped ? 'Ungroup · ⇧⌘G' : 'Group · ⌘G',
      label = grouped ? 'Ungroup' : 'Group';
    return G(8, `${SEP}<button class="sb-txt" data-sb="${act}" data-tip="${tip}">${label}</button>`);
  },
  init: () =>
    onBar('sb', a => {
      if (a !== 'group' && a !== 'ungroup') return;
      remember();
      groupSel(a === 'group');
    }),
});

export const moreAndDelete = group({
  on: cards,
  html: () => moreHtml() + SEP + btn('del', 'del', 'Delete'),
  init: () =>
    onBar('sb', a => {
      if (a === 'del') removeSelected();
    }),
});

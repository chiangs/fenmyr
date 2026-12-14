import { sizeOf } from '../../shared/cardTypes.ts';
import type { Card } from '../../shared/model.ts';
import type { Proto } from '../../shared/repos.ts';
import { type Bounds, MIN_ZOOM } from '../canvas/handles.ts';
import { applyView } from '../canvas/view.ts';
import { clamp } from '../core/base.ts';
import { $, stage } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { session } from '../core/state.ts';
import { card } from '../model/boards.ts';
import { fitPanel } from '../ui/toolbarConfig.ts';
import { crowdedOut, foldColumn } from './layout.ts';
import { PROCESS_EXAMPLE, type WelcomeNote, welcomeFor } from './welcomeWords.ts';

// A new prototype board's first cards: Myra's notes on how to start, for screens or for a process (welcomeWords.ts), and
// her, bouncing on the first one. Ordinary cards, so people move, edit or delete them like any other.
// one column, since a prototype board's canvas column is narrow; each note's height fits its words at its kind's width
const W = 400,
  // a process board's column is wider: its notes say more, and a taller column would fall below READABLE in a 1440 x 900 window
  PROCESS_W = 450,
  GAP = 40,
  // where the notes' column starts on the board
  LEFT = 300,
  // Myra stands above the first note
  STAMP_TOP = -62,
  // clear of the widgets, the board's edges and the cards' tilt
  MARGIN = 24,
  // below this a note's words are too small to read
  READABLE = 0.45;

const columnW = (kind?: Proto['kind']) => (kind === 'process' ? PROCESS_W : W);

const topOf = (notes: readonly WelcomeNote[], i: number) => notes.slice(0, i).reduce((y, n) => y + n.h + GAP, 0);

// The prototype's own rules and design, as two doc cards, one under the other, with nothing in them yet or, for a process,
// the headings it starts from. They start below the welcome notes, and the offer to add them to a board made before they
// existed puts them wherever there is room.
const DOC_H = sizeOf('doc')[1];
// body: what the card starts with, when it starts with anything
export const designCard = (x: number, y: number, body = '', w = W) =>
  card('doc', {
    x,
    y,
    w,
    r: 0.5,
    title: 'This prototype’s design',
    role: 'design',
    ...(body ? { body } : {}),
  });
export const guideCards = (x: number, y: number, kind?: Proto['kind'], w = W): Card[] => {
  const { rules, design } = welcomeFor(kind);
  return [
    card('doc', {
      x,
      y,
      w,
      r: -0.5,
      title: 'This prototype’s rules',
      role: 'rules',
      ...(rules ? { body: rules } : {}),
    }),
    designCard(x, y + DOC_H + GAP, design, w),
  ];
};

// The example step of a new process board stands right of the note on what to put on the board, level with its top, at the
// column's gap from it
const EXAMPLE_NOTE = 1;
const EXAMPLE_X = LEFT + PROCESS_W + GAP;
const exampleY = (notes: readonly WelcomeNote[]) => topOf(notes, EXAMPLE_NOTE);
// a process board's notes are too tall for its rules and design cards to stand under them and still fit a 1440 x 900 window
// at a zoom that can be read, so they stand under its example step, as wide as it is
const belowExample = (notes: readonly WelcomeNote[]) => [EXAMPLE_X, exampleY(notes) + PROCESS_EXAMPLE.h + GAP] as const;
const exampleCard = (notes: readonly WelcomeNote[]) =>
  card('note', {
    x: EXAMPLE_X,
    y: exampleY(notes),
    w: PROCESS_EXAMPLE.w,
    h: PROCESS_EXAMPLE.h,
    r: PROCESS_EXAMPLE.r,
    label: PROCESS_EXAMPLE.label,
    title: PROCESS_EXAMPLE.title,
    body: PROCESS_EXAMPLE.body,
    tags: [...PROCESS_EXAMPLE.tags],
  });

export function prototypeWelcome(kind?: Proto['kind']): Card[] {
  const { notes } = welcomeFor(kind),
    w = columnW(kind);
  return [
    ...notes.map(({ title, text, h, color, r, label, tags }, i) =>
      card('note', {
        x: LEFT,
        y: topOf(notes, i),
        w,
        h,
        r,
        title,
        body: text,
        color,
        tags: [...tags],
        ...(label ? { label } : {}),
      }),
    ),
    ...(kind === 'process' ? [exampleCard(notes)] : []),
    card('stamp', {
      x: LEFT - 34,
      y: STAMP_TOP,
      w: 56,
      h: 56,
      src: 'stamps/myra-bounce.gif',
      r: -4,
    }),
    ...(kind === 'process'
      ? guideCards(...belowExample(notes), kind, PROCESS_EXAMPLE.w)
      : guideCards(LEFT, topOf(notes, notes.length), kind)),
  ];
}

// cards brought to a new prototype, moved as one beside Myra's notes, and on a process board clear of its example step too
export function besideWelcome(cards: Card[], kind?: Proto['kind']) {
  if (!cards.length) return [];
  const clear = kind === 'process' ? PROCESS_EXAMPLE.w + GAP : 0,
    dx = LEFT + columnW(kind) + GAP * 2 + clear - Math.min(...cards.map(c => c.x)),
    dy = -Math.min(...cards.map(c => c.y));
  return cards.map(c => ({ ...c, x: c.x + dx, y: c.y + dy }));
}

// A new prototype opens with every card in view: the zoom and place that fit them all, brought ones included, into the
// part of the board column the panels over it leave free, with a margin all round. When that zoom is too small to read,
// the code column folds first to give the board its room: a new prototype has no code to show yet.
export function showWelcome(cards: readonly Bounds[]) {
  let at = fitted(cards);
  if (at.z < READABLE && !crowdedOut('code')) {
    foldColumn('code');
    fitPanel();
    at = fitted(cards);
  }
  session.view = at;
  applyView();
  save();
}

type Rect = { l: number; t: number; r: number; b: number };

// The rooms left on the board once each panel over it is taken out: a panel in the way splits a room into what's left
// of it, right of it, above it and below it.
function rooms(room: Rect, panels: readonly Rect[]): Rect[] {
  const [p, ...rest] = panels;
  if (!p) return [room];
  if (p.r <= room.l || p.l >= room.r || p.b <= room.t || p.t >= room.b) return rooms(room, rest);
  return [
    { ...room, r: Math.min(room.r, p.l - MARGIN) },
    { ...room, l: Math.max(room.l, p.r + MARGIN) },
    { ...room, b: Math.min(room.b, p.t - MARGIN) },
    { ...room, t: Math.max(room.t, p.b + MARGIN) },
  ]
    .filter(q => q.r > q.l && q.b > q.t)
    .flatMap(q => rooms(q, rest));
}

// the widgets, the tools, the mode card and the board's name, as they show over the board
const panels = (): Rect[] =>
  [$('side'), $('tools'), $('modeCard'), stage.querySelector('header.top')]
    .flatMap(el => (el?.checkVisibility() ? [el.getBoundingClientRect()] : []))
    .filter(r => r.width && r.height)
    .map(r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom }));

// the view that shows the cards largest in the room the panels leave, centred in it
function fitted(cards: readonly Bounds[]) {
  const s = stage.getBoundingClientRect(),
    x0 = Math.min(...cards.map(c => c.x)),
    y0 = Math.min(...cards.map(c => c.y)),
    w = Math.max(...cards.map(c => c.x + c.w)) - x0,
    h = Math.max(...cards.map(c => c.y + c.h)) - y0,
    zoomIn = (q: Rect) => clamp(Math.min((q.r - q.l) / w, (q.b - q.t) / h), MIN_ZOOM, 1),
    whole = { l: s.left + MARGIN, t: s.top + MARGIN, r: s.right - MARGIN, b: s.bottom - MARGIN },
    room = rooms(whole, panels()).reduce((a, q) => (zoomIn(q) > zoomIn(a) ? q : a)),
    z = zoomIn(room);
  return {
    x: room.l - s.left + Math.max(0, (room.r - room.l - w * z) / 2) - x0 * z,
    y: room.t - s.top + Math.max(0, (room.b - room.t - h * z) / 2) - y0 * z,
    z,
  };
}

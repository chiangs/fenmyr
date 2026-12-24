// What the demo's boards after Start here share, on top of tools/demo/lay.ts: a note as tall as its words, a stage that
// leaves room for its question at the top right, a collection laid out as the app lays one out, cards that wait in Unsorted,
// a Doc, a picture from web/demo/media/ and pen strokes. Each board module still returns one board and nothing else.
import { IGNORE_TAG } from '../../../src/shared/ignoreTag.ts';
import type { Card, CardOf, InkPoint } from '../../../src/shared/model.ts';
import { GLASS_PAD } from '../../../src/web/wireframe/sectionPad.ts';
import { type Lay, question, sectionAround, tryIt } from '../lay.ts';

// a note's words as the page draws them (web/style.css): 15 px on 1.45, a bold title on 1.3 with 6 px under it, 16 px
// above and below and 18 px at the sides, and a tag's chip under them. The width of a letter is a little over the average
// of the app's font, so a guess errs tall.
const LINE = 21.75,
  TITLE_LINE = 19.5,
  LETTER = 7.3,
  PAD = 32,
  SIDES = 36,
  CHIPS = 30,
  SLACK = 6;
const linesOf = (text: string, w: number) => {
  const across = Math.max(8, Math.floor((w - SIDES) / LETTER));
  return text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / across)), 0);
};

/** How tall a note of this width must be to show its title, body and tags whole. */
export function noteH(w: number, body = '', title = '', tagged = false) {
  const head = title ? linesOf(title, w) * TITLE_LINE + 6 : 0;
  return Math.ceil(PAD + head + (body ? linesOf(body, w) * LINE : 0) + (tagged ? CHIPS : 0) + SLACK);
}

type NoteAt = Partial<CardOf<'note'>> & { body?: string };

/** A note as tall as its words, unless it is given a height. */
export function note(l: Lay, at: NoteAt): CardOf<'note'> {
  const w = at.w ?? 220,
    made = l.card('note', {
      w,
      h: at.h ?? noteH(w, at.body, at.title, !!at.tags?.length),
      ...at,
    });
  if (made.type !== 'note') throw new Error('a note came out as something else');
  return made;
}

/** A note that explains rather than briefs: white unless said, tagged #ignore, so no build takes it. */
export const aside = (l: Lay, body: string, at: NoteAt = {}) =>
  note(l, { body, color: 'white', tags: [IGNORE_TAG], ...at });

// the question note's width, which lay.ts keeps the same everywhere, and the room left between it and the example
const QUESTION_W = 260,
  BESIDE = 32;

/** A stage of a board: a section named `name` round `cards`, as wide again as the question note at its top right, with the
 *  question in it and a Try it under the cards when there is something to do. Returns the section. */
export function stage(l: Lay, name: string, cards: Card[], ask: string, tryText?: string): Card {
  const section = sectionAround(l, name, cards);
  section.w += QUESTION_W + BESIDE;
  question(l, section, ask);
  if (tryText) {
    // the Try it note is one size in lay.ts; a longer one grows, and its section with it
    const tip = tryIt(l, section, tryText);
    if (tip.type === 'note') tip.h = Math.max(tip.h, noteH(tip.w, tryText, tip.title, true));
    section.h = Math.max(section.h, tip.y + tip.h + PADS.side - section.y);
  }
  return section;
}

// a collection as src/web/cards/collection.ts lays it out: columns 260 wide with 12 between, 14 round them, a 52 px head
// and 44 more for a kanban's column names, so the file holds the sizes the page gives it
const CW = 260,
  CGAP = 12,
  CPAD = 14,
  CHEAD = 52,
  KHEAD = 44;

type CollectionAt = Partial<CardOf<'collection'>> & { x: number; y: number; name: string };

/** A collection holding `kids`, laid out in its columns as the page does, each kid in the column `colOf` gives, else the
 *  first. Each kid is as tall as its words. Make the kids first, so they stack in front of it, as the page draws them. */
export function collection(l: Lay, at: CollectionAt, kids: Card[]): CardOf<'collection'> {
  const cols = at.cols ?? 1,
    colOf = at.colOf ?? Object.fromEntries(kids.map(k => [k.id, 0])),
    top = CHEAD + (at.kanban ? KHEAD : 0),
    colH: number[] = Array(cols).fill(0);
  for (const k of kids) {
    const col = colOf[k.id] ?? 0;
    k.w = CW;
    if (k.type === 'note') k.h = noteH(CW, k.body, k.title, !!k.tags?.length);
    Object.assign(k, { x: at.x + CPAD + col * (CW + CGAP), y: at.y + top + CPAD + (colH[col] ?? 0), r: 0 });
    colH[col] = (colH[col] ?? 0) + k.h + CGAP;
  }
  const made = l.card('collection', {
    r: 0,
    cols,
    ...at,
    kids: kids.map(k => k.id),
    ...(cols > 1 ? { colOf } : {}),
    w: cols * CW + (cols - 1) * CGAP + CPAD * 2,
    h: top + CPAD * 2 + Math.max(at.kanban ? 240 : 90, Math.max(...colH) - CGAP),
  });
  if (made.type !== 'collection') throw new Error('a collection came out as something else');
  // behind its kids, as a section is
  l.cards.splice(l.cards.indexOf(made), 1);
  l.cards.splice(Math.min(...kids.map(k => l.cards.indexOf(k))), 0, made);
  return made;
}

/** Notes that wait in Unsorted, which the maker made among the board's cards: they are taken off it and returned. */
export function unsorted(l: Lay, bodies: string[]): Card[] {
  return bodies.map(body => {
    const made = l.card('note', { body, color: 'white' });
    l.cards.splice(l.cards.indexOf(made), 1);
    return made;
  });
}

/** A Doc: a title on the board and words in Markdown that open in the viewer. One that explains is tagged #ignore. */
export const doc = (l: Lay, at: Partial<CardOf<'doc'>> & { title: string; body: string }) =>
  l.card('doc', { w: 300, ...at });

/** A picture drawn into web/demo/media/ by `node tools/demo-project.ts art`, at the size given. */
export const picture = (l: Lay, name: string, at: Partial<CardOf<'image'>>) =>
  l.card('image', { src: `fenmyrmedia://media/${name}.webp`, ...at });

// a pen stroke's time between points, as a steady hand draws
const TICK = 16;

/** A pen stroke through `pts`, given on the board, as a drawing card of the pen's size `size` in the app's own ink. */
export function stroke(l: Lay, pts: [number, number][], size = 5): Card {
  const pad = size + 4,
    xs = pts.map(p => p[0]),
    ys = pts.map(p => p[1]),
    x0 = Math.min(...xs) - pad,
    y0 = Math.min(...ys) - pad,
    w = Math.max(...xs) - x0 + pad,
    h = Math.max(...ys) - y0 + pad,
    ink: InkPoint[] = pts.map(([x, y], i) => [+(x - x0).toFixed(1), +(y - y0).toFixed(1), i * TICK]);
  return l.card('drawing', { x: x0, y: y0, w, h, ow: w, oh: h, r: 0, pts: ink, pen: 'pen', size, ink: 'ink' });
}

/** A box's outline as one closed stroke, a little wobbly at the corners as a hand draws it. */
export const boxStroke = (l: Lay, x: number, y: number, w: number, h: number, size = 5) =>
  stroke(
    l,
    [
      [x + 2, y],
      [x + w / 2, y + 1],
      [x + w, y + 2],
      [x + w - 1, y + h / 2],
      [x + w + 1, y + h],
      [x + w / 2, y + h - 1],
      [x, y + h + 1],
      [x + 1, y + h / 2],
      [x + 2, y + 3],
    ],
    size,
  );

/** A line of scribble standing for words, from `x` along `w` at `y`. */
export function scribble(l: Lay, x: number, y: number, w: number, size = 4) {
  const n = Math.max(3, Math.round(w / 14));
  return stroke(
    l,
    Array.from({ length: n }, (_, i): [number, number] => [x + (w * i) / (n - 1), y + (i % 2 ? -3 : 3)]),
    size,
  );
}

/** The card at `i` of a list the module made itself, so it is there. */
export function nth(cards: readonly Card[], i: number): Card {
  const c = cards.at(i);
  if (!c) throw new Error(`no card at ${i}`);
  return c;
}

/** The room a section's name takes above what it holds, for a module that places cards inside one by hand. */
export const PADS = GLASS_PAD;

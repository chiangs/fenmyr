// The parts of the demo's booking screens that the app's own pieces don't have, drawn from the same boxes, words, icons and
// picture placeholders (src/web/wireframe/pieceKit.ts) in the same greys: a date card with the next one peeking in, the dots
// that page through the dates, a count between two buttons, a well of fields, a card that carries the chosen date, plain
// lines of detail, small date cards in a row and a card for each way on. Each is drawn at the width screen() gives it,
// and none takes `rows`, which screen() reads as one piece for each row.
import {
  B,
  IC,
  numOf,
  type Opts,
  PH,
  type PieceItem,
  recs,
  str,
  strs,
  T,
} from '../../../src/web/wireframe/pieceKit.ts';

const LINE = '#e4e4e7',
  INK = '#27272a',
  SOFT = '#52525b';

const face = (x: number, y: number, w: number, h: number, radius = 22) =>
  B(x, y, w, h, { fill: '#ffffff', stroke: LINE, sw: 1, radius });

// a fact with the small dot before it that says what kind of fact it is
const fact = (x: number, y: number, w: number, text: string): PieceItem[] => [
  B(x, y + 5, 8, 8, { fill: '#a1a1aa', radius: 4 }),
  T(x + 16, y, w - 16, text, { size: 13, weight: 600, color: INK }),
];

const CARD_W = 250,
  CARD_H = 300;

/** One date as a card, its splash in the bottom left, with the edge of the next date's card at the right. */
function dateCard(W: number, o: Opts): PieceItem[] {
  const x = Math.round((W - CARD_W) / 2),
    inner = CARD_W - 40,
    facts = strs(o.facts, []);
  return [
    face(x, 0, CARD_W, CARD_H),
    T(x + 20, 20, inner, str(o.day).toUpperCase(), { size: 12, weight: 700, color: SOFT }),
    T(x + 20, 40, inner, str(o.date), { size: 32, weight: 800, color: INK }),
    T(x + 20, 84, inner, str(o.when), { size: 13, color: SOFT }),
    ...facts.flatMap((f, i) => fact(x + 20, 112 + i * 22, inner, f)),
    PH(x + 1, CARD_H - 111, 110, 110, 'Splash of the date’s colour', { radius: 20 }),
    T(x + CARD_W - 100, CARD_H - 52, 80, str(o.price), { size: 20, weight: 800, color: INK, align: 'right' }),
    T(x + CARD_W - 100, CARD_H - 26, 80, str(o.per, 'a walker'), { size: 12, color: SOFT, align: 'right' }),
    ...(o.next ? [face(x + CARD_W + 22, 0, W - x - CARD_W - 22 + 24, CARD_H)] : []),
  ];
}

/** The dots under the dates, the one in view drawn long. */
function pageDots(W: number, o: Opts): PieceItem[] {
  const n = numOf(o.count, 4),
    on = numOf(o.at, 1) - 1,
    widths = Array.from({ length: n }, (_, i) => (i === on ? 22 : 8)),
    total = widths.reduce((a, b) => a + b, 0) + (n - 1) * 10;
  let x = Math.round((W - total) / 2);
  return widths.map((w, i) => {
    const dot = B(x, 0, w, 8, { fill: i === on ? INK : '#d4d4d8', radius: 4 });
    x += w + 10;
    return dot;
  });
}

/** A number as large as a heading between a button to take one off and one to add one, with what it counts under it. */
function count(W: number, o: Opts): PieceItem[] {
  const button = (x: number, icon: string) => [face(x, 14, 44, 44, 14), IC(x + 10, 24, icon, 24, { color: INK })];
  return [
    ...button(0, 'minus'),
    T(60, 0, W - 120, str(o.value, '1'), { size: 48, weight: 800, color: INK, align: 'center' }),
    T(60, 60, W - 120, str(o.label), { size: 13, weight: 600, color: SOFT, align: 'center' }),
    ...button(W - 44, 'plus'),
  ];
}

/** Fields that belong together, in one well split by hairlines, each its label over what was typed. */
function fields(W: number, o: Opts): PieceItem[] {
  const rows = recs(o.fields, []),
    ROW = 60;
  return [
    B(0, 0, W, rows.length * ROW + 8, { fill: '#f4f4f5', radius: 22 }),
    ...rows.flatMap((r, i) => [
      T(18, 12 + i * ROW, W - 36, str(r.label).toUpperCase(), { size: 11, weight: 700, color: SOFT }),
      T(18, 30 + i * ROW, W - 36, str(r.text), { size: 15, color: INK }),
      ...(i < rows.length - 1 ? [B(18, (i + 1) * ROW + 3, W - 36, 1, { fill: '#d4d4d8' })] : []),
    ]),
  ];
}

/** The chosen date's card again, carrying what this screen is about: a line over a large figure or words, and a line under. */
function carried(W: number, o: Opts): PieceItem[] {
  const big = str(o.big),
    size = big.length > 8 ? 28 : 44,
    top = size > 30 ? 92 : 104,
    tag = str(o.tag);
  return [
    face(0, 0, W, 230, 24),
    T(20, 20, W - 40, str(o.over).toUpperCase(), { size: 12, weight: 700, color: SOFT }),
    T(20, 44, W - 150, big, { size, weight: 800, color: INK }),
    T(20, top + (size > 30 ? 0 : 20), W - 150, str(o.under), { size: 13, color: SOFT }),
    ...(tag
      ? [
          B(20, 176, 76, 26, { radius: 9 }),
          T(20, 182, 76, tag.toUpperCase(), { size: 11, weight: 800, align: 'center' }),
        ]
      : []),
    PH(W - 121, 119, 120, 110, 'Splash of the date’s colour', { radius: 22 }),
  ];
}

/** Lines of detail with an icon before each, and no box round them. */
function details(W: number, o: Opts): PieceItem[] {
  return recs(o.lines, []).flatMap((r, i) => [
    IC(0, i * 56 + 2, str(r.icon, 'info'), 22, { color: INK }),
    T(36, i * 56, W - 36, str(r.title), { size: 15, weight: 700, color: INK }),
    T(36, i * 56 + 21, W - 36, str(r.sub), { size: 13, color: SOFT }),
  ]);
}

/** Small date cards side by side, each a date and how many places it has left. */
function miniDates(W: number, o: Opts): PieceItem[] {
  const dates = recs(o.dates, []),
    gap = 12,
    w = Math.floor((W - gap * (dates.length - 1)) / Math.max(1, dates.length));
  return dates.flatMap((d, i) => {
    const x = i * (w + gap);
    return [
      face(x, 0, w, 160, 18),
      T(x + 12, 14, w - 24, str(d.day).toUpperCase(), { size: 10, weight: 700, color: SOFT }),
      T(x + 12, 30, w - 24, str(d.date), { size: 18, weight: 800, color: INK }),
      ...fact(x + 12, 60, w - 24, str(d.left)),
      PH(x + 1, 160 - 71, 70, 70, 'Splash', { radius: 16 }),
    ];
  });
}

/** A way on as a card: what it is, its date, and its price, with a splash at the right. */
function wayOn(W: number, o: Opts): PieceItem[] {
  return [
    face(0, 0, W, 140, 24),
    T(20, 18, W - 150, str(o.title), { size: 17, weight: 800, color: INK }),
    T(20, 42, W - 150, str(o.sub), { size: 13, color: SOFT }),
    T(20, 96, 120, str(o.price), { size: 22, weight: 800, color: INK }),
    PH(W - 111, 29, 110, 110, 'Splash of the date’s colour', { radius: 22 }),
  ];
}

/** The parts by the names the board's screens use for them. */
export const PARTS: Record<string, (W: number, o: Opts) => PieceItem[]> = {
  'Date card': dateCard,
  'Page dots': pageDots,
  Count: count,
  Fields: fields,
  'Date card again': carried,
  Details: details,
  'Small dates': miniDates,
  'Way on': wayOn,
};

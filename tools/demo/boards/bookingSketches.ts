// The Booking screen's sketches, drawn from strokes: the cards sketch of Pick a date with three named parts, the calendar
// sketch beside it as the alternative, and a rough one that is named nothing. Every stroke has an id of its own, which the
// board's file keeps, so tests/demoWords.ts can say which stroke belongs to which part.
import type { Card } from '../../../src/shared/model.ts';
import { type Lay, sectionAround } from '../lay.ts';
import { boxStroke, PADS, scribble, stroke } from './kit.ts';

// a sketch: a dashed outline named for what it is, round its strokes
const sketch = (l: Lay, name: string, strokes: Card[], pad = 20) => {
  const s = sectionAround(l, name, strokes, pad);
  if (s.type === 'section') s.look = 'sketch';
  return s;
};

// a stroke given an id of its own, which the file keeps, so a test can say which stroke belongs to which part of a sketch
const named = (card: Card, id: string): Card => Object.assign(card, { id });

// a phone's outline as its four edges, since a stroke belongs to the smallest section round its middle, and the middle
// of an outline in one stroke is in the middle of the parts drawn inside it
function phoneOutline(l: Lay, id: string, x: number, y: number, w: number, h: number) {
  const edge = (side: string, pts: [number, number][]) => named(stroke(l, pts, 5), `${id}-${side}`);
  return [
    edge('top', [
      [x + 2, y],
      [x + w / 2, y + 1],
      [x + w, y + 2],
    ]),
    edge('right', [
      [x + w, y + 2],
      [x + w - 1, y + h / 2],
      [x + w + 1, y + h],
    ]),
    edge('bottom', [
      [x + w + 1, y + h],
      [x + w / 2, y + h - 1],
      [x, y + h + 1],
    ]),
    edge('left', [
      [x, y + h + 1],
      [x + 1, y + h / 2],
      [x + 2, y],
    ]),
  ];
}

const PHONE_W = 240;
// the room between the phone's edge and the first part, and between one part's box and the next
const EDGE = 12,
  APART = 12;

// The cards sketch of Pick a date: a phone with three named parts, one under the other, and the button the phone's own.
// Each part is drawn from 0 and moved to just under the one before it, with the room for its name above, so no two parts'
// boxes meet and each holds only its strokes. The next date's card peeks in short of the phone's right edge, so the edge's
// middle stays outside the Date card part.
export function cardsSketch(l: Lay, x: number, y: number) {
  let next = y + EDGE;
  const parts: Card[] = [],
    strokes: Card[] = [];
  const part = (name: string, drawn: Card[]) => {
    const dy = next + PADS.top - Math.min(...drawn.map(c => c.y));
    for (const c of drawn) c.y += dy;
    const box = sketch(l, name, drawn, 12);
    next = box.y + box.h + APART;
    parts.push(box);
    strokes.push(...drawn);
  };
  part('Walk or Full day', [
    named(boxStroke(l, x + 40, 0, 76, 28, 4), 'cards-tab-1'),
    named(boxStroke(l, x + 124, 0, 76, 28, 4), 'cards-tab-2'),
  ]);
  part('Date card', [
    named(boxStroke(l, x + 36, 0, 150, 160, 4), 'cards-card'),
    named(scribble(l, x + 50, 20, 44), 'cards-day'),
    named(scribble(l, x + 50, 42, 96, 6), 'cards-date'),
    named(scribble(l, x + 50, 68, 60), 'cards-places'),
    named(
      stroke(
        l,
        [
          [x + 38, 110],
          [x + 60, 118],
          [x + 76, 140],
          [x + 88, 158],
        ],
        4,
      ),
      'cards-splash',
    ),
    named(scribble(l, x + 146, 140, 28), 'cards-price'),
    named(boxStroke(l, x + 198, 0, 16, 160, 4), 'cards-next'),
  ]);
  part(
    'Page dots',
    [0, 1, 2, 3].map(i => named(boxStroke(l, x + 96 + i * 14, 0, 6, 6, 3), `cards-dot-${i + 1}`)),
  );
  // the button's box begins where the next part would
  const button = named(boxStroke(l, x + 70, next + 8, 100, 26, 4), 'cards-button');
  const phone = phoneOutline(l, 'cards-phone', x, y, PHONE_W, button.y + button.h + EDGE - y);
  return sketch(l, 'Pick a date · cards', [...parts, ...strokes, button, ...phone], 28);
}

// the calendar sketch: a month of small boxes, which needs more taps and hides the spaces left and the price
export function calendarSketch(l: Lay, x: number, y: number) {
  const phone = phoneOutline(l, 'cal-phone', x, y, PHONE_W, 400);
  const lines = [
    ...[0, 1, 2, 3, 4, 5].map(i =>
      named(
        stroke(
          l,
          [
            [x + 20, y + 80 + i * 44],
            [x + 220, y + 81 + i * 44],
          ],
          4,
        ),
        `cal-row-${i + 1}`,
      ),
    ),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map(i =>
      named(
        stroke(
          l,
          [
            [x + 20 + i * 28.5, y + 80],
            [x + 21 + i * 28.5, y + 300],
          ],
          4,
        ),
        `cal-column-${i + 1}`,
      ),
    ),
  ];
  const head = named(scribble(l, x + 60, y + 40, 120), 'cal-head');
  return sketch(l, 'Pick a date · calendar', [...phone, head, ...lines], 28);
}

// what to bring, drawn roughly and named nothing: boots, a tub and a raincoat
export function roughSketch(l: Lay, x: number, y: number) {
  return [
    named(
      stroke(l, [
        [x, y],
        [x, y + 60],
        [x + 40, y + 62],
        [x + 42, y + 48],
        [x + 18, y + 40],
        [x + 18, y],
      ]),
      'rough-boots',
    ),
    named(
      stroke(l, [
        [x + 70, y + 20],
        [x + 78, y + 62],
        [x + 122, y + 62],
        [x + 130, y + 20],
        [x + 70, y + 20],
      ]),
      'rough-tub',
    ),
    named(
      stroke(l, [
        [x + 170, y],
        [x + 156, y + 62],
        [x + 214, y + 62],
        [x + 200, y],
        [x + 185, y + 10],
        [x + 170, y],
      ]),
      'rough-raincoat',
    ),
  ];
}

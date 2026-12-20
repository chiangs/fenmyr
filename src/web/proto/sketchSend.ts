import type { Card, CardOf } from '../../shared/model.ts';
import { type Sketch, sketchesOf, wholeSketch } from '../../shared/sketches.ts';

// What a build is sent of the board's cards. Pen strokes are drawings, and sent one by one they would take a picture and
// an entry each, so a sketch goes whole at the place its first stroke ranks, as one picture and one entry.
//
// A section or screen that is sent and holds a sketch is that sketch's one entry, as `sketched`: the sketch has the
// container's id, so a second entry would give the builder and Myra two things by one id. A screen's own picture shows
// its strokes, and they are drawn on their own only when the screen is out of view; a section's picture is its strokes.
//
// `strokes` are the ones drawn in the container itself, and `seen` are the ones its picture draws: those and the strokes
// of every part under it, so a layout is seen whole. A part has its own picture too, with the parts under it.
export type SketchItem = {
  type: 'sketch';
  sketch: Sketch;
  strokes: CardOf<'drawing'>[];
  seen: CardOf<'drawing'>[];
  name: string;
};
type Sketched = {
  type: 'sketched';
  container: CardOf<'screen'> | CardOf<'section'>;
  strokes: CardOf<'drawing'>[];
  seen: CardOf<'drawing'>[];
};
export type SendItem = Card | SketchItem | Sketched;

/** The id the builder reads an item by. A sketch drawn in a section or on a screen has that container's id. */
export const idOf = (item: SendItem) =>
  item.type === 'sketch' ? item.sketch.id : item.type === 'sketched' ? item.container.id : item.id;

/** What a build sends for `ranked`, the cards it was asked about in the order to offer them, given every card on the
 *  `board`, which holds the strokes of a sketch whether or not they are among `ranked`. */
export function sendList(ranked: readonly Card[], board: readonly Card[]): SendItem[] {
  const byStroke = new Map<string, Sketch>(),
    held = new Map<string, Sketch>(),
    cards = new Map(board.map(c => [c.id, c]));
  for (const s of sketchesOf(board)) {
    for (const id of s.strokes) byStroke.set(id, s);
    if (s.in) held.set(s.in.id, s);
  }
  const strokesOf = (s: Sketch) =>
      s.strokes.flatMap(id => {
        const c = cards.get(id);
        return c?.type === 'drawing' ? [c] : [];
      }),
    seenOf = (s: Sketch) => strokesOf(wholeSketch(s, board)),
    sentIds = new Set(ranked.map(c => c.id)),
    taken = new Set<Sketch>(),
    items: SendItem[] = [];
  for (const c of ranked) {
    if (c.type === 'screen' || c.type === 'section') {
      const on = held.get(c.id);
      items.push(on ? { type: 'sketched', container: c, strokes: strokesOf(on), seen: seenOf(on) } : c);
    } else if (c.type !== 'drawing') items.push(c);
    else {
      // a hidden stroke is in no sketch
      const sketch = byStroke.get(c.id);
      if (!sketch || taken.has(sketch)) continue;
      taken.add(sketch);
      if (sketch.in && sentIds.has(sketch.in.id)) continue;
      items.push({
        type: 'sketch',
        sketch,
        strokes: strokesOf(sketch),
        seen: seenOf(sketch),
        name: sketch.in?.name ?? '',
      });
    }
  }
  return items;
}

/** The sketches `items` hold: each sketch item, and the sketch of each sent section or screen that holds one. A sketch has
 *  the id of its container, which is the id an item carries. */
export function sketchesSent(items: readonly SendItem[], board: readonly Card[]): Sketch[] {
  const sent = new Set(items.map(idOf));
  return sketchesOf(board).filter(s => sent.has(s.id));
}

import type { Card, CardOf } from '../../shared/model.ts';
import { type Sketch, sketchesOf } from '../../shared/sketches.ts';

// What a build is sent of the board's cards. Pen strokes are drawings, and sent one by one they would take a picture and
// an entry each, so a sketch goes whole at the place its first stroke ranks, as one picture and one entry.
//
// A screen's own picture shows the strokes drawn on it, so those go no second time. The screen is sent as `sketched`
// instead, for its brief to count them, and for a build to draw them on their own when the screen is out of view and so
// has no picture to show them in.
export type SketchItem = { type: 'sketch'; sketch: Sketch; strokes: CardOf<'drawing'>[]; name: string };
type SketchedScreen = { type: 'sketched'; screen: CardOf<'screen'>; strokes: CardOf<'drawing'>[] };
export type SendItem = Card | SketchItem | SketchedScreen;

/** The id the builder reads an item by. A sketch drawn in a section or on a screen has that container's id. */
export const idOf = (item: SendItem) =>
  item.type === 'sketch' ? item.sketch.id : item.type === 'sketched' ? item.screen.id : item.id;

/** What a build sends for `ranked`, the cards it was asked about in the order to offer them, given every card on the
 *  `board`, which holds the strokes of a sketch whether or not they are among `ranked`. */
export function sendList(ranked: readonly Card[], board: readonly Card[]): SendItem[] {
  const byStroke = new Map<string, Sketch>(),
    onScreen = new Map<string, Sketch>(),
    cards = new Map(board.map(c => [c.id, c]));
  for (const s of sketchesOf(board)) {
    for (const id of s.strokes) byStroke.set(id, s);
    if (s.in?.kind === 'screen') onScreen.set(s.in.id, s);
  }
  const strokesOf = (s: Sketch) =>
      s.strokes.flatMap(id => {
        const c = cards.get(id);
        return c?.type === 'drawing' ? [c] : [];
      }),
    sentIds = new Set(ranked.map(c => c.id)),
    taken = new Set<Sketch>(),
    items: SendItem[] = [];
  for (const c of ranked) {
    if (c.type === 'screen') {
      const on = onScreen.get(c.id);
      items.push(on ? { type: 'sketched', screen: c, strokes: strokesOf(on) } : c);
    } else if (c.type !== 'drawing') items.push(c);
    else {
      // a hidden stroke is in no sketch
      const sketch = byStroke.get(c.id);
      if (!sketch || taken.has(sketch)) continue;
      taken.add(sketch);
      if (sketch.in?.kind === 'screen' && sentIds.has(sketch.in.id)) continue;
      items.push({ type: 'sketch', sketch, strokes: strokesOf(sketch), name: sketch.in?.name ?? '' });
    }
  }
  return items;
}

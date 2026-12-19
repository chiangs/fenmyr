// The wires among a chart's cards as the layout reads them (#464): how much room each needs for its words, which of its
// ends comes first, and what moving the cards does to the line the person drew.
import type { Edge } from '../../shared/chartLayout.ts';
import type { Wire } from '../../shared/model.ts';
import type { Chart } from '../../shared/myraReply.ts';
import { parentFirst } from '../../shared/wireKind.ts';
import { cleanLabel } from '../../shared/wireLabel.ts';
import { inBranchOrder } from '../../shared/wireOrder.ts';
import type { ChartRoom } from './chart.ts';

type Point = { x: number; y: number };

// The room the words on a wire need between its cards to show whole, from their width: the 8 px a wire's words keep each
// side (web/style.css) and some more for the line to show past them and the arrowhead. A wire's words are cut at the wire's
// length, or at its longest leg when it has square corners, and a flow's gap between columns would otherwise leave both too
// short. An angled wire's horizontal legs are shared by the bar's turn, so the longest is at least half the gap: twice the
// room, whatever the turn. A tree's gap is a level's height, and doubling it for one long label would open that level to
// twice what any wire may have, so a tree keeps to the most for its angled wires too.
const WORDS_PADDING = 16;
const WORDS_ENDS = 24;
// Past this, long words are cut with an ellipsis and shown whole on hover, as on any wire, rather than spreading the chart
const WORDS_MOST = 360;
const roomFor = (w: Wire, measure: ChartRoom['measure'], shape: Chart['shape']): { room?: number } => {
  const words = cleanLabel(w.label);
  if (!words) return {};
  const room = Math.min(Math.ceil(measure(words)) + WORDS_PADDING + WORDS_ENDS, WORDS_MOST) * (w.angled ? 2 : 1);
  return { room: shape === 'tree' ? Math.min(room, WORDS_MOST) : room };
};

// The wires among a chart's cards as the layout reads them: from the card that comes first or sits above. A tree reads a
// Hierarchy wire from its parent, as she does, and leaves a dashed wire out where its card has a solid one, since a dotted
// line to a manager deeper than the real one would otherwise make that the parent, though the room for its words is kept.
// A card whose only wire is dashed, a role not filled yet, still hangs from it. A card's branches keep the order they sit in.
export function edgesOf(
  wires: readonly Wire[],
  shape: Chart['shape'],
  room: ChartRoom,
  placeOf: (id: string) => Point | undefined,
): Edge[] {
  const listed = wires.map(w => ({ ...parentFirst(w, placeOf), ...roomFor(w, room.measure, shape) })),
    hasSolid = new Set(listed.filter(l => !l.wire.dash).map(l => l.b)),
    kept = shape === 'tree' ? listed.filter(l => !l.wire.dash || !hasSolid.has(l.b)) : listed,
    // the dotted lines left out place no card, but their words still need room
    loose = listed.flatMap(l =>
      kept.includes(l) || !l.room ? [] : [{ a: l.a, b: l.b, room: l.room, loose: true as const }],
    );
  return [
    ...inBranchOrder(
      kept.map(l => ({ a: l.a, b: l.b, ...(l.room ? { room: l.room } : {}) })),
      placeOf,
    ),
    ...loose,
  ];
}

// A wire between cards that moved is drawn between their new places: the curve she bent, the points she pinned and the
// bar she turned were set for the old ones, and kept they loop, cross a card or squeeze an angled wire. Its kind, words,
// dash, arrowheads and square corners are what the wire is, and stay.
export function straighten(w: Wire) {
  delete w.pa;
  delete w.pb;
  delete w.bend;
  delete w.turn;
}

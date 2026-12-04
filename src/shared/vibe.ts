// Which cards a /vibe reads: those that carry a feeling (photos, colours, fonts, songs, sketches) and the prose that goes
// with them. It depends on the cards and the selection alone, so a test with no app can check every case.
import { isMood } from './cardTypes.ts';
import { isGuide } from './guides.ts';
import type { Card } from './model.ts';
import { type Box, sketchesOf } from './sketches.ts';

export type VibeRead =
  // nothing to feel: no mood card, and no selected prose
  | { kind: 'empty' }
  // one piece and nothing else: the id of that card, for a sketch its first stroke
  | { kind: 'thin'; card: string }
  // every card id she reads, in board order
  | { kind: 'read'; cards: string[] };

// How far a note or doc may sit from a mood card, on each axis, and still be read with it. A board is full of notes, so only
// the ones beside the mood cards say anything about the mood.
const NEAR = 160;

// a prototype's own Rules and Design say how to build, not how it feels
const isProse = (c: Card) => (c.type === 'note' || c.type === 'doc') && !isGuide(c);

// 0 when the two overlap on this axis, as in sketches.ts
const gap = (a: number, aLen: number, b: number, bLen: number) => Math.max(0, a - (b + bLen), b - (a + aLen));
const near = (a: Box, b: Box) => gap(a.x, a.w, b.x, b.w) <= NEAR && gap(a.y, a.h, b.y, b.h) <= NEAR;

// A card has no parent field. A section is the person's own grouping, so the smallest one that holds a card's middle is its
// parent, as sketches.ts and the Layers panel decide it.
function parentOf(c: Card, sections: readonly Card[]) {
  const mx = c.x + c.w / 2,
    my = c.y + c.h / 2;
  let parent: Card | undefined;
  for (const s of sections)
    if (mx > s.x && mx < s.x + s.w && my > s.y && my < s.y + s.h && (!parent || s.w * s.h <= parent.w * parent.h))
      parent = s;
  return parent?.id;
}

/** What a /vibe reads. With a selection (any selected id on the board) only the selected cards count, and the person chose
 *  their prose by selecting it. Without one it is every mood card and the notes and docs that sit among them: near one or in
 *  the same section. A sketch is one piece however many strokes it has. A card hidden in Layers is left out. */
export function vibeRead(cards: readonly Card[], selected: ReadonlySet<string>): VibeRead {
  const picked = cards.filter(c => selected.has(c.id)),
    pool = (picked.length ? picked : cards).filter(c => !c.hidden),
    mood = pool.filter(c => isMood(c.type));
  let prose = pool.filter(isProse);
  if (!picked.length) {
    const sections = cards.filter(c => c.type === 'section' && !c.hidden),
      homes = new Set(mood.flatMap(m => parentOf(m, sections) ?? [])),
      among = (c: Card) => {
        const home = parentOf(c, sections);
        return mood.some(m => near(c, m)) || (home !== undefined && homes.has(home));
      };
    prose = prose.filter(among);
  }
  const read = new Set([...mood, ...prose].map(c => c.id));
  if (!read.size) return { kind: 'empty' };

  const pieces: string[][] = [],
    drawn = new Set<string>();
  for (const sketch of sketchesOf(cards)) {
    const strokes = sketch.strokes.filter(id => read.has(id));
    if (!strokes.length) continue;
    pieces.push(strokes);
    for (const id of strokes) drawn.add(id);
  }
  for (const id of read) if (!drawn.has(id)) pieces.push([id]);

  const first = pieces[0]?.[0];
  if (pieces.length === 1 && first) return { kind: 'thin', card: first };
  return { kind: 'read', cards: cards.filter(c => read.has(c.id)).map(c => c.id) };
}

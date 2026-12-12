import type { BoardBrief } from './board.ts';
import type { Flow } from './flow.ts';

// After a build: were the board's wires read as they mean? A wire's kind comes first. A flow wire is always a move, each way
// with arrowheads at both ends; a hierarchy wire is never one, its card being part of the step it hangs from; a plain wire
// is a move only with an arrowhead. A dashed wire that is a move is an optional one. Each wire is looked for among the flow's
// moves made from its two cards, and one that was read wrongly says what it was built as. Nothing is said of a wire whose
// cards made no move when it is plain or dashed, since a plain wire that was left out is no mistake, or of a flow wire
// whose card the build left out altogether. Pure, over the board as the build was sent it and the flow it left.

type Card = BoardBrief['cards'][number];
type Wire = NonNullable<Card['wires']>[number];

/** A wire read wrongly: what it was built as, by the names of the two cards it joins, from the one it starts at to the one it
 *  leads to. dashed: a path every case takes, where it is an optional one. flow: no move at all, where a flow wire is always
 *  one. hierarchy: a move, where a hierarchy wire is never one. */
export type Misread = { wire: 'dashed' | 'flow' | 'hierarchy'; from: string; to: string };

// A card as a person calls it: its title, a section's name, or the first line of its words
function called(c: Card): string {
  for (const key of ['title', 'name', 'body']) {
    const words = c[key];
    const line = typeof words === 'string' ? words.split('\n').find(l => l.trim() !== '') : undefined;
    if (line !== undefined) return line.trim().slice(0, 60);
  }
  return c.id;
}

// the directions a wire listed on `card` (never a hierarchy wire, which is no move) is a move in, each as the card it starts at and the card it leads to
function directions(card: Card, other: Card, w: Wire): [Card, Card][] {
  const both: [Card, Card][] = [
    [card, other],
    [other, card],
  ];
  // a flow wire is a move whatever its arrowheads
  if (w.kind === 'flow') return w.arrow === 'both' ? both : w.arrow === 'start' ? [[other, card]] : [[card, other]];
  switch (w.arrow) {
    case 'none':
      return [];
    case 'end':
      return [[card, other]];
    case 'start':
      return [[other, card]];
    case 'both':
      return both;
    default: {
      const unhandled: never = w.arrow;
      return unhandled;
    }
  }
}

// a step or an end, by the id it has and the cards it came from
const cardsOf = (flow: Flow, id: string): string[] => {
  const part = flow.steps.find(s => s.id === id) ?? flow.ends.find(e => e.id === id);
  return [id, ...(part?.cards ?? [])];
};

// whether a step or an end of the flow came from the card, which a card the build left out altogether did not
const inFlow = (flow: Flow, id: string): boolean =>
  [...flow.steps, ...flow.ends].some(p => cardsOf(flow, p.id).includes(id));

// the moves made from the wire between `a` and `b`, in that direction: they name both cards, and start where `a` is a step
// and lead to where `b` is
const madeFrom = (flow: Flow, a: string, b: string) =>
  flow.moves.filter(
    m =>
      m.cards.includes(a) &&
      m.cards.includes(b) &&
      cardsOf(flow, m.from).includes(a) &&
      m.to.some(t => cardsOf(flow, t).includes(b)),
  );

// whether the two cards went into one step or end, so a wire between them has no move to make
const together = (flow: Flow, a: string, b: string): boolean =>
  [...flow.steps, ...flow.ends].some(p => cardsOf(flow, p.id).includes(a) && cardsOf(flow, p.id).includes(b));

// a note, or a checklist whose items are steps: what a flow wire joins and a hierarchy wire hangs a part from
const isStep = (c: Card) => c.type === 'note' || c.type === 'checklist';

/** The wires of `board` that `flow` reads wrongly, one for each wire and direction, in the order the board lists them. */
export function misreadWires(board: BoardBrief, flow: Flow): Misread[] {
  const cards = new Map(board.cards.map(c => [c.id, c]));
  const joins = (c: Card, w: Wire, a: string, b: string) => (c.id === a && w.to === b) || (c.id === b && w.to === a);
  const seen = new Set<string>();
  const out: Misread[] = [];
  const say = (wire: Misread['wire'], from: Card, to: Card) => {
    const key = `${wire}\n${from.id}\n${to.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ wire, from: called(from), to: called(to) });
  };
  for (const card of board.cards)
    for (const w of card.wires ?? []) {
      const other = cards.get(w.to);
      if (!other) continue;
      if (w.kind === 'hierarchy') {
        // a part is no move, unless some other wire between the two says there is one
        const another = board.cards.some(c => (c.wires ?? []).some(x => x !== w && joins(c, x, card.id, other.id)));
        const moved = [...madeFrom(flow, card.id, other.id), ...madeFrom(flow, other.id, card.id)];
        if (isStep(card) && isStep(other) && !another && moved.length > 0) say('hierarchy', card, other);
        continue;
      }
      for (const [a, b] of directions(card, other, w)) {
        const made = madeFrom(flow, a.id, b.id);
        if (made.length > 0) {
          if (w.optional && !made.some(m => m.optional)) say('dashed', a, b);
        } else if (
          w.kind === 'flow' &&
          isStep(a) &&
          isStep(b) &&
          inFlow(flow, a.id) &&
          inFlow(flow, b.id) &&
          !together(flow, a.id, b.id)
        )
          say('flow', a, b);
      }
    }
  return out;
}

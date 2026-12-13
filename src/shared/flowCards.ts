import { calledName } from './cardTypes.ts';
import type { Card } from './model.ts';

// The board cards a process's flow.json names, and what the board calls them: Fenmyr's preview tells the page it runs which
// card each number or part came from, by the name the board gives the card now, so a view can say "From “Ideas come in”".

/** The ids of the cards a flow.json names, each once, in the order they first come: every `cards` list in it, wherever it is. */
export function flowCardIds(flow: unknown): string[] {
  const found = new Set<string>();
  const walk = (x: unknown) => {
    if (Array.isArray(x)) for (const y of x) walk(y);
    else if (typeof x === 'object' && x !== null)
      for (const [key, value] of Object.entries(x)) {
        if (key !== 'cards' || !Array.isArray(value)) walk(value);
        else for (const id of value) if (typeof id === 'string') found.add(id);
      }
  };
  walk(flow);
  return [...found];
}

/** What the board calls each of the cards `ids` that are on it and what kind of card each is, by id. A card with nothing to
 *  call it by has an empty name, and one that is not on the board is left out. */
export function cardNamesOf(
  cards: readonly Card[],
  ids: readonly string[],
): Record<string, { name: string; type: string }> {
  const byId = new Map(cards.map(c => [c.id, c]));
  return Object.fromEntries(
    ids.flatMap(id => {
      const c = byId.get(id);
      return c ? [[id, { name: calledName(c), type: c.type }]] : [];
    }),
  );
}

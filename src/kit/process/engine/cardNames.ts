// What Fenmyr's preview says the board's cards are called, as it sends them (`fenmyrCards`): for each card the flow names, by
// id, what the board calls it and what kind of card it is. A card the flow names that is missing has been taken off the board.
// Pure, so Node can test it.
export type CardNames = Record<string, { name: string; type: string }>;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** The names a message from Fenmyr gives, or none when it is not one: only a card with text for both is kept. */
export function readCardNames(message: unknown): CardNames | undefined {
  if (!isRecord(message) || !isRecord(message.fenmyrCards)) return undefined;
  const names: CardNames = {};
  for (const [id, card] of Object.entries(message.fenmyrCards))
    if (isRecord(card) && typeof card.name === 'string' && typeof card.type === 'string')
      names[id] = { name: card.name.trim(), type: card.type };
  return names;
}

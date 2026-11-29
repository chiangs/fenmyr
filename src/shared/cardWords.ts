// A card's main words, as stored: a note's body, or the `text` of the types that keep their words there.
import type { Card } from './model.ts';

export const mainWords = (c: Card) => (c.type === 'note' ? c.body : c.text);

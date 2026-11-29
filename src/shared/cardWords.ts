// A card's own words, for the types that have some (the `words` trait in cardTypes.ts): a note's body, a font's sample, a
// recording's transcript, or the `text` of a big title, a shape and a text.
import { wordsKeyOf } from './cardTypes.ts';
import type { Card } from './model.ts';

/** The words a card holds in its own part, as stored, or nothing for a type that has none. */
export function mainWords(c: Card): string | undefined {
  const key = wordsKeyOf(c.type),
    words: unknown = key && Reflect.get(c, key);
  return typeof words === 'string' ? words : undefined;
}

/** Replaces the words in a card's own part, as typed or said, when its type keeps them there as plain text (a note's body is
 *  not: it holds formatting, so it is written by the note's own code). */
export function setMainWords(c: Card, words: string) {
  const key = wordsKeyOf(c.type);
  if (key && key !== 'body') Reflect.set(c, key, words);
}

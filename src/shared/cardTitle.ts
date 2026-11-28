// A card's title, for the types that have one (the `titled` trait in cardTypes.ts).
import { isTitled, type TitledType } from './cardTypes.ts';
import type { Card, CardOf } from './model.ts';

/** A card of a type that has a title, which it may not have been given yet. */
export const hasTitle = (c: Card): c is CardOf<TitledType> => isTitled(c.type);

/** What a person calls a card first: its title, or nothing for a type that has none. */
export const titleOf = (c: Card) => (hasTitle(c) ? c.title : undefined);

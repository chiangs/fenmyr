// A card's name, for the types that have one (the `named` trait in cardTypes.ts).
import { isNamed, type NamedType } from './cardTypes.ts';
import type { Card, CardOf } from './model.ts';

/** A card of a type that has a name, which it may not have been given yet. */
export const hasName = (c: Card): c is CardOf<NamedType> => isNamed(c.type);

/** What a colour, a section, a collection or a screen is called, or nothing for a type that has no name. */
export const nameOf = (c: Card) => (hasName(c) ? c.name : undefined);

/** What a card is called by a part that is not its words: its name, or the glyph an icon draws. */
export const nameOrGlyph = (c: Card) => nameOf(c) ?? (c.type === 'icon' ? c.icon : undefined);

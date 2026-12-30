import { type ContextUse, MAX_PICTURES } from '../../shared/contextFit.ts';
import type { Card } from '../../shared/model.ts';
import type { CardPicture, NoPicture } from '../../shared/ops.ts';
import { hasPicture, pictureEstimate, picturesOf } from '../proto/pictures.ts';

// What Myra sees of the selected image cards and wireframe screens: their pictures, made by the code a build uses, so she
// and the builder see the same picture of a card. A sketch goes with the message through sketchSees, so it isn't sent
// twice.

/** The selected image cards and wireframe screens that have a picture, in board order. picturesOf names those past the
 *  most a message takes, so there is no cap here. */
export const pictureCards = (board: readonly Card[], selected: ReadonlySet<string>): Card[] =>
  board.filter(c => selected.has(c.id) && (c.type === 'image' || c.type === 'screen') && hasPicture(c));

/** What the pictures of these cards would cost the model, for the most a message takes, as a build prices them. */
export const pictureCardTokens = (cards: readonly Card[]) =>
  cards.slice(0, MAX_PICTURES).reduce((n, c) => n + pictureEstimate(c), 0);

/** The pictures that go with a message, what they cost, and the selected cards whose picture didn't go, by why. */
export type CardPictures = { pictures: CardPicture[]; tokens: number; noPicture: NoPicture | null };
export const NO_CARD_PICTURES: CardPictures = { pictures: [], tokens: 0, noPicture: null };

/** `sketches`: the ids of the sketches that go with the same message, each its container's id when it is drawn in one. */
export async function cardPicturesOf(
  board: readonly Card[],
  selected: ReadonlySet<string>,
  sketches: readonly string[],
): Promise<CardPictures> {
  const cards = pictureCards(board, selected),
    { pictures, unseen, tooBig, over } = await picturesOf(cards),
    sketched = unseen.filter(id => sketches.includes(id)),
    sent = new Set(pictures.map(p => p.id)),
    tokens = cards.reduce((n, c) => n + (sent.has(c.id) ? pictureEstimate(c) : 0), 0);
  const none = unseen.length + tooBig.length + over.length === 0;
  return { pictures, tokens, noPicture: none ? null : { unseen, sketched, tooBig, over } };
}

/** The use of the context with the cards whose picture didn't go, so the block under her reply names them. */
export const withNoPicture = (use: ContextUse, { noPicture }: CardPictures): ContextUse =>
  noPicture
    ? {
        ...use,
        unseen: noPicture.unseen,
        sketched: noPicture.sketched,
        tooBig: noPicture.tooBig,
        pictures: noPicture.over,
      }
    : use;

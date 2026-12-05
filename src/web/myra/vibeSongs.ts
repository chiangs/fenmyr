// The card side of Look it up (#699 part 3b): one songLookup for each song, album or artist a reading took in, and what comes
// back written on the cards in a single save, so one Undo takes it all back. vibeHeld.ts decides whether to look, and what
// follows. Nothing is asked until the person presses the button, and the lyrics the host may return are dropped here.
import type { CardOf } from '../../shared/model.ts';
import type { SongDetails } from '../../shared/ops.ts';
import { gave, lookupArgs, songFill } from '../../shared/songOffer.ts';
import { save } from '../core/history.ts';
import { session } from '../core/state.ts';

/** What each of these cards is to keep of its lookup, all asked at once (the host spaces its requests to MusicBrainz), or
 *  null for one the host couldn't answer, which is then left as it was and offered again. */
export const lookUp = (cards: readonly CardOf<'spotify'>[]) =>
  Promise.all(cards.map(c => Fenmyr.songLookup(lookupArgs(c)).then(songFill, (): null => null)));

/** Writes what came on the cards with these ids, as the board is now, in one save. Returns whether any card was given
 *  something besides having been looked up. */
export function storeFound(ids: readonly string[], fills: readonly (SongDetails | null)[]) {
  let found = false,
    stored = false;
  ids.forEach((id, i) => {
    const card = session.board.cards.find(c => c.id === id),
      fill = fills[i];
    if (card?.type !== 'spotify' || !fill) return;
    Object.assign(card, fill);
    stored = true;
    found ||= gave(fill);
  });
  if (stored) save();
  return found;
}

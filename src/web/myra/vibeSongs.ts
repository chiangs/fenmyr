// The card side of Look it up (#699 parts 3b and 4): one songLookup for each song, album or artist a reading took in, what
// comes back written on the cards in a single save, so one Undo takes it all back, and later the themes she gave for a
// song's lyrics. vibeHeld.ts decides whether to look, and what follows. Nothing is asked until the person presses the
// button. The lyrics the host returns go no further than the one ask that reads them (vibeHeld.ts): they are never in
// what is stored here.
import type { CardOf } from '../../shared/model.ts';
import type { SongDetails } from '../../shared/ops.ts';
import { gave, lookupArgs } from '../../shared/songOffer.ts';
import type { LyricTheme } from '../../shared/vibe.ts';
import { save } from '../core/history.ts';
import { session } from '../core/state.ts';

/** What the host found for each of these cards, all asked at once (the host spaces its requests to MusicBrainz), or null
 *  for one it couldn't answer, which is then left as it was and offered again. A song's answer holds its lyrics. */
export const lookUp = (cards: readonly CardOf<'spotify'>[]) =>
  Promise.all(cards.map(c => Fenmyr.songLookup(lookupArgs(c)).catch((): null => null)));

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

/** Writes the themes she gave for each song on its card, in one save. They are her own words, already cleaned of any line of
 *  the lyrics; a card that has gone from the board is left out. */
export function storeThemes(themes: readonly LyricTheme[]) {
  let stored = false;
  for (const { card: id, themes: words } of themes) {
    const card = session.board.cards.find(c => c.id === id);
    if (card?.type !== 'spotify') continue;
    card.lyricThemes = words;
    stored = true;
  }
  if (stored) save();
}

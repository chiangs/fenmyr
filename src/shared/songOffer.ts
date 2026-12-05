// What a /vibe reading offers to look up (#699 part 3b) and what the lookup's answer becomes on a card. It depends on the
// cards and the answer alone, so a test with no app can check every case. Nothing here asks for anything: the lookup runs
// only when the person presses Look it up.
import { cardName } from './cardTypes.ts';
import type { Card, CardOf } from './model.ts';
import type { Ops, SongDetails, SongFound } from './ops.ts';
import { listed } from './vibe.ts';

// MusicBrainz knows songs, albums and artists. A playlist, an episode or a show isn't on it.
const KINDS = ['track', 'album', 'artist'];

// a Spotify card a lookup can still be offered for: a song, album or artist with a link that hasn't been looked up
const isOfferable = (c: Card): c is CardOf<'spotify'> =>
  c.type === 'spotify' && !!c.url && !c.lookedUp && KINDS.includes(c.kind ?? '');

/** The cards among these ids that a lookup can be offered for, in board order. */
export const offerableOf = (board: readonly Card[], ids: readonly string[]) =>
  board.filter((c): c is CardOf<'spotify'> => ids.includes(c.id) && isOfferable(c));

const these = (cards: readonly CardOf<'spotify'>[]) => ({
  names: listed(cards.map(cardName)),
  one: cards.length === 1,
});

/** What she says under a reading that read these cards, and the cards it is about: the songs, albums and artists among
 *  them that haven't been looked up. It names where they are looked up and what goes out, which is the link and nothing else
 *  from the board. Null when there is nothing to offer. */
export function songOffer(board: readonly Card[], read: readonly string[]) {
  const cards = offerableOf(board, read);
  if (!cards.length) return null;
  const { names, one } = these(cards),
    its = one ? 'its' : 'their',
    link = one ? 'its Spotify link' : 'their Spotify links';
  return {
    cards: cards.map(c => c.id),
    words: `I can look up ${names} on MusicBrainz and Wikipedia for ${its} genres, mood tags and background. Nothing from your board goes out except ${link}, to MusicBrainz.`,
  };
}

/** Her line while the lookup runs. */
export const lookingWords = (cards: readonly CardOf<'spotify'>[]) => `Looking ${these(cards).names} up…`;

/** What a card's lookup is sent: its link, and the title, artist, album and length the card holds. */
export const lookupArgs = (c: CardOf<'spotify'>): Ops['songLookup']['args'] => ({
  url: c.url ?? '',
  title: c.title ?? '',
  by: c.by ?? '',
  ...(c.album ? { album: c.album } : {}),
  ...(c.seconds ? { seconds: c.seconds } : {}),
});

/** What a card keeps of an answer: each part that came, never an empty one, with the link to the page its background is
 *  from, and that it was looked up. The lyrics are left out here, where the answer arrives: they are never kept. */
export function songFill(found: SongFound): SongDetails {
  return {
    ...(found.genres.length ? { genres: found.genres } : {}),
    ...(found.moodTags.length ? { moodTags: found.moodTags } : {}),
    ...(found.about ? { about: found.about, ...(found.aboutUrl ? { aboutUrl: found.aboutUrl } : {}) } : {}),
    lookedUp: true,
  };
}

/** Whether a lookup gave a card anything besides that it was looked up. */
export const gave = (fill: SongDetails) => Object.keys(fill).some(k => k !== 'lookedUp');

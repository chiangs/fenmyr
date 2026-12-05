// What a /vibe reading offers to look up and what a lookup's answer becomes on a card, with no window. The cards offered are
// the songs, albums and artists of Spotify among those she read that haven't been looked up: a playlist, an episode or a
// show isn't on MusicBrainz, a card she didn't read isn't hers to offer, and one looked up is never offered again. Her words
// name them (a few, and the rest counted), say where they are looked up and what goes out, for one card and for more. A
// lookup is sent the card's link, title, artist, album and length. Its answer is kept without the lyrics, without an empty
// part, and with the card marked as looked up even when nothing was found.
import assert from 'node:assert';
import type { Card, CardOf } from '../src/shared/model.ts';
import type { SongFound } from '../src/shared/ops.ts';
import { gave, lookingWords, lookupArgs, offerableOf, songFill, songOffer } from '../src/shared/songOffer.ts';

const at = { x: 0, y: 0, w: 300, h: 152 };
const spotify = (
  id: string,
  kind: string,
  title: string,
  more: Partial<CardOf<'spotify'>> = {},
): CardOf<'spotify'> => ({
  id,
  type: 'spotify',
  ...at,
  kind,
  title,
  url: `https://open.spotify.com/${kind}/${id}`,
  ...more,
});
const ids = (cards: readonly Card[]) => cards.map(c => c.id);

// which cards are offered
const board: Card[] = [
  spotify('t1', 'track', 'Weird Fishes / Arpeggi'),
  spotify('a1', 'album', 'In Rainbows'),
  spotify('r1', 'artist', 'Radiohead'),
  spotify('p1', 'playlist', 'Today’s Top Hits'),
  spotify('e1', 'episode', 'Episode 506'),
  spotify('s1', 'show', 'Lex Fridman Podcast'),
  spotify('d1', 'track', 'Nude', { lookedUp: true }),
  spotify('u1', 'track', 'Reckoner', { url: '' }),
  spotify('k1', 'track', 'Nothing yet', { kind: undefined }),
  { id: 'n', type: 'note', ...at, body: 'A track I like' },
  spotify('t2', 'track', 'House of Cards'),
];
const everyId = ids(board);
assert.deepStrictEqual(
  offerableOf(board, everyId).map(c => c.id),
  ['t1', 'a1', 'r1', 't2'],
  'a song, an album and an artist, in board order: not a playlist, an episode or a show, nor a card looked up, with no link or kind, or that is no Spotify card',
);
assert.deepStrictEqual(
  offerableOf(board, ['t2', 'p1', 'a1', 'gone']).map(c => c.id),
  ['a1', 't2'],
  'only the ones asked about, in board order, and an id that is not on the board is nothing',
);
assert.deepStrictEqual(
  offerableOf(board, ['d1']),
  [],
  'a song that was looked up is not offered again, even if it found nothing',
);
assert.strictEqual(
  offerableOf([spotify('t3', 'track', 'Lucky', { lookedUp: undefined })], ['t3']).length,
  1,
  'a card whose lookedUp was never set is offered',
);

// her words
const one = songOffer(board, ['t1']);
assert.deepStrictEqual(one?.cards, ['t1']);
assert.strictEqual(
  one?.words,
  'I can look up Weird Fishes / Arpeggi on MusicBrainz and Wikipedia for its genres, mood tags and background. Nothing from your board goes out except its Spotify link, to MusicBrainz.',
  'one song: its, and one link',
);
const two = songOffer(board, ['t1', 'a1']);
assert.deepStrictEqual(two?.cards, ['t1', 'a1']);
assert.strictEqual(
  two?.words,
  'I can look up Weird Fishes / Arpeggi and In Rainbows on MusicBrainz and Wikipedia for their genres, mood tags and background. Nothing from your board goes out except their Spotify links, to MusicBrainz.',
  'two: their, and links',
);
const many = [1, 2, 3, 4, 5].map(n => spotify(`m${n}`, 'track', `Song ${n}`));
assert.strictEqual(
  songOffer(many, ids(many))?.words,
  'I can look up Song 1, Song 2, Song 3 and 2 more on MusicBrainz and Wikipedia for their genres, mood tags and background. Nothing from your board goes out except their Spotify links, to MusicBrainz.',
  'many: a few named and the rest counted',
);
assert.strictEqual(
  songOffer(many, ids(many).slice(0, 3))?.words.startsWith('I can look up Song 1, Song 2 and Song 3 on'),
  true,
  'three are all named',
);
assert.strictEqual(
  songOffer([spotify('x', 'track', '')], ['x'])?.words.startsWith('I can look up Spotify on'),
  true,
  'a song with no title is named by its kind, as the reading names a card',
);
assert(!/lyric|LRCLIB/i.test(`${one?.words}${two?.words}`), 'and does not mention lyrics or LRCLIB, which part 4 adds');

// nothing to offer
assert.strictEqual(
  songOffer(board, ['p1', 'e1', 's1', 'd1', 'n']),
  null,
  'nothing among what she read is on MusicBrainz',
);
assert.strictEqual(songOffer(board, []), null, 'no cards');
assert.strictEqual(songOffer([], ['t1']), null, 'no board');

// the words while it runs
assert.strictEqual(
  lookingWords(offerableOf(board, ['t1', 'a1', 'r1', 't2'])),
  'Looking Weird Fishes / Arpeggi, In Rainbows, Radiohead and 1 more up…',
);

// what a lookup is sent
assert.deepStrictEqual(
  lookupArgs(spotify('t1', 'track', 'Weird Fishes / Arpeggi', { by: 'Radiohead', album: 'In Rainbows', seconds: 318 })),
  {
    url: 'https://open.spotify.com/track/t1',
    title: 'Weird Fishes / Arpeggi',
    by: 'Radiohead',
    album: 'In Rainbows',
    seconds: 318,
  },
  'the card’s link, title, artist, album and length',
);
assert.deepStrictEqual(
  lookupArgs(spotify('r1', 'artist', 'Radiohead')),
  { url: 'https://open.spotify.com/artist/r1', title: 'Radiohead', by: '' },
  'a card without them sends none',
);

// what a card keeps of the answer
const found: SongFound = {
  genres: ['alternative rock', 'rock'],
  moodTags: ['alt rock'],
  about: 'In Rainbows is an album by Radiohead.',
  aboutUrl: 'https://en.wikipedia.org/wiki/In_Rainbows',
  lyrics: 'An invented first line',
};
const kept = songFill(found);
assert.deepStrictEqual(
  kept,
  {
    genres: ['alternative rock', 'rock'],
    moodTags: ['alt rock'],
    about: 'In Rainbows is an album by Radiohead.',
    aboutUrl: 'https://en.wikipedia.org/wiki/In_Rainbows',
    lookedUp: true,
  },
  'every part that came, and that it was looked up',
);
assert(!JSON.stringify(kept).includes('invented'), 'the lyrics are never kept');
assert(!('lyrics' in kept), 'not even as an empty field');
assert.deepStrictEqual(
  songFill({ ...found, genres: [], moodTags: [] }),
  { about: found.about, aboutUrl: found.aboutUrl, lookedUp: true },
  'a part with nothing in it is left off, not written empty',
);
assert.deepStrictEqual(
  songFill({ ...found, about: '', aboutUrl: 'https://en.wikipedia.org/wiki/In_Rainbows' }),
  { genres: found.genres, moodTags: found.moodTags, lookedUp: true },
  'a page to credit goes with its words and never without them',
);
assert.deepStrictEqual(
  songFill({ ...found, aboutUrl: '' }),
  { genres: found.genres, moodTags: found.moodTags, about: found.about, lookedUp: true },
  'and words with no page are kept',
);
const nothing = songFill({ genres: [], moodTags: [], about: '', aboutUrl: '', lyrics: 'An invented first line' });
assert.deepStrictEqual(nothing, { lookedUp: true }, 'a lookup that found nothing still marks the card as looked up');
assert.deepStrictEqual([gave(kept), gave(nothing), gave({ genres: ['rock'], lookedUp: true })], [true, false, true]);
assert.strictEqual(
  songOffer([{ ...spotify('t1', 'track', 'Weird Fishes'), ...nothing }], ['t1']),
  null,
  'so a card the sources had nothing for is not offered again',
);

console.log('songOffer: ok');

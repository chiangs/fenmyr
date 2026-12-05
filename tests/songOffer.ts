// What a /vibe reading offers to look up and what a lookup's answer becomes on a card, with no window. The cards offered are
// the songs, albums and artists of Spotify among those she read that haven't been looked up: a playlist, an episode or a
// show isn't on MusicBrainz, a card she didn't read isn't hers to offer, and one looked up is never offered again. Her words
// name them (a few, and the rest counted), say where they are looked up and what goes out, for one card and for more. For a
// song they also say she reads its lyrics on LRCLIB for their themes, what is sent there, and that the lyrics are for that one
// reading and aren't kept; an album or an artist has none of that. A lookup is sent the card's link, title, artist, album and
// length, and a song also asks for its lyrics. Its answer is kept without the lyrics, without an empty part, and with the
// card marked as looked up even when nothing was found; the lyrics it found go on only as the one ask's, cut to a size.
import assert from 'node:assert';
import { MAX_SONG_LYRICS } from '../src/shared/lyricGuard.ts';
import type { Card, CardOf } from '../src/shared/model.ts';
import type { SongFound } from '../src/shared/ops.ts';
import { gave, lookingWords, lookupArgs, lyricsOf, offerableOf, songFill, songOffer } from '../src/shared/songOffer.ts';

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
  'I can look up Weird Fishes / Arpeggi on MusicBrainz and Wikipedia for its genres, mood tags and background, and read the lyrics of Weird Fishes / Arpeggi on LRCLIB for their themes. Nothing from your board goes out except its Spotify link, to MusicBrainz, and the song’s title, artist, album and length, to LRCLIB. The lyrics come to me for this one reading and aren’t kept.',
  'one song: its, one link, and what LRCLIB is sent and keeps',
);
const two = songOffer(board, ['t1', 'a1']);
assert.deepStrictEqual(two?.cards, ['t1', 'a1']);
assert.strictEqual(
  two?.words,
  'I can look up Weird Fishes / Arpeggi and In Rainbows on MusicBrainz and Wikipedia for their genres, mood tags and background, and read the lyrics of Weird Fishes / Arpeggi on LRCLIB for their themes. Nothing from your board goes out except their Spotify links, to MusicBrainz, and the song’s title, artist, album and length, to LRCLIB. The lyrics come to me for this one reading and aren’t kept.',
  'a song and an album: their, links, and only the song’s lyrics are read',
);
const many = [1, 2, 3, 4, 5].map(n => spotify(`m${n}`, 'track', `Song ${n}`));
assert.strictEqual(
  songOffer(many, ids(many))?.words,
  'I can look up Song 1, Song 2, Song 3 and 2 more on MusicBrainz and Wikipedia for their genres, mood tags and background, and read the lyrics of Song 1, Song 2, Song 3 and 2 more on LRCLIB for their themes. Nothing from your board goes out except their Spotify links, to MusicBrainz, and the songs’ titles, artists, albums and lengths, to LRCLIB. The lyrics come to me for this one reading and aren’t kept.',
  'many songs: a few named and the rest counted, and the songs’ titles, artists, albums and lengths',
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
// an album or an artist has no lyrics, so what she says of them is what it was
for (const only of [['a1'], ['r1'], ['a1', 'r1']]) {
  const words = songOffer(board, only)?.words ?? '';
  assert(!/lyric|LRCLIB|aren’t kept/i.test(words), `${only.join(' and ')}: no lyrics, so nothing of them or LRCLIB`);
  assert(words.endsWith(', to MusicBrainz.'), `${only.join(' and ')}: only the link goes out, and only to MusicBrainz`);
}
assert.strictEqual(
  songOffer(board, ['a1'])?.words,
  'I can look up In Rainbows on MusicBrainz and Wikipedia for its genres, mood tags and background. Nothing from your board goes out except its Spotify link, to MusicBrainz.',
  'an album: as it was before songs were read for their lyrics',
);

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
  'Looking up Weird Fishes / Arpeggi, In Rainbows, Radiohead and 1 more…',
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
    lyrics: true,
  },
  'the card’s link, title, artist, album and length, and a song asks for its lyrics',
);
assert.deepStrictEqual(
  lookupArgs(spotify('r1', 'artist', 'Radiohead')),
  { url: 'https://open.spotify.com/artist/r1', title: 'Radiohead', by: '' },
  'a card without them sends none, and an artist asks for no lyrics',
);
assert(!('lyrics' in lookupArgs(spotify('a1', 'album', 'In Rainbows', { by: 'Radiohead' }))), 'nor does an album');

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

// the lyrics a lookup found go to the one ask: each song's card and name, in the cards' order, cut to a size, and no song
// that had none or whose lookup failed
const fishes = spotify('t1', 'track', 'Weird Fishes / Arpeggi');
const songs = [fishes, spotify('t2', 'track', 'Nude'), spotify('t3', 'track', 'Reckoner')];
assert.deepStrictEqual(
  lyricsOf(songs, [found, null, { ...found, lyrics: '' }]),
  [{ card: 't1', name: 'Weird Fishes / Arpeggi', lyrics: 'An invented first line' }],
  'a song that was found none, or whose lookup failed, sends none',
);
assert.deepStrictEqual(lyricsOf(songs, [null, null, null]), [], 'and with none found there is no ask to make for them');
const cut = lyricsOf([fishes], [{ ...found, lyrics: 'a line of the song\n'.repeat(500) }])[0]?.lyrics ?? '';
assert(
  cut.length <= MAX_SONG_LYRICS && cut.length > MAX_SONG_LYRICS - 19 && cut.endsWith('song'),
  'a long song is cut to a size at a line break',
);

console.log('songOffer: ok');

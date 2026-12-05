// What Spotify's own page says of a link, as the card keeps it, with no window. The tags are what linkPreview returned for
// the saved pages of each kind (tests/fixtures/spotify/tags.json): a song, a collaboration, an album, an episode, a show,
// a playlist and an artist. A song gives who made it, its album, the day it came out and its length; an album its artist
// and day; an episode its show, day and length; a show its host; a playlist and an artist nothing. A description without
// the shape gives nothing from it, whatever words it holds, and a page with no tags, or a length that is no number, gives
// no more than it has. What the builder reads of a card holds all four, since it is sent every field a card has.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { spotifyDetails } from '../src/shared/spotifyPage.ts';
import { brief } from '../src/web/proto/brief.ts';
import { tagsOf } from './support/spotifyTags.ts';

assert.deepStrictEqual(
  spotifyDetails('track', tagsOf('track')),
  { by: 'Radiohead', album: 'In Rainbows', released: '2007-12-28', seconds: 318 },
  'a song: its artist, album, day and length',
);
assert.deepStrictEqual(
  spotifyDetails('track', tagsOf('collab')),
  {
    by: 'Justice, Tame Impala, SZA, Grand Theft Auto VI, King Gizzard & The Lizard Wizard',
    album:
      'Flower In A Hurricane (feat. Tame Impala, SZA, King Gizzard & the Lizard Wizard) [From GTAVI: Original Score]',
    released: '2026-10-15',
    seconds: 225,
  },
  'a collaboration: every artist, as one, with an & in a name read as one',
);
assert.deepStrictEqual(
  spotifyDetails('album', tagsOf('album')),
  { by: 'Radiohead', released: '2007-12-28' },
  'an album: its artist and day, and no album of its own',
);
assert.deepStrictEqual(
  spotifyDetails('episode', tagsOf('episode')),
  { by: 'Lex Fridman Podcast', released: '2026-12-01', seconds: 13660 },
  'an episode: its show, and the day cut from the date and time',
);
assert.deepStrictEqual(
  spotifyDetails('show', tagsOf('show')),
  { by: 'Lex Fridman' },
  'a show: the second part, after the word for a podcast',
);
assert.deepStrictEqual(spotifyDetails('playlist', tagsOf('playlist')), {}, 'a playlist says nothing');
assert.deepStrictEqual(spotifyDetails('artist', tagsOf('artist')), {}, 'nor does an artist');
assert.deepStrictEqual(spotifyDetails('hologram', tagsOf('track')), {}, 'nor a kind this build does not know');

// the words that name a kind are never read, so a page in another language gives the same
assert.deepStrictEqual(
  spotifyDetails('track', { 'og:description': ['Radiohead · In Rainbows · Canción · 2007'] }),
  { by: 'Radiohead', album: 'In Rainbows', released: '2007' },
  'a translated song, with only the year to say when',
);
assert.deepStrictEqual(
  spotifyDetails('track', { 'og:description': ['Ibeyi · Ash · Remixes · Deluxe · Song · 2017'] }),
  { by: 'Ibeyi', album: 'Ash · Remixes · Deluxe', released: '2017' },
  'an album whose name has the separator in it keeps all of it',
);
assert.deepStrictEqual(
  spotifyDetails('album', {
    'og:description': ['Radiohead · Álbum · 2007 · 10 canciones'],
    'music:release_date': ['2007'],
  }),
  { by: 'Radiohead', released: '2007' },
  'a translated album, and a date that is only a year is not used for it',
);

// a description that doesn't have the shape gives no artist or album from it
const wrong = (kind: string, description: string) => spotifyDetails(kind, { 'og:description': [description] });
assert.deepStrictEqual(wrong('track', 'A mix for a long drive'), {}, 'a song with a sentence for a description');
assert.deepStrictEqual(wrong('track', 'Radiohead · In Rainbows · Song'), {}, 'a song with no year');
assert.deepStrictEqual(wrong('track', 'Radiohead · Song · 2007'), {}, 'a song with too few parts');
assert.deepStrictEqual(
  wrong('track', 'Radiohead · In Rainbows · Song · soon'),
  {},
  'a song whose last part is no year',
);
assert.deepStrictEqual(wrong('album', 'Radiohead · Album · soon · 10 songs'), {}, 'an album with no year');
assert.deepStrictEqual(wrong('episode', 'A long talk about the sea and what lives in it'), {}, 'an episode, one part');
assert.deepStrictEqual(wrong('show', 'A long talk about the sea and what lives in it'), {}, 'a show, one part');
assert.deepStrictEqual(wrong('track', ' ·  · Song · 2007'), { released: '2007' }, 'empty parts are no artist or album');

// what the date and length tags give on their own
assert.deepStrictEqual(spotifyDetails('track', {}), {}, 'no tags at all');
assert.deepStrictEqual(spotifyDetails('track', { 'music:duration': [] }), {}, 'a tag with no values');
const alone = (tags: Record<string, string[]>) => spotifyDetails('episode', tags);
assert.deepStrictEqual(alone({ 'music:duration': ['abc'] }), {}, 'a length that is no number');
assert.deepStrictEqual(alone({ 'music:duration': ['12.5'] }), {}, 'or not a whole one');
assert.deepStrictEqual(alone({ 'music:duration': ['0'] }), {}, 'or nothing');
assert.deepStrictEqual(alone({ 'music:duration': ['-5'] }), {}, 'or less');
assert.deepStrictEqual(alone({ 'music:duration': ['99999999999999999999'] }), {}, 'or too big to count');
assert.deepStrictEqual(alone({ 'music:duration': ['90', '120'] }), { seconds: 90 }, 'the first of two lengths');
assert.deepStrictEqual(alone({ 'music:release_date': ['2026-12-01'] }), { released: '2026-12-01' }, 'a day');
assert.deepStrictEqual(alone({ 'music:release_date': ['2026-13-01'] }), {}, 'but not a month that is not one');
assert.deepStrictEqual(alone({ 'music:release_date': ['yesterday'] }), {}, 'nor a word');

// strings are trimmed and cut at 200 characters
const long = 'x'.repeat(300);
const cut = spotifyDetails('track', { 'og:description': [`  ${long}  ·  ${long} · Song · 2007`] });
assert.deepStrictEqual([cut.by?.length, cut.album?.length], [200, 200], 'an artist and an album are cut at 200');
assert.strictEqual(
  spotifyDetails('episode', { 'og:description': ['  The Show  · Episode'] }).by,
  'The Show',
  'trimmed',
);

// the builder is sent a card whole, so what the page said goes to it with the card's other words
const song: Card = {
  id: 's',
  type: 'spotify',
  x: 0,
  y: 0,
  w: 320,
  h: 186,
  title: 'Weird Fishes / Arpeggi',
  by: 'Radiohead',
  album: 'In Rainbows',
  released: '2007-12-28',
  seconds: 318,
};
assert.deepStrictEqual(
  brief(song, new Map(), new Map()),
  {
    id: 's',
    type: 'spotify',
    title: 'Weird Fishes / Arpeggi',
    by: 'Radiohead',
    album: 'In Rainbows',
    released: '2007-12-28',
    seconds: 318,
  },
  'the builder reads who made it, its album, when it came out and how long it is',
);
console.log('spotifyPage: ok');

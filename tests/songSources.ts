// What the readers of src/shared/songSources.ts make of the saved answers of MusicBrainz, Wikidata, Wikipedia and LRCLIB
// (tests/fixtures/songs), with no window. A Spotify link gives its kind and the plain link, with the share tag and the
// language prefix gone, and a playlist, an episode, a show or a look-alike address gives nothing. A MusicBrainz answer gives
// the genres of a thing in lower case, most voted first, a name once, and not the ones nobody backed; the tags that aren't
// genres are the mood tags; the genres come from the song, else its album, else its artist; and a recording names the
// first work it is a recording of, whose own answer carries the song's Wikidata link. A Wikipedia summary is a background
// only when it is an article with an address on English Wikipedia, and is cut at a sentence. LRCLIB's lyrics are the plain
// ones, with none for an instrumental. An error, an empty answer and anything of another shape give nothing, and no reader
// throws.
import assert from 'node:assert';
import {
  type Entity,
  genresAndMoods,
  matchOf,
  readChain,
  readEntity,
  readLyrics,
  readSummary,
  readWikipediaTitle,
  spotifyTarget,
} from '../src/shared/songSources.ts';
import { fixture, list, obj } from './support/songFixtures.ts';

const TRACK = 'https://open.spotify.com/track/4wajJ1o7jWIg62YqpkHC7S';
const ALBUM = 'https://open.spotify.com/album/7eyQXxuf2nGj9d2367Gi5f';
const ARTIST = 'https://open.spotify.com/artist/4Z8W4fKeB5YxbusRsdQVPb';

// the link
assert.deepStrictEqual(spotifyTarget(TRACK), { kind: 'track', url: TRACK }, 'a song');
assert.deepStrictEqual(spotifyTarget(ALBUM), { kind: 'album', url: ALBUM }, 'an album');
assert.deepStrictEqual(spotifyTarget(ARTIST), { kind: 'artist', url: ARTIST }, 'an artist');
assert.deepStrictEqual(
  spotifyTarget(`  ${TRACK}?si=a1b2c3d4e5f6&utm_source=copy-link `),
  { kind: 'track', url: TRACK },
  'who shared it is dropped, so it goes nowhere',
);
assert.deepStrictEqual(
  spotifyTarget('https://open.spotify.com/intl-de/album/7eyQXxuf2nGj9d2367Gi5f#top'),
  { kind: 'album', url: ALBUM },
  'a language prefix is dropped',
);
for (const no of [
  'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
  'https://open.spotify.com/episode/0Q86acNRm6V9GYx55SXKwf',
  'https://open.spotify.com/show/4rOoJ6Egrf8K2IrywzwOMk',
  'http://open.spotify.com/track/4wajJ1o7jWIg62YqpkHC7S',
  'https://open.spotify.com.example.com/track/4wajJ1o7jWIg62YqpkHC7S',
  'https://example.com/https://open.spotify.com/track/4wajJ1o7jWIg62YqpkHC7S',
  'https://open.spotify.com/track/4wajJ1o7jWIg62YqpkHC7S/more',
  'https://open.spotify.com/track/short',
  'https://open.spotify.com/track/',
  'spotify:track:4wajJ1o7jWIg62YqpkHC7S',
  'https://example.com/song',
  'not a link',
  '',
])
  assert.strictEqual(spotifyTarget(no), null, `no song, album or artist: ${no}`);

// the link's match: the thing of the kind the link points at, and only a real id
const REC = 'f74b48a6-5a60-4b5a-864d-3ecb7e983c31';
const REL = '1a33443c-3fff-450f-8298-efbc65659d32';
const RG = '6e335887-60ba-38f0-95af-fae7774336bf';
const ART = 'a74b1b7f-71a5-4011-9441-d0b5e4122711';
assert.strictEqual(matchOf(fixture('mb-url-track.json'), 'recording'), REC, 'a song is a recording');
assert.strictEqual(matchOf(fixture('mb-url-album.json'), 'release'), REL, 'an album is a release');
assert.strictEqual(matchOf(fixture('mb-url-artist.json'), 'artist'), ART, 'an artist is an artist');
assert.strictEqual(matchOf(fixture('mb-url-track.json'), 'release'), '', 'a recording is not the release asked for');
assert.strictEqual(matchOf(fixture('mb-url-unknown.json'), 'recording'), '', 'a link it does not know');
assert.strictEqual(matchOf(fixture('mb-busy.json'), 'recording'), '', 'the busy answer');
assert.strictEqual(
  matchOf({ relations: [{ 'target-type': 'recording', recording: { id: '../artist/x?inc=' } }] }, 'recording'),
  '',
  'an id that is not an id never reaches a request',
);

// a thing's genres and tags
const chain = readChain('recording', fixture('mb-recording.json'));
assert.deepStrictEqual(chain?.self.genres, ['alternative rock', 'rock', 'indie rock', 'experimental rock', 'punk']);
assert.deepStrictEqual(chain?.self.tags, [
  'alternative rock',
  'rock',
  'alt rock',
  'alternative pop/rock',
  'indie rock',
  'alternative/indie rock',
  'experimental rock',
  'pop/rock',
  'punk',
]);
assert.strictEqual(chain?.self.wikidata, '', 'its links were read and none is Wikidata');
assert.strictEqual(chain?.group?.id, RG, 'the album, not the compilation after it');
assert.strictEqual(chain?.group?.wikidata, null, "a recording's answer has no links for its album");
assert.deepStrictEqual(chain?.group?.genres, [], "a recording's answer has no genres for its album");
assert.strictEqual(chain?.artist?.id, ART);
assert.strictEqual(chain?.artist?.genres[0], 'alternative rock');
assert.strictEqual(chain?.artist?.wikidata, null, "a recording's answer has no links for its artist");
const recording = obj(fixture('mb-recording.json'));
assert.strictEqual(
  readChain('recording', { ...recording, releases: list(recording.releases).reverse() })?.group?.id,
  RG,
  'a plain album is read even when a compilation comes first',
);
assert.strictEqual(
  readChain('recording', { ...recording, releases: [] })?.group,
  null,
  'a recording on no release has no album',
);
const withWikidata = {
  ...recording,
  relations: [{ type: 'wikidata', url: { resource: 'https://www.wikidata.org/wiki/Q42' } }],
};
assert.strictEqual(readChain('recording', withWikidata)?.self.wikidata, 'Q42', "a recording's own Wikidata link");
for (const odd of [
  'https://example.com/wiki/Q42',
  'https://www.wikidata.org/wiki/Q42/../x',
  'https://www.wikidata.org/wiki/P42',
])
  assert.strictEqual(
    readChain('recording', { ...recording, relations: [{ type: 'wikidata', url: { resource: odd } }] })?.self.wikidata,
    '',
    `not a Wikidata item: ${odd}`,
  );

// the work a recording is a recording of, which is where the song's own Wikidata link is
const WORK = '6f053f22-a4e5-3115-a0a9-d3a3dcd94111';
const OTHER_WORK = '5f4a3e1b-6a29-3d7b-9a8e-0a3d5b3c7e11';
const performance = (id: string) => ({ type: 'performance', 'target-type': 'work', work: { id, title: 'A song' } });
assert.strictEqual(chain?.work, WORK, 'the work the song is a recording of');
assert.strictEqual(matchOf(fixture('mb-recording.json'), 'work'), WORK, 'a recording answer names its work');
assert.strictEqual(
  readChain('recording', { ...recording, relations: list(recording.relations).slice(0, 1) })?.work,
  '',
  'a recording with no work has none',
);
assert.strictEqual(
  readChain('recording', { ...recording, relations: [performance(WORK), performance(OTHER_WORK)] })?.work,
  WORK,
  'the first of its works',
);
assert.strictEqual(
  readChain('recording', { ...recording, relations: [performance('../artist/x?inc='), performance(OTHER_WORK)] })?.work,
  OTHER_WORK,
  'an id that is not an id never reaches a request',
);
assert.strictEqual(
  readEntity(fixture('mb-work.json'))?.wikidata,
  '',
  "a work's links were read and none is Wikidata's",
);
assert.strictEqual(
  readEntity(fixture('mb-work-wikidata.json'))?.wikidata,
  'Q1750699',
  "a work's own Wikidata link, among the other sites it is linked to",
);

const album = readChain('release', fixture('mb-release.json'));
assert.deepStrictEqual(album?.self.genres, [], 'this release has none of its own');
assert.strictEqual(album?.group?.id, RG);
assert.strictEqual(album?.group?.genres[0], 'alternative rock', "an album's answer carries its group's genres");
assert.strictEqual(album?.group?.wikidata, 'Q223295', "an album's answer carries its group's links");
assert.strictEqual(album?.artist?.id, ART);
const who = readChain('artist', fixture('mb-artist.json'));
assert.strictEqual(who?.self.wikidata, 'Q44190');
assert.deepStrictEqual([who?.group, who?.artist], [null, null], 'an artist belongs to nothing');
assert.deepStrictEqual([album?.work, who?.work], ['', ''], 'only a recording is a recording of a work');
assert.strictEqual(readEntity(fixture('mb-release-group.json'))?.wikidata, 'Q223295', 'a group asked for by itself');

const votes = readEntity({
  id: RG,
  genres: [
    { name: ' Rock ', count: 2 },
    { name: 'ROCK', count: 5 },
    { name: 'pop', count: 0 },
    { name: 'jazz', count: -3 },
    { name: 'x'.repeat(41), count: 9 },
    { name: '', count: 4 },
    { name: 'soul' },
    { name: 7, count: 8 },
    'folk',
    null,
    { name: 'Dub', count: 3 },
  ],
  tags: 'not a list',
});
assert.deepStrictEqual(votes?.genres, ['rock', 'dub'], 'lower case, most voted first, once, and only the backed ones');
assert.deepStrictEqual(votes?.tags, []);

// the genres of the first thing that has any, and that thing's tags that aren't genres
const thing = (genres: string[], tags: string[]): Entity => ({ id: '', genres, tags, wikidata: '' });
assert.deepStrictEqual(
  genresAndMoods([chain?.self ?? null, chain?.group ?? null, chain?.artist ?? null]),
  {
    genres: ['alternative rock', 'rock', 'indie rock', 'experimental rock', 'punk'],
    moodTags: ['alt rock', 'alternative pop/rock', 'alternative/indie rock', 'pop/rock'],
  },
  'the song first, and its mood tags leave out its genres',
);
assert.deepStrictEqual(
  genresAndMoods([thing([], ['a']), thing(['x', 'y'], ['y', 'z']), thing(['w'], ['v'])]),
  { genres: ['x', 'y'], moodTags: ['z'] },
  'the next that has genres, with its own tags',
);
assert.deepStrictEqual(genresAndMoods([null, thing([], []), thing(['w'], ['v'])]), { genres: ['w'], moodTags: ['v'] });
assert.deepStrictEqual(genresAndMoods([thing([], ['m']), thing([], ['n'])]), { genres: [], moodTags: ['m'] });
assert.deepStrictEqual(genresAndMoods([null, thing([], [])]), { genres: [], moodTags: [] });
assert.deepStrictEqual(genresAndMoods([]), { genres: [], moodTags: [] });
const many = Array.from({ length: 12 }, (_, n) => `t${n}`);
assert.deepStrictEqual(
  genresAndMoods([
    thing(
      many,
      many.map(t => `m${t}`),
    ),
  ]),
  {
    genres: many.slice(0, 8),
    moodTags: many.slice(0, 8).map(t => `m${t}`),
  },
);

// Wikipedia
assert.strictEqual(readWikipediaTitle(fixture('wikidata-album.json'), 'Q223295'), 'In Rainbows');
assert.strictEqual(readWikipediaTitle(fixture('wikidata-album.json'), 'Q1'), '', 'another item');
assert.strictEqual(readWikipediaTitle({ entities: { Q1: { id: 'Q1', missing: '' } } }, 'Q1'), '', 'no page in English');
const summary = fixture('wikipedia-album.json');
assert.deepStrictEqual(readSummary(summary), {
  about:
    'In Rainbows is an album by the English band Radiohead, first released in 2007. It was offered for download at a price the buyer chose before it came out on CD and vinyl. Its songs were written and played over several years.',
  aboutUrl: 'https://en.wikipedia.org/wiki/In_Rainbows',
});
assert.strictEqual(
  readSummary(fixture('wikipedia-disambiguation.json')),
  null,
  'a disambiguation page is not a background',
);
assert.strictEqual(readSummary(fixture('wikipedia-missing.json')), null, 'a missing page');
const page = obj(summary);
const at = (desktop: unknown) => ({ ...page, content_urls: { desktop } });
for (const bad of [
  { ...page, extract: '   ' },
  { ...page, extract: 7 },
  { ...page, type: 'no-extract' },
  { ...page, content_urls: undefined },
  at({ page: 'https://example.com/wiki/In_Rainbows' }),
  at({ page: 'http://en.wikipedia.org/wiki/In_Rainbows' }),
  at({ page: 'https://en.wikipedia.org.example.com/wiki/In_Rainbows' }),
  at({ page: 'javascript:alert(1)' }),
  at({ page: 42 }),
  at(null),
])
  assert.strictEqual(readSummary(bad), null, 'a summary with no page on English Wikipedia is not a background');
assert.strictEqual(readSummary({ ...page, extract: 'One\n\n two   spaces.' })?.about, 'One two spaces.', 'one line');
const sentences = Array.from({ length: 40 }, (_, n) => `Sentence number ${n} says something.`).join(' ');
const cut = readSummary({ ...page, extract: sentences })?.about ?? '';
assert(cut.length <= 600 && cut.length > 500, `a long background is cut near 600, not at ${cut.length}`);
assert(cut.endsWith('something.') && sentences.startsWith(cut), 'at the end of a sentence');
const unbroken = readSummary({ ...page, extract: 'word '.repeat(300) })?.about ?? '';
assert(unbroken.length <= 601 && unbroken.endsWith('word…'), 'with no sentence to cut at, at a word with …');

// the lyrics
assert.strictEqual(
  readLyrics(fixture('lrclib-found.json')),
  'An invented first line\nAn invented second line\n\nAn invented chorus line\nAn invented last line',
);
assert.strictEqual(readLyrics(fixture('lrclib-instrumental.json')), '', 'an instrumental has none');
assert.strictEqual(readLyrics(fixture('lrclib-notfound.json')), '', 'not found');
assert.strictEqual(readLyrics({ plainLyrics: null, instrumental: false }), '');
assert.strictEqual(
  readLyrics({ plainLyrics: 'words', instrumental: true }),
  '',
  'an instrumental has none even with words',
);
assert.strictEqual(readLyrics({ plainLyrics: 'a\r\nb\rc ' }), 'a\nb\nc', 'one kind of line end');
const lines = readLyrics({ plainLyrics: 'a line of words\n'.repeat(2000) });
assert(lines.length <= 6000 && lines.length > 5900 && lines.endsWith('words'), 'cut at the end of a line');
assert.strictEqual(readLyrics({ plainLyrics: 'x'.repeat(7000) }).length, 6000, 'a line with no end is cut');

// whatever else comes, nothing is read and nothing throws
for (const odd of [
  undefined,
  null,
  0,
  7,
  'text',
  true,
  [],
  [[]],
  {},
  { relations: 'x' },
  { relations: [null, 3, 'x', []] },
]) {
  assert.strictEqual(matchOf(odd, 'recording'), '');
  assert.strictEqual(readWikipediaTitle(odd, 'Q1'), '');
  assert.strictEqual(readSummary(odd), null);
  assert.strictEqual(readLyrics(odd), '');
  for (const kind of ['recording', 'release'] as const) {
    const read = readChain(kind, odd);
    assert(
      read === null || (!read.self.genres.length && read.group === null && read.artist === null && !read.work),
      'nothing in it',
    );
  }
}
console.log('songSources: ok');

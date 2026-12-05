// The song lookup (src/host/songLookup.ts) against a stand-in for the web that serves the saved answers
// (tests/fixtures/songs) by address and writes down every request, with no window and no network.
// A song is found on MusicBrainz by its Spotify link, then by the ids the answers give, and every request has the app's
// name and version and nothing else: the share tag on a link never goes out. Its genres come from the song, else its
// album, else its artist, and its mood tags are the tags that aren't genres. The background is the first Wikipedia page
// that is an article, so a disambiguation page goes on to the next. A link MusicBrainz doesn't know asks no more of it and
// none of Wikipedia, but the lyrics still come. LRCLIB is asked again without the album after a 404 and not after any other
// answer. A link that isn't a song, album or artist makes no request. A source that is down, slow, stalls after its headers,
// or answers with errors or the wrong shape gives its part empty, and the others still come. MusicBrainz is asked a
// second apart at most, across lookups running at once, so that check runs last: the queue it fills is the app's.
import assert from 'node:assert';
import { type Deps, lookupSong } from '../src/host/songLookup.ts';
import type { SongFound } from '../src/shared/ops.ts';
import { fixture, obj } from './support/songFixtures.ts';

type Reply = { status: number; body: unknown };
type Seen = { url: string; headers: Record<string, string>; at: number; signal: AbortSignal };
type Routes = Record<string, Reply>;
const ok = (body: unknown): Reply => ({ status: 200, body });
const no = (status: number, body: unknown): Reply => ({ status, body });

const TRACK = 'https://open.spotify.com/track/4wajJ1o7jWIg62YqpkHC7S';
const ALBUM = 'https://open.spotify.com/album/7eyQXxuf2nGj9d2367Gi5f';
const ARTIST = 'https://open.spotify.com/artist/4Z8W4fKeB5YxbusRsdQVPb';
const REC = 'f74b48a6-5a60-4b5a-864d-3ecb7e983c31';
const REL = '1a33443c-3fff-450f-8298-efbc65659d32';
const RG = '6e335887-60ba-38f0-95af-fae7774336bf';
const ART = 'a74b1b7f-71a5-4011-9441-d0b5e4122711';
const AGENT = { 'User-Agent': 'Fenmyr/9.9.9 ( https://github.com/chiangs/fenmyr )' };

// the addresses the lookup is meant to ask for, written out in full
const MB = 'https://musicbrainz.org/ws/2';
const link = (spotify: string) =>
  `${MB}/url?resource=${encodeURIComponent(spotify)}&inc=recording-rels+release-rels+artist-rels&fmt=json`;
const recording = `${MB}/recording/${REC}?inc=genres+tags+url-rels+artists+releases+release-groups&fmt=json`;
const release = `${MB}/release/${REL}?inc=genres+tags+url-rels+artists+release-groups+release-group-level-rels&fmt=json`;
const group = `${MB}/release-group/${RG}?inc=genres+tags+url-rels&fmt=json`;
const artist = `${MB}/artist/${ART}?inc=genres+tags+url-rels&fmt=json`;
const wikidata = (item: string) =>
  `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${item}&props=sitelinks&sitefilter=enwiki&format=json`;
const page = (title: string) => `https://en.wikipedia.org/api/rest_v1/page/summary/${title}`;
const lyricsAt = 'https://lrclib.net/api/get?artist_name=Radiohead&track_name=Weird%20Fishes%2F%20Arpeggi';
const withAlbum = `${lyricsAt}&album_name=In%20Rainbows&duration=318`;
const noAlbum = `${lyricsAt}&duration=318`;

const NOTHING: SongFound = { genres: [], moodTags: [], about: '', aboutUrl: '', lyrics: '' };
const LYRICS = 'An invented first line\nAn invented second line\n\nAn invented chorus line\nAn invented last line';
const IN_RAINBOWS =
  'In Rainbows is an album by the English band Radiohead, first released in 2007. It was offered for download at a price the buyer chose before it came out on CD and vinyl. Its songs were written and played over several years.';
const hostOf = (urls: string[], host: string) => urls.filter(u => new URL(u).hostname === host);

// an answer made from a saved one: Wikidata naming another page, and a Wikipedia article about the artist
const wikidataFor = (title: string) =>
  ok({ entities: { Q44190: { id: 'Q44190', sitelinks: { enwiki: { site: 'enwiki', title } } } } });
const radiohead = ok({
  type: 'standard',
  title: 'Radiohead',
  extract: 'Radiohead are an English band.',
  content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Radiohead' } },
});

// serves the routes, answers anything else with a 404, and notes each request
function sources(routes: Routes) {
  const seen: Seen[] = [];
  const send: NonNullable<Deps['send']> = async (url, init) => {
    seen.push({ url, headers: init.headers, at: performance.now(), signal: init.signal });
    const reply = routes[url] ?? no(404, { error: 'Not Found' });
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  return { seen, send };
}

type Args = { url: string; title?: string; by?: string; album?: string; seconds?: number };
async function look(args: Args, routes: Routes, deps: Deps = {}) {
  const world = sources(routes),
    song = { title: 'Weird Fishes/ Arpeggi', by: 'Radiohead', album: 'In Rainbows', seconds: 318, ...args },
    found = await lookupSong(song, '9.9.9', { send: world.send, gap: 0, ...deps });
  return { found, seen: world.seen, urls: world.seen.map(r => r.url) };
}

const rec = obj(fixture('mb-recording.json'));
const grp = obj(fixture('mb-release-group.json'));
const track: Routes = {
  [link(TRACK)]: ok(fixture('mb-url-track.json')),
  [recording]: ok(rec),
  [group]: ok(grp),
  [wikidata('Q223295')]: ok(fixture('wikidata-album.json')),
  [page('In_Rainbows')]: ok(fixture('wikipedia-album.json')),
  [withAlbum]: ok(fixture('lrclib-found.json')),
};
const album: Routes = {
  [link(ALBUM)]: ok(fixture('mb-url-album.json')),
  [release]: ok(fixture('mb-release.json')),
  [wikidata('Q223295')]: wikidataFor('Hurt'),
  [page('Hurt')]: ok(fixture('wikipedia-disambiguation.json')),
  [artist]: ok(fixture('mb-artist.json')),
  [wikidata('Q44190')]: wikidataFor('Radiohead'),
  [page('Radiohead')]: radiohead,
};

// a song: found by its link, then by the ids; the link is sent plain, and nothing else goes out
const full = await look({ url: `${TRACK}?si=a1b2c3d4e5f6` }, track);
assert.deepStrictEqual(full.found, {
  genres: ['alternative rock', 'rock', 'indie rock', 'experimental rock', 'punk'],
  moodTags: ['alt rock', 'alternative pop/rock', 'alternative/indie rock', 'pop/rock'],
  about: IN_RAINBOWS,
  aboutUrl: 'https://en.wikipedia.org/wiki/In_Rainbows',
  lyrics: LYRICS,
});
assert.deepStrictEqual(
  hostOf(full.urls, 'musicbrainz.org'),
  [link(TRACK), recording, group],
  'by the link, then the ids',
);
assert.deepStrictEqual(
  [...full.urls].sort(),
  Object.keys(track).sort(),
  'every request is one the lookup means to make: no share tag, no other address',
);
for (const r of full.seen) assert.deepStrictEqual(r.headers, AGENT, `only the app's name and version: ${r.url}`);
assert(!full.found.moodTags.some(tag => full.found.genres.includes(tag)), 'a mood tag is never a genre');

// genres: the song's, else its album's, else its artist's, and the mood tags are those of the same one
const noSongGenres = await look({ url: TRACK }, { ...track, [recording]: ok({ ...rec, genres: [], tags: [] }) });
assert.deepStrictEqual(
  [noSongGenres.found.genres, noSongGenres.found.moodTags],
  [
    ['alternative rock', 'rock', 'art rock', 'electronic', 'indie rock', 'alternative pop', 'art pop', 'dream pop'],
    ['alt rock', 'alternative/indie rock'],
  ],
  "a song with no genres has its album's",
);
const noAlbumGenres = await look(
  { url: TRACK },
  {
    ...track,
    [recording]: ok({ ...rec, genres: [], tags: [] }),
    [group]: ok({ ...grp, genres: [], tags: [] }),
  },
);
assert.deepStrictEqual(
  [noAlbumGenres.found.genres, noAlbumGenres.found.moodTags],
  [
    [
      'alternative rock',
      'art rock',
      'rock',
      'electronic',
      'experimental rock',
      'indie rock',
      'art pop',
      'experimental',
    ],
    ['british'],
  ],
  "with none on the album either, its artist's, already in the song's answer",
);
assert(
  !hostOf(noAlbumGenres.urls, 'musicbrainz.org').includes(artist),
  'the artist is asked for only to find a background',
);

// the background: an album's group carries its links, so only a page that isn't an article sends the lookup on to the artist
const article = await look({ url: ALBUM }, album);
assert.strictEqual(article.found.about, 'Radiohead are an English band.', 'not the disambiguation page before it');
assert.strictEqual(article.found.aboutUrl, 'https://en.wikipedia.org/wiki/Radiohead');
assert.deepStrictEqual(article.found.genres.slice(0, 2), ['alternative rock', 'rock'], "an album's group's genres");
assert.deepStrictEqual(
  hostOf(article.urls, 'musicbrainz.org'),
  [link(ALBUM), release, artist],
  'an album answer carries its group, so only the artist is asked for',
);
assert.deepStrictEqual(hostOf(article.urls, 'lrclib.net'), [], 'an album has no lyrics to look for');
const noArticle = await look({ url: ALBUM }, { ...album, [artist]: no(503, fixture('mb-busy.json')) });
assert.strictEqual(noArticle.found.about, '', 'a disambiguation page is not used when nothing better is found');
assert.strictEqual(noArticle.found.aboutUrl, '');
assert(!JSON.stringify(noArticle.found).includes('may refer to'), 'none of its words');

// an artist: its own genres and background, and no lyrics
const who = await look({ url: ARTIST }, { ...album, [link(ARTIST)]: ok(fixture('mb-url-artist.json')) });
assert.strictEqual(who.found.genres[0], 'alternative rock');
assert.strictEqual(who.found.about, 'Radiohead are an English band.');
assert.deepStrictEqual(hostOf(who.urls, 'musicbrainz.org'), [link(ARTIST), artist]);
assert.deepStrictEqual(hostOf(who.urls, 'lrclib.net'), []);

// a link MusicBrainz doesn't know: no more of it, no Wikipedia, and the lyrics still come
const unknown = await look({ url: TRACK }, { ...track, [link(TRACK)]: no(404, fixture('mb-url-unknown.json')) });
assert.deepStrictEqual(unknown.found, { ...NOTHING, lyrics: LYRICS });
assert.deepStrictEqual(hostOf(unknown.urls, 'musicbrainz.org'), [link(TRACK)]);
assert.deepStrictEqual(hostOf(unknown.urls, 'www.wikidata.org'), []);
assert.deepStrictEqual(hostOf(unknown.urls, 'en.wikipedia.org'), []);

// the lyrics: tried again without the album after a 404, and not after any other answer
const missing = no(404, fixture('lrclib-notfound.json'));
const lyricsOnly = (routes: Routes) => ({ [link(TRACK)]: no(404, {}), ...routes });
const retried = await look(
  { url: TRACK },
  lyricsOnly({ [withAlbum]: missing, [noAlbum]: ok(fixture('lrclib-found.json')) }),
);
assert.strictEqual(retried.found.lyrics, LYRICS, 'found once the album is left out');
assert.deepStrictEqual(hostOf(retried.urls, 'lrclib.net'), [withAlbum, noAlbum]);
const first = await look({ url: TRACK }, lyricsOnly({ [withAlbum]: ok(fixture('lrclib-found.json')) }));
assert.deepStrictEqual(hostOf(first.urls, 'lrclib.net'), [withAlbum], 'no second request when the first has them');
const none = await look({ url: TRACK }, lyricsOnly({ [withAlbum]: missing, [noAlbum]: missing }));
assert.strictEqual(none.found.lyrics, '');
const noName = await look({ url: TRACK, album: '' }, lyricsOnly({ [noAlbum]: missing }));
assert.deepStrictEqual(hostOf(noName.urls, 'lrclib.net'), [noAlbum], 'a song with no album is asked for once');
const down = await look(
  { url: TRACK },
  lyricsOnly({ [withAlbum]: no(503, { statusCode: 503 }), [noAlbum]: ok(fixture('lrclib-found.json')) }),
);
assert.deepStrictEqual(hostOf(down.urls, 'lrclib.net'), [withAlbum], 'an error that is not a 404 is not tried again');
assert.strictEqual(down.found.lyrics, '');
const quiet = await look({ url: TRACK }, lyricsOnly({ [withAlbum]: ok(fixture('lrclib-instrumental.json')) }));
assert.strictEqual(quiet.found.lyrics, '', 'an instrumental has no lyrics');
const noLength = await look({ url: TRACK, seconds: 7200 }, lyricsOnly({}));
assert.deepStrictEqual(
  hostOf(noLength.urls, 'lrclib.net'),
  [`${lyricsAt}&album_name=In%20Rainbows`, lyricsAt],
  'no length LRCLIB would refuse',
);
for (const unnamed of [{ title: '' }, { by: '  ' }]) {
  const nameless = await look({ url: TRACK, ...unnamed }, lyricsOnly({}));
  assert.deepStrictEqual(hostOf(nameless.urls, 'lrclib.net'), [], 'with no title or no artist there is nothing to ask');
}

// a link that isn't a song, album or artist on Spotify makes no request
for (const other of [
  'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
  'https://open.spotify.com/episode/0Q86acNRm6V9GYx55SXKwf',
  'https://open.spotify.com/show/4rOoJ6Egrf8K2IrywzwOMk',
  'https://example.com/track/4wajJ1o7jWIg62YqpkHC7S',
  'http://open.spotify.com/track/4wajJ1o7jWIg62YqpkHC7S',
  'not a link',
  '',
]) {
  const elsewhere = await look({ url: other }, track);
  assert.deepStrictEqual(elsewhere.found, NOTHING, `nothing for ${other || 'no link'}`);
  assert.strictEqual(elsewhere.seen.length, 0, `no request for ${other || 'no link'}`);
}

// a source that is down or odd gives its part empty and never throws, and the others still come
const everything = (reply: Reply): Routes =>
  Object.fromEntries([...Object.keys(track), withAlbum, noAlbum].map(url => [url, reply]));
for (const [what, reply] of [
  ['busy', no(503, fixture('mb-busy.json'))],
  ['not found', no(404, { error: 'Not Found' })],
  [
    'an error answer with a 200',
    ok({ error: 'The MusicBrainz web server is currently busy. Please try again later.' }),
  ],
  ['null', ok(null)],
  ['a list', ok([])],
  ['a number', ok(7)],
  ['a word', ok('text')],
] as const)
  assert.deepStrictEqual(
    (await look({ url: TRACK }, everything(reply))).found,
    NOTHING,
    `every source answers ${what}`,
  );
const html = async () => new Response('<html>oops</html>', { status: 200 });
for (const send of [
  html,
  async () => {
    throw new TypeError('fetch failed');
  },
  () => {
    throw new Error('offline');
  },
])
  assert.deepStrictEqual(
    await lookupSong({ url: TRACK, title: 'x', by: 'y' }, '9.9.9', { send, gap: 0 }),
    NOTHING,
    'a source that is offline, or sends a page, gives nothing',
  );
const lyricsDown = await look({ url: TRACK }, { ...track, [withAlbum]: no(500, {}), [noAlbum]: no(500, {}) });
assert.deepStrictEqual(
  lyricsDown.found,
  { ...full.found, lyrics: '' },
  'with LRCLIB down, MusicBrainz and Wikipedia still come',
);
const musicDown = await look({ url: TRACK }, { ...track, [link(TRACK)]: no(503, fixture('mb-busy.json')) });
assert.deepStrictEqual(musicDown.found, { ...NOTHING, lyrics: LYRICS }, 'with MusicBrainz busy, the lyrics still come');
const wikiDown = await look(
  { url: TRACK },
  { ...track, [wikidata('Q223295')]: no(500, {}), [artist]: ok(fixture('mb-artist.json')) },
);
assert.deepStrictEqual(
  [wikiDown.found.genres, wikiDown.found.about, wikiDown.found.lyrics],
  [full.found.genres, '', LYRICS],
  'with Wikipedia down, the rest still comes',
);

// a source that never answers ends at the time limit, and so does one that sends its headers and then stalls
// a request that goes past its limit would leave the test waiting for ever, so it is failed after five seconds instead
async function guard<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('a request went past its time limit')), 5000);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
const stalls: NonNullable<Deps['send']> = (_url, init) =>
  new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
const stalled: NonNullable<Deps['send']> = async (_url, init) =>
  new Response(
    new ReadableStream({
      start: stream => init.signal.addEventListener('abort', () => stream.error(init.signal.reason)),
    }),
    { status: 200 },
  );
for (const send of [stalls, stalled]) {
  const seen: AbortSignal[] = [],
    watching: NonNullable<Deps['send']> = (url, init) => {
      seen.push(init.signal);
      return send(url, init);
    },
    before = performance.now();
  const result = await guard(
    lookupSong({ url: TRACK, title: 'x', by: 'y' }, '9.9.9', { send: watching, gap: 0, timeout: 0.05 }),
  );
  assert.deepStrictEqual(result, NOTHING, 'nothing from a source that never finishes');
  assert(seen.length >= 2 && seen.every(s => s.aborted), 'each request was ended at the limit');
  assert(performance.now() - before < 2000, 'and not long after it');
}

// MusicBrainz asks for a second between requests, from everyone: two lookups at once share the queue (last, because the
// queue it fills is the app's, and a lookup after it would wait its turn)
const shared = sources({ ...album, [link(ARTIST)]: ok(fixture('mb-url-artist.json')) });
await Promise.all([ARTIST, ARTIST].map(url => lookupSong({ url, title: '', by: '' }, '9.9.9', { send: shared.send })));
const times = shared.seen.filter(r => new URL(r.url).hostname === 'musicbrainz.org').map(r => r.at);
assert.strictEqual(times.length, 4, 'a link and an artist, twice');
for (let n = 1; n < times.length; n++)
  assert(
    (times[n] ?? 0) - (times[n - 1] ?? 0) >= 1000,
    `MusicBrainz request ${n + 1} came ${(times[n] ?? 0) - (times[n - 1] ?? 0)} ms after the one before`,
  );
console.log('songLookup: ok');

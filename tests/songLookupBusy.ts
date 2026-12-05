// The song lookup's request asked again (tests/songLookup.ts has the rest), against the stand-in for the web of
// tests/support/songWeb.ts. MusicBrainz answers 503 when it is busy and is asked once more then, whichever request it is,
// and the second answer is the one used: a second 503 gives an empty part. No other answer, such as a 404 or a 500, is
// asked again, and nor is any other source. The request asked again waits its turn: a second after the busy one.
import assert from 'node:assert';
import { lookupSong } from '../src/host/songLookup.ts';
import { fixture } from './support/songFixtures.ts';
import {
  ARTIST,
  artist,
  hostOf,
  LYRICS,
  link,
  look,
  NOTHING,
  no,
  ok,
  rec,
  recording,
  sources,
  TRACK,
  track,
  wikidata,
  withAlbum,
  work,
} from './support/songWeb.ts';

const full = await look({ url: TRACK }, track);
// MusicBrainz is asked once more after a 503, whichever request it is, and its answer then is the one used; a second 503
// is an empty part, and another status or another source is not asked again
const busy = no(503, fixture('mb-busy.json'));
for (const [what, route, reply] of [
  ['the link', link(TRACK), ok(fixture('mb-url-track.json'))],
  ['the song', recording, ok(rec)],
  ['its work', work, ok(fixture('mb-work.json'))],
] as const) {
  const again = await look({ url: TRACK }, { ...track, [route]: [busy, reply] });
  assert.deepStrictEqual(again.found, full.found, `busy once on ${what}: the same answer`);
  assert.deepStrictEqual(
    hostOf(again.urls, 'musicbrainz.org'),
    hostOf(full.urls, 'musicbrainz.org').flatMap(url => (url === route ? [url, url] : [url])),
    `${what} is asked twice and nothing else more than once`,
  );
}
const stillBusy = await look(
  { url: TRACK },
  { ...track, [link(TRACK)]: [busy, busy, ok(fixture('mb-url-track.json'))] },
);
assert.deepStrictEqual(
  stillBusy.found,
  { ...NOTHING, lyrics: LYRICS },
  'busy twice: nothing from MusicBrainz, no more tries',
);
assert.deepStrictEqual(hostOf(stillBusy.urls, 'musicbrainz.org'), [link(TRACK), link(TRACK)]);
for (const status of [404, 429, 500, 502]) {
  const refused = await look(
    { url: TRACK },
    { ...track, [link(TRACK)]: [no(status, {}), ok(fixture('mb-url-track.json'))] },
  );
  assert.deepStrictEqual(refused.found, { ...NOTHING, lyrics: LYRICS }, `${status} is an answer, not a busy server`);
  assert.deepStrictEqual(hostOf(refused.urls, 'musicbrainz.org'), [link(TRACK)], `${status} is not asked again`);
}
const sources503 = await look(
  { url: TRACK },
  {
    ...track,
    [wikidata('Q223295')]: [no(503, {}), ok(fixture('wikidata-album.json'))],
    [withAlbum]: [no(503, {}), ok(fixture('lrclib-found.json'))],
  },
);
assert.deepStrictEqual(
  hostOf(sources503.urls, 'www.wikidata.org'),
  [wikidata('Q223295')],
  'Wikidata is not asked again',
);
assert.deepStrictEqual(hostOf(sources503.urls, 'lrclib.net'), [withAlbum], 'nor is LRCLIB');
assert.deepStrictEqual([sources503.found.about, sources503.found.lyrics], ['', ''], 'their parts are empty');

// the request asked again takes its turn in the queue like any other: a gap after the busy one
const gap = 300;
const retried503 = sources({
  [link(ARTIST)]: [busy, ok(fixture('mb-url-artist.json'))],
  [artist]: ok(fixture('mb-artist.json')),
});
await lookupSong({ url: ARTIST, title: '', by: '' }, '9.9.9', { send: retried503.send, gap });
const mbTimes = retried503.seen.filter(r => new URL(r.url).hostname === 'musicbrainz.org').map(r => r.at);
assert.strictEqual(mbTimes.length, 3, 'the link twice, then the artist');
for (let n = 1; n < mbTimes.length; n++)
  assert(
    (mbTimes[n] ?? 0) - (mbTimes[n - 1] ?? 0) >= gap - 50,
    `MusicBrainz request ${n + 1} came ${(mbTimes[n] ?? 0) - (mbTimes[n - 1] ?? 0)} ms after the one before, not the ${gap} asked for`,
  );

console.log('songLookupBusy: ok');

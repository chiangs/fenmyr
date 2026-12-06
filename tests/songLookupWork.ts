// The song lookup's background from the song's own page (tests/songLookup.ts has the rest), against the stand-in for the
// web of tests/support/songWeb.ts. A recording of a work is asked for that work, first, and its Wikidata link gives the
// song's own Wikipedia page before its album's or artist's. A page found asks for nothing after it, so the album is asked
// for only when the song has no genres of its own. A work with no link, with a page that isn't an article, that isn't
// found, or a song that is a recording of no work goes on to the song's own link, then the album, as before.
import assert from 'node:assert';
import { fixture, list, obj } from './support/songFixtures.ts';
import {
  group,
  hostOf,
  IN_RAINBOWS,
  link,
  look,
  no,
  ok,
  page,
  type Routes,
  radiohead,
  rec,
  recording,
  TRACK,
  track,
  wikidata,
  wikidataFor,
  work,
} from './support/songWeb.ts';

const full = await look({ url: TRACK }, track);
// the song's own page, from its work, before its album's: and a page found asks for nothing after it. The Wikidata item
// and the article are invented, and this work's real answer has no link, so one is added in the shape another work's
// answer has (tests/fixtures/songs/mb-work-wikidata.json)
const ITEM = 'Q1000042';
const THE_SONG =
  'Weird Fishes/Arpeggi is a song by the English band Radiohead. Its guitar lines were written over several evenings and played together in one room.';
const SONG_PAGE = 'https://en.wikipedia.org/wiki/Weird_Fishes/Arpeggi';
const songPage = page('Weird_Fishes%2FArpeggi');
const workAnswer = obj(fixture('mb-work.json'));
const workLinked = (item: string) =>
  ok({
    ...workAnswer,
    relations: [
      ...list(workAnswer.relations),
      { type: 'wikidata', url: { resource: `https://www.wikidata.org/wiki/${item}` } },
    ],
  });
const ownPage: Routes = {
  ...track,
  [work]: workLinked(ITEM),
  [wikidata(ITEM)]: wikidataFor('Weird Fishes/Arpeggi', ITEM),
  [songPage]: ok({
    type: 'standard',
    title: 'Weird Fishes/Arpeggi',
    extract: THE_SONG,
    content_urls: { desktop: { page: SONG_PAGE } },
  }),
};
const ofItsOwn = await look({ url: TRACK }, ownPage);
assert.strictEqual(ofItsOwn.found.about, THE_SONG, "its work's page, not its album's");
assert.strictEqual(ofItsOwn.found.aboutUrl, SONG_PAGE);
assert.deepStrictEqual(ofItsOwn.found.genres, full.found.genres, 'the genres are still its own');
assert.deepStrictEqual(
  [
    hostOf(ofItsOwn.urls, 'musicbrainz.org'),
    hostOf(ofItsOwn.urls, 'www.wikidata.org'),
    hostOf(ofItsOwn.urls, 'en.wikipedia.org'),
  ],
  [[link(TRACK), recording, work], [wikidata(ITEM)], [songPage]],
  'nothing after the work: not its album, its artist or another page',
);
const noGenres = await look({ url: TRACK }, { ...ownPage, [recording]: ok({ ...rec, genres: [], tags: [] }) });
assert.strictEqual(noGenres.found.about, THE_SONG);
assert.deepStrictEqual(
  hostOf(noGenres.urls, 'musicbrainz.org'),
  [link(TRACK), recording, work, group],
  'its album is asked for only for the genres it has none of',
);
assert.deepStrictEqual(hostOf(noGenres.urls, 'en.wikipedia.org'), [songPage], 'and not for another page');

// a work with no link, with a page that isn't an article, with no answer, or no work at all: on to what was there before
const withLink = (item: string) =>
  ok({
    ...rec,
    relations: [
      ...list(rec.relations),
      { type: 'wikidata', url: { resource: `https://www.wikidata.org/wiki/${item}` } },
    ],
  });
const ownLink = await look(
  { url: TRACK },
  {
    ...track,
    [recording]: withLink('Q44190'),
    [wikidata('Q44190')]: wikidataFor('Radiohead'),
    [page('Radiohead')]: radiohead,
  },
);
assert.strictEqual(ownLink.found.about, 'Radiohead are an English band.', "no link on the work: the song's own");
assert.deepStrictEqual(hostOf(ownLink.urls, 'musicbrainz.org'), [link(TRACK), recording, work], 'and not its album');
const notAnArticle = await look(
  { url: TRACK },
  { ...ownPage, [songPage]: ok(fixture('wikipedia-disambiguation.json')) },
);
assert.strictEqual(notAnArticle.found.about, IN_RAINBOWS, "a work's page that isn't an article: the album's");
const workDown = await look({ url: TRACK }, { ...track, [work]: no(404, { error: 'Not Found' }) });
assert.strictEqual(workDown.found.about, IN_RAINBOWS, 'a work that is not found: the album, and no second try');
assert.deepStrictEqual(hostOf(workDown.urls, 'musicbrainz.org'), [link(TRACK), recording, work, group]);
const noWork = await look(
  { url: TRACK },
  { ...ownPage, [recording]: ok({ ...rec, relations: list(rec.relations).slice(0, 1) }) },
);
assert.strictEqual(noWork.found.about, IN_RAINBOWS, 'a song that is a recording of no work: the album, as before');
assert.deepStrictEqual(
  hostOf(noWork.urls, 'musicbrainz.org'),
  [link(TRACK), recording, group],
  'and no work is asked for',
);

console.log('songLookupWork: ok');

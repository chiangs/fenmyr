// The stand-in for the web of the song lookup tests (tests/songLookup*.ts): the addresses the lookup is meant to ask for,
// written out in full, the saved answers (tests/fixtures/songs) served at them, and `look`, which runs the lookup against
// them and writes down every request. Nothing here touches the network.
import { type Deps, lookupSong } from '../../src/host/songLookup.ts';
import type { SongFound } from '../../src/shared/ops.ts';
import { fixture, obj } from './songFixtures.ts';

export type Reply = { status: number; body: unknown };
type Seen = { url: string; headers: Record<string, string>; at: number; signal: AbortSignal };
// a list is the answers to the same address in turn, the last one for any after
export type Routes = Record<string, Reply | Reply[]>;
export const ok = (body: unknown): Reply => ({ status: 200, body });
export const no = (status: number, body: unknown): Reply => ({ status, body });

export const TRACK = 'https://open.spotify.com/track/4wajJ1o7jWIg62YqpkHC7S';
export const ALBUM = 'https://open.spotify.com/album/7eyQXxuf2nGj9d2367Gi5f';
export const ARTIST = 'https://open.spotify.com/artist/4Z8W4fKeB5YxbusRsdQVPb';
const REC = 'f74b48a6-5a60-4b5a-864d-3ecb7e983c31';
const REL = '1a33443c-3fff-450f-8298-efbc65659d32';
const RG = '6e335887-60ba-38f0-95af-fae7774336bf';
const WORK = '6f053f22-a4e5-3115-a0a9-d3a3dcd94111';
const ART = 'a74b1b7f-71a5-4011-9441-d0b5e4122711';
export const AGENT = { 'User-Agent': 'Fenmyr/9.9.9 ( https://github.com/chiangs/fenmyr )' };

// the addresses the lookup is meant to ask for, written out in full
const MB = 'https://musicbrainz.org/ws/2';
export const link = (spotify: string) =>
  `${MB}/url?resource=${encodeURIComponent(spotify)}&inc=recording-rels+release-rels+artist-rels&fmt=json`;
export const recording = `${MB}/recording/${REC}?inc=genres+tags+url-rels+artists+releases+release-groups+work-rels&fmt=json`;
export const work = `${MB}/work/${WORK}?inc=url-rels&fmt=json`;
export const release = `${MB}/release/${REL}?inc=genres+tags+url-rels+artists+release-groups+release-group-level-rels&fmt=json`;
export const group = `${MB}/release-group/${RG}?inc=genres+tags+url-rels&fmt=json`;
export const artist = `${MB}/artist/${ART}?inc=genres+tags+url-rels&fmt=json`;
export const wikidata = (item: string) =>
  `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${item}&props=sitelinks&sitefilter=enwiki&format=json`;
export const page = (title: string) => `https://en.wikipedia.org/api/rest_v1/page/summary/${title}`;
export const lyricsAt = 'https://lrclib.net/api/get?artist_name=Radiohead&track_name=Weird%20Fishes%2F%20Arpeggi';
export const withAlbum = `${lyricsAt}&album_name=In%20Rainbows&duration=318`;
export const noAlbum = `${lyricsAt}&duration=318`;

export const NOTHING: SongFound = { genres: [], moodTags: [], about: '', aboutUrl: '', lyrics: '' };
export const LYRICS =
  'An invented first line\nAn invented second line\n\nAn invented chorus line\nAn invented last line';
export const IN_RAINBOWS =
  'In Rainbows is an album by the English band Radiohead, first released in 2007. It was offered for download at a price the buyer chose before it came out on CD and vinyl. Its songs were written and played over several years.';
export const hostOf = (urls: string[], host: string) => urls.filter(u => new URL(u).hostname === host);

// an answer made from a saved one: Wikidata naming another page, and a Wikipedia article about the artist
export const wikidataFor = (title: string, item = 'Q44190') =>
  ok({ entities: { [item]: { id: item, sitelinks: { enwiki: { site: 'enwiki', title } } } } });
export const radiohead = ok({
  type: 'standard',
  title: 'Radiohead',
  extract: 'Radiohead are an English band.',
  content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Radiohead' } },
});

// serves the routes, answers anything else with a 404, and notes each request
export function sources(routes: Routes) {
  const seen: Seen[] = [];
  const send: NonNullable<Deps['send']> = async (url, init) => {
    const turn = seen.filter(r => r.url === url).length,
      route = routes[url],
      reply =
        (Array.isArray(route) ? route[Math.min(turn, route.length - 1)] : route) ?? no(404, { error: 'Not Found' });
    seen.push({ url, headers: init.headers, at: performance.now(), signal: init.signal });
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  return { seen, send };
}

export type Args = { url: string; title?: string; by?: string; album?: string; seconds?: number; lyrics?: true };
// asks for the lyrics unless a test says otherwise, since most of what is checked here is what is made of them
export async function look(args: Args, routes: Routes, deps: Deps = {}) {
  const world = sources(routes),
    song = {
      title: 'Weird Fishes/ Arpeggi',
      by: 'Radiohead',
      album: 'In Rainbows',
      seconds: 318,
      lyrics: true,
      ...args,
    },
    found = await lookupSong(song, '9.9.9', { send: world.send, gap: 0, ...deps });
  return { found, seen: world.seen, urls: world.seen.map(r => r.url) };
}

export const rec = obj(fixture('mb-recording.json'));
export const grp = obj(fixture('mb-release-group.json'));
export const track: Routes = {
  [link(TRACK)]: ok(fixture('mb-url-track.json')),
  [recording]: ok(rec),
  [work]: ok(fixture('mb-work.json')),
  [group]: ok(grp),
  [wikidata('Q223295')]: ok(fixture('wikidata-album.json')),
  [page('In_Rainbows')]: ok(fixture('wikipedia-album.json')),
  [withAlbum]: ok(fixture('lrclib-found.json')),
};
export const album: Routes = {
  [link(ALBUM)]: ok(fixture('mb-url-album.json')),
  [release]: ok(fixture('mb-release.json')),
  [wikidata('Q223295')]: wikidataFor('Hurt'),
  [page('Hurt')]: ok(fixture('wikipedia-disambiguation.json')),
  [artist]: ok(fixture('mb-artist.json')),
  [wikidata('Q44190')]: wikidataFor('Radiohead'),
  [page('Radiohead')]: radiohead,
};

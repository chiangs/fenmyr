// What the places a song is looked up say, read from their answers: MusicBrainz (found by the Spotify link), Wikidata and
// Wikipedia, and LRCLIB. An answer is whatever the other end sent, so each reader takes `unknown` and gives a typed value or
// nothing: a field of the wrong kind is skipped, and an answer of a shape the reader doesn't know gives nothing. Nothing
// here asks for anything (src/host/songLookup.ts does) and nothing throws.
import { isRecord } from './model.ts';

export type SpotifyKind = 'track' | 'album' | 'artist';
/** The kind of thing MusicBrainz holds that a Spotify link of each kind points at. */
export type MatchKind = 'recording' | 'release' | 'artist';
export type MbKind = MatchKind | 'release-group' | 'work';
export type SpotifyTarget = { kind: SpotifyKind; url: string };

/** One thing MusicBrainz knows. Genres and tags are in lower case, most voted first, with the ones nobody backed left out.
 *  `wikidata` is the item's number (Q223295), empty when its links were read and none is Wikidata's, and null when the
 *  answer didn't carry links at all, so they have to be asked for. */
export type Entity = { id: string; genres: string[]; tags: string[]; wikidata: string | null };
/** What one MusicBrainz answer says of a song or an album, and of the things it belongs to. `work` is the id of the first
 *  work a recording is a recording of, which is where the song's own Wikidata link is, and '' for none. */
export type Chain = { self: Entity; group: Entity | null; artist: Entity | null; work: string };
export type About = { about: string; aboutUrl: string };

export const MATCH_KIND: Record<SpotifyKind, MatchKind> = { track: 'recording', album: 'release', artist: 'artist' };

const MAX_LIST = 8;
const MAX_NAME = 40;
const MAX_ABOUT = 600;
// a cut that leaves less than this of a background isn't worth more than cutting it at a word
const MIN_ABOUT = 120;
const MAX_LYRICS = 6000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SPOTIFY =
  /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|artist)\/([A-Za-z0-9]{10,40})(?:[?#]|$)/;
const WIKIDATA = /^https?:\/\/(?:www\.)?wikidata\.org\/(?:wiki|entity)\/(Q\d{1,12})$/;
const KINDS: readonly SpotifyKind[] = ['track', 'album', 'artist'];

/** The song, album or artist a Spotify link names, as the plain link MusicBrainz knows it by. Anything after the id (the
 *  `?si=` that says who shared it) is dropped, so it never goes anywhere. A playlist, an episode, a show and any other
 *  address give nothing: none of them is on MusicBrainz. */
export function spotifyTarget(link: string): SpotifyTarget | null {
  const m = SPOTIFY.exec(link.trim()),
    kind = KINDS.find(k => k === m?.[1]);
  return kind && m?.[2] ? { kind, url: `https://open.spotify.com/${kind}/${m[2]}` } : null;
}

// names with votes: lower case, most voted first, a name once, and not the ones nobody backed (a count of 0 or less)
function voted(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const rows = x.flatMap((row: unknown) =>
    isRecord(row) && typeof row.name === 'string' && typeof row.count === 'number' && row.count > 0
      ? [{ name: row.name.trim().toLowerCase(), count: row.count }]
      : [],
  );
  rows.sort((a, b) => b.count - a.count);
  return [...new Set(rows.map(r => r.name).filter(name => name && name.length <= MAX_NAME))];
}

function wikidataIn(relations: readonly unknown[]): string {
  for (const rel of relations) {
    if (!isRecord(rel) || rel.type !== 'wikidata' || !isRecord(rel.url)) continue;
    const found = typeof rel.url.resource === 'string' ? WIKIDATA.exec(rel.url.resource) : null;
    if (found?.[1]) return found[1];
  }
  return '';
}

function entity(x: unknown, linksAsked: boolean): Entity | null {
  if (!isRecord(x)) return null;
  const id = typeof x.id === 'string' && UUID.test(x.id) ? x.id.toLowerCase() : '';
  let wikidata: string | null = linksAsked ? '' : null;
  if (Array.isArray(x.relations)) wikidata = wikidataIn(x.relations);
  return { id, genres: voted(x.genres), tags: voted(x.tags), wikidata };
}

/** The id of the first thing of this kind that a MusicBrainz answer says it is related to, or '' for no such thing (the
 *  answer is an error or a shape this doesn't know). For a link's answer that is what the link points at; for a
 *  recording's it can be the work it is a recording of. */
export function matchOf(x: unknown, kind: MatchKind | 'work'): string {
  if (!isRecord(x) || !Array.isArray(x.relations)) return '';
  for (const rel of x.relations) {
    if (!isRecord(rel) || rel['target-type'] !== kind) continue;
    const found = entity(rel[kind], false);
    if (found?.id) return found.id;
  }
  return '';
}

// the first artist a thing is credited to, which has to be one MusicBrainz can be asked about again
function creditedArtist(x: Record<string, unknown>): Entity | null {
  const credit = Array.isArray(x['artist-credit']) ? x['artist-credit'][0] : null,
    artist = isRecord(credit) ? entity(credit.artist, false) : null;
  return artist?.id ? artist : null;
}

const isPlainAlbum = (x: unknown) =>
  isRecord(x) && x['primary-type'] === 'Album' && Array.isArray(x['secondary-types']) && !x['secondary-types'].length;

// A recording is on many releases, and each is on a release group (the album, a single, a compilation). The one to read is
// a plain album if there is one, else the first.
function bestGroup(releases: unknown): Entity | null {
  const groups = Array.isArray(releases)
    ? releases.flatMap((release: unknown) => (isRecord(release) ? [release['release-group']] : []))
    : [];
  return entity(groups.find(isPlainAlbum) ?? groups[0], false);
}

/** An answer for a recording, a release or an artist, asked for with its genres, tags and links and, for the first two, its
 *  artist and release groups (src/host/songLookup.ts has the exact request). The artist has its genres and tags but not its
 *  links. A release's group has all three; a recording's group has none, only its id, so it has to be asked for, and so
 *  does its work, which has the links of the song itself. */
export function readChain(kind: MatchKind, x: unknown): Chain | null {
  const self = entity(x, true);
  if (!self || !isRecord(x)) return null;
  switch (kind) {
    case 'artist':
      return { self, group: null, artist: null, work: '' };
    case 'release':
      return { self, group: entity(x['release-group'], false), artist: creditedArtist(x), work: '' };
    case 'recording':
      return { self, group: bestGroup(x.releases), artist: creditedArtist(x), work: matchOf(x, 'work') };
    default: {
      const unhandled: never = kind;
      return unhandled;
    }
  }
}

/** An answer for one release group, artist or work asked for by itself. */
export const readEntity = (x: unknown): Entity | null => entity(x, true);

/** The genres of the first thing in the list that has any, and the tags of that same thing that aren't also genres. With no
 *  genres anywhere, the tags of the first that has some. */
export function genresAndMoods(things: readonly (Entity | null)[]): { genres: string[]; moodTags: string[] } {
  const source = things.find(e => e?.genres.length) ?? things.find(e => e?.tags.length);
  if (!source) return { genres: [], moodTags: [] };
  return {
    genres: source.genres.slice(0, MAX_LIST),
    moodTags: source.tags.filter(tag => !source.genres.includes(tag)).slice(0, MAX_LIST),
  };
}

/** The title of the English Wikipedia page of a Wikidata item, from Wikidata's answer for it, or '' for none. */
export function readWikipediaTitle(x: unknown, item: string): string {
  const found = isRecord(x) && isRecord(x.entities) ? x.entities[item] : null,
    link = isRecord(found) && isRecord(found.sitelinks) ? found.sitelinks.enwiki : null,
    title = isRecord(link) && typeof link.title === 'string' ? link.title.trim() : '';
  return title.length <= 300 ? title : '';
}

// the page's address, and only if it is one of English Wikipedia's: this is what a person will be sent to
function wikipediaPage(x: unknown): string {
  const page = isRecord(x) && isRecord(x.desktop) ? x.desktop.page : null;
  if (typeof page !== 'string') return '';
  try {
    const url = new URL(page);
    return url.protocol === 'https:' && url.hostname === 'en.wikipedia.org' ? url.href : '';
  } catch {
    return '';
  }
}

// at the last place a sentence ends within `max` characters, and at a word with a … when there is none far enough in
function cutAtSentence(s: string, max: number): string {
  if (s.length <= max) return s;
  const head = s.slice(0, max + 1);
  let end = 0;
  for (const m of head.matchAll(/[.!?]["')\]]*(?=\s)/g)) end = (m.index ?? 0) + m[0].length;
  if (end >= MIN_ABOUT) return head.slice(0, end);
  const space = head.slice(0, max).lastIndexOf(' ');
  return `${head.slice(0, space > 0 ? space : max).trimEnd()}…`;
}

/** The start of a page, from Wikipedia's summary of it. A disambiguation page, a missing one and any other kind isn't a
 *  background, and a summary with no address on English Wikipedia can't say where it came from. Both give nothing. */
export function readSummary(x: unknown): About | null {
  if (!isRecord(x) || x.type !== 'standard' || typeof x.extract !== 'string') return null;
  const about = cutAtSentence(x.extract.replace(/\s+/g, ' ').trim(), MAX_ABOUT),
    aboutUrl = wikipediaPage(x.content_urls);
  return about && aboutUrl ? { about, aboutUrl } : null;
}

/** The plain lyrics in LRCLIB's answer, cut at a line when they run past the most a card can use. An instrumental, an
 *  answer with no lyrics and an error all give ''. */
export function readLyrics(x: unknown): string {
  if (!isRecord(x) || x.instrumental === true || typeof x.plainLyrics !== 'string') return '';
  const lyrics = x.plainLyrics.replace(/\r\n?/g, '\n').trim();
  if (lyrics.length <= MAX_LYRICS) return lyrics;
  const head = lyrics.slice(0, MAX_LYRICS),
    line = head.lastIndexOf('\n');
  return (line > 0 ? head.slice(0, line) : head).trimEnd();
}

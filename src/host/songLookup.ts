// The song lookup (#699): what the open web knows of a Spotify song, album or artist, for the person who presses Look it up.
// MusicBrainz finds it by the Spotify link, never by searching for a title, and gives genres and tags. Wikipedia gives a
// short background, reached through the Wikidata link MusicBrainz holds. LRCLIB gives a song's lyrics from its title,
// artist, album and length. Every part is best effort: a source that has nothing, is down, is slow, answers with an error or
// answers in a shape src/shared/songSources.ts doesn't read gives an empty part, and the rest still come.
//
// A request carries the link, the song's own title, artist, album and length, and the app's name and version, and nothing
// about the person. MusicBrainz is asked one request a second at most, across every lookup, as it asks.
//
// The lyrics are only returned. They are never logged, saved or cached here: they belong to their writers, and a person who
// looks a song up is shown them for that one view.
import type { Ops, SongFound } from '../shared/ops.ts';
import {
  type About,
  type Chain,
  genresAndMoods,
  MATCH_KIND,
  type MbKind,
  matchOf,
  readChain,
  readEntity,
  readLyrics,
  readSummary,
  readWikipediaTitle,
  type SpotifyTarget,
  spotifyTarget,
} from '../shared/songSources.ts';
import { readBody } from './net.ts';
import { text, type Untrusted } from './util.ts';

type Answer = { status: number; json: unknown };
type Ask = (url: string) => Promise<Answer>;
type Send = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;
/** What a test changes: what asks (the real fetch otherwise), the seconds a request may take, and the milliseconds between
 *  MusicBrainz requests. */
export type Deps = { send?: Send; timeout?: number; gap?: number };
type Music = Pick<SongFound, 'genres' | 'moodTags' | 'about' | 'aboutUrl'>;

const MUSICBRAINZ = 'https://musicbrainz.org/ws/2/';
// an answer from these sources is a few kilobytes of JSON; one past this is treated as no answer
const ANSWER_BYTES = 5_000_000;
const TIMEOUT = 8;
// a little over the second MusicBrainz asks for, so a timer that fires early can't break it
const GAP = 1100;
const MAX_ARG = 200;

// The links a thing carries, its genres and tags, and for a recording or an album the artist and release groups it
// belongs to. An album's release group comes with its links (release-group-level-rels); a recording's doesn't, and neither
// does its work (work-rels names the work, which is asked for to have its links).
const INCLUDE: Record<MbKind, string> = {
  recording: 'genres+tags+url-rels+artists+releases+release-groups+work-rels',
  release: 'genres+tags+url-rels+artists+release-groups+release-group-level-rels',
  'release-group': 'genres+tags+url-rels',
  artist: 'genres+tags+url-rels',
  work: 'url-rels',
};
const linkLookup = (link: string) =>
  `${MUSICBRAINZ}url?resource=${encodeURIComponent(link)}&inc=recording-rels+release-rels+artist-rels&fmt=json`;
const entityLookup = (kind: MbKind, id: string) => `${MUSICBRAINZ}${kind}/${id}?inc=${INCLUDE[kind]}&fmt=json`;

// The time the next MusicBrainz request may start. Each request takes its turn when it is made, so lookups running at once
// share the queue, and a request that hangs holds up nothing but its own lookup.
let nextFree = 0;
async function takeTurn(gap: number) {
  const now = performance.now(),
    start = Math.max(now, nextFree);
  nextFree = start + gap;
  if (start > now) await new Promise<void>(resolve => setTimeout(resolve, start - now));
}

// Every request has the app's name, version and home for the sources to know who is asking, and a time limit that covers
// reading the answer as well as getting it. An answer that isn't JSON or isn't a success has no `json`; `status` is 0 when
// nothing answered. MusicBrainz answers 503 when it is busy, and is asked once more then, after its turn in the queue like
// any other request; no other source and no other answer is asked again. This never throws.
function asker(version: string, deps: Deps): Ask {
  const send: Send = deps.send ?? ((url, init) => fetch(url, init)),
    timeout = deps.timeout ?? TIMEOUT,
    gap = deps.gap ?? GAP,
    headers = { 'User-Agent': `Fenmyr/${version} ( https://github.com/chiangs/fenmyr )` };
  const attempt = async (url: string): Promise<Answer> => {
    // the limit starts when the request does, not when it joins the queue
    if (url.startsWith(MUSICBRAINZ)) await takeTurn(gap);
    const stop = new AbortController(),
      timer = setTimeout(() => stop.abort(), timeout * 1000);
    try {
      const res = await send(url, { headers, signal: stop.signal }),
        { bytes, cut } = await readBody(res, ANSWER_BYTES),
        body = cut ? '' : bytes.toString('utf8');
      return { status: res.status, json: res.ok ? JSON.parse(body) : undefined };
    } catch {
      return { status: 0, json: undefined };
    } finally {
      clearTimeout(timer);
    }
  };
  return async url => {
    const first = await attempt(url);
    return first.status === 503 && url.startsWith(MUSICBRAINZ) ? attempt(url) : first;
  };
}

async function wikipedia(item: string, ask: Ask): Promise<About | null> {
  const { json: entity } = await ask(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${item}&props=sitelinks&sitefilter=enwiki&format=json`,
    ),
    title = readWikipediaTitle(entity, item);
  if (!title) return null;
  const { json: summary } = await ask(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replaceAll(' ', '_'))}`,
  );
  return readSummary(summary);
}

// A recording's answer names its release group but carries it without genres or links, so it is asked for by itself.
async function withGroup(chain: Chain, ask: Ask): Promise<Chain> {
  const group = chain.group;
  if (!group?.id || group.wikidata !== null) return chain;
  return { ...chain, group: readEntity((await ask(entityLookup('release-group', group.id))).json) ?? group };
}

// asks once, when first wanted, and gives the same answer after
const lazily = <T>(work: () => Promise<T>) => {
  let started: Promise<T> | undefined;
  return () => (started ??= work());
};

// The Wikidata item of each place a background can come from, in the order to try them: the song's work (the page of the
// song itself, which a recording rarely links to), the song, its album, its artist. Each is looked at only when the ones
// before it gave no page, so what was asked for is only what was needed. A work, an album's group and an artist came without
// their links, so they are asked for then.
type Place = () => Promise<string | null | undefined>;
function places(chain: Chain, grouped: () => Promise<Chain>, ask: Ask): Place[] {
  return [
    async () => (chain.work ? readEntity((await ask(entityLookup('work', chain.work))).json)?.wikidata : null),
    async () => chain.self.wikidata,
    async () => (await grouped()).group?.wikidata,
    async () => {
      const artist = chain.artist;
      if (!artist?.id || artist.wikidata !== null) return null;
      return readEntity((await ask(entityLookup('artist', artist.id))).json)?.wikidata;
    },
  ];
}

// The first place with a usable page is the one: a link that leads nowhere, or to a page that isn't an article (a
// disambiguation page), goes on to the next.
async function background(chain: Chain, grouped: () => Promise<Chain>, ask: Ask): Promise<About | null> {
  for (const place of places(chain, grouped, ask)) {
    const item = await place(),
      about = item ? await wikipedia(item, ask) : null;
    if (about) return about;
  }
  return null;
}

async function fromMusicBrainz(target: SpotifyTarget, ask: Ask): Promise<Music> {
  const kind = MATCH_KIND[target.kind],
    id = matchOf((await ask(linkLookup(target.url))).json, kind),
    answer = id ? readChain(kind, (await ask(entityLookup(kind, id))).json) : null;
  if (!answer) return { genres: [], moodTags: [], about: '', aboutUrl: '' };
  const grouped = lazily(() => withGroup(answer, ask)),
    found = await background(answer, grouped, ask),
    // the album's genres are wanted only when the song has none
    { self, group, artist } = answer.self.genres.length ? answer : await grouped();
  return {
    ...genresAndMoods([self, group, artist]),
    about: found?.about ?? '',
    aboutUrl: found?.aboutUrl ?? '',
  };
}

async function fromLrclib(args: Untrusted<Ops['songLookup']['args']>, ask: Ask): Promise<string> {
  const clip = (x: unknown) => text(x).trim().slice(0, MAX_ARG),
    title = clip(args.title),
    by = clip(args.by),
    album = clip(args.album),
    seconds = typeof args.seconds === 'number' ? Math.round(args.seconds) : 0;
  if (!title || !by) return '';
  const query = (withAlbum: boolean) => {
    const parts = [`artist_name=${encodeURIComponent(by)}`, `track_name=${encodeURIComponent(title)}`];
    if (withAlbum && album) parts.push(`album_name=${encodeURIComponent(album)}`);
    if (seconds >= 1 && seconds <= 3600) parts.push(`duration=${seconds}`);
    return `https://lrclib.net/api/get?${parts.join('&')}`;
  };
  // an album named differently there is the usual reason a song isn't found, so it is tried again without it
  const first = await ask(query(true)),
    answer = first.status === 404 && album ? await ask(query(false)) : first;
  return readLyrics(answer.json);
}

/** The genres, mood tags, background and lyrics for a card's Spotify link. A link that isn't a song, album or artist on
 *  Spotify gets nothing and no request. Only a song looks for lyrics, and only when `lyrics` is asked for: LRCLIB is sent
 *  the song's title and artist, which a person is told about before it is. `version` is the app's. Never throws. */
export async function lookupSong(
  args: Untrusted<Ops['songLookup']['args']>,
  version: string,
  deps: Deps = {},
): Promise<SongFound> {
  const target = spotifyTarget(text(args.url));
  if (!target) return { genres: [], moodTags: [], about: '', aboutUrl: '', lyrics: '' };
  const ask = asker(version, deps),
    [music, lyrics] = await Promise.all([
      fromMusicBrainz(target, ask),
      target.kind === 'track' && args.lyrics === true ? fromLrclib(args, ask) : '',
    ]);
  return { ...music, lyrics };
}

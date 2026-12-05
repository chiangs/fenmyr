// What Spotify's own page says about a song, album, podcast episode or show, read from the tags the host collects from it
// (LinkPreview.tags). The page packs its facts into og:description as words joined by " · ". Spotify may translate the
// words that name the kind (Song, Album), so the kind comes from the link and each fact is found by where it sits. A
// description that doesn't have the shape gives nothing from it, and a page with no tags gives nothing at all.

export type SpotifyDetails = { by?: string; album?: string; released?: string; seconds?: number };

const SEP = ' · ';
const MAX = 200;
const isYear = (s: string) => /^\d{4}$/.test(s);
const clip = (s: string) => s.trim().slice(0, MAX).trimEnd();
// episodes give a date and a time, "2026-12-01T23:58:00Z"; the day is what is kept
const DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])/;

type Said = { by?: string; album?: string; year?: string };

// track: "Radiohead · In Rainbows · Song · 2007"; album: "Radiohead · Album · 2007 · 10 songs"; episode: "Lex Fridman
// Podcast · Episode"; show: "Podcast · Lex Fridman · Conversations that…"
function said(kind: string, parts: readonly string[]): Said {
  const [first, second] = parts,
    year = parts.at(-1) ?? '';
  switch (kind) {
    case 'track':
      return parts.length >= 4 && isYear(year) ? { by: first, album: parts.slice(1, -2).join(SEP), year } : {};
    case 'album': {
      const when = parts.slice(1).find(isYear);
      return parts.length >= 3 && when ? { by: first, year: when } : {};
    }
    case 'episode':
      return parts.length >= 2 ? { by: first } : {};
    case 'show':
      return parts.length >= 2 ? { by: second } : {};
    default:
      return {};
  }
}

/** What the page of this kind of Spotify link says of it, as much as it has the shape for. A playlist, an artist or any
 *  other kind gives nothing. */
export function spotifyDetails(kind: string, tags: Readonly<Record<string, readonly string[]>>): SpotifyDetails {
  if (!['track', 'album', 'episode', 'show'].includes(kind)) return {};
  const found = said(
      kind,
      (tags['og:description']?.[0] ?? '').split(SEP).map(p => p.trim()),
    ),
    by = clip(found.by ?? ''),
    album = clip(found.album ?? ''),
    released = DAY.exec(tags['music:release_date']?.[0] ?? '')?.[0] ?? found.year,
    length = tags['music:duration']?.[0] ?? '',
    seconds = /^\d+$/.test(length) ? Number(length) : 0;
  return {
    ...(by ? { by } : {}),
    ...(album ? { album } : {}),
    ...(released ? { released } : {}),
    ...(Number.isSafeInteger(seconds) && seconds > 0 ? { seconds } : {}),
  };
}

import type { AppBuild } from '../buildStamp.ts';
import type { ErrorCode } from '../hostError.ts';
import type { UpdateChannel } from '../updateChannel.ts';
import type { None } from './common.ts';

export type CaelestiaScheme = { name: string; mode: 'dark' | 'light'; colours: Record<string, string> };
// tags: the page's music:* meta tags, og:title and og:description, each name with every value it had, in page order
export type LinkPreview = { title: string; desc: string; image: string; tags: Record<string, string[]> };
/** What the open web knows of a Spotify song, album or artist. A part is empty when its source had nothing, was down or
 *  slow, or answered in a way the app doesn't read. */
export type SongFound = { genres: string[]; moodTags: string[]; about: string; aboutUrl: string; lyrics: string };
/** What a Spotify card keeps of a lookup: each part found, `lookedUp` once Look it up was pressed (so it isn't offered
 *  again), and `lyricThemes`, Myra's own words on its lyrics, which are never kept themselves. */
export type SongDetails = Partial<Omit<SongFound, 'lyrics'>> & { lookedUp?: true; lyricThemes?: string };

// empty when installed some other way: the page says how to update then. Only an install made from a clone has a
// channel; on Stable and Beta it also names the newest release that channel can see.
export type UpdateInfo =
  | None
  | { repo: true; offline: true; since: string; channel?: UpdateChannel }
  | { repo: true; behind: number; since: string; notes: string[]; channel?: UpdateChannel; latest?: string }
  | { release: true; offline: true; since: string }
  | { release: true; behind: number; since: string; latest: string; notes: string[]; preview?: true };

export type AppOps = {
  caelestia: { args: None; result: CaelestiaScheme | null };
  chromiumLicenses: { args: None; result: true };
  version: { args: None; result: string };
  appBuild: { args: None; result: AppBuild };
  // whether a screen reader or other assistive technology is running, as Electron's app.isAccessibilitySupportEnabled
  // says it. Starting or stopping one reaches the page as the host event of the same name (src/web/app/assistive.ts)
  assistiveTech: { args: None; result: boolean };
  // the text Settings → About → Copy diagnostics copies: the build, what it runs on and the last lines of the host's log,
  // with the home folder written as ~ (src/shared/diagnosticsText.ts). The channel is the page's, as in updateCheck
  diagnostics: { args: { channel: UpdateChannel }; result: string };
  // where a Mac draws the window's own close, minimise and maximise buttons, in px from the window's top left. Elsewhere the
  // host does nothing and answers true; a position that isn't two numbers from 0 to 200 is refused
  placeWindowButtons: { args: { x: number; y: number }; result: true };
  linkPreview: { args: { url: string }; result: LinkPreview };
  // the card's own Spotify link, title, artist, album and length (seconds): the title, artist and length are what LRCLIB
  // matches lyrics by, and a link that isn't a Spotify song, album or artist gets an empty answer with no request made.
  // lyrics: true asks LRCLIB for them too, which no request makes unless the person was told so: without it the lyrics are
  // '' and LRCLIB is never asked
  songLookup: {
    args: { url: string; title: string; by: string; album?: string; seconds?: number; lyrics?: true };
    result: SongFound;
  };
  fetchImage: { args: { url: string }; result: string };
  fonts: { args: None; result: string[] };
  updateCheck: { args: { channel: UpdateChannel }; result: UpdateInfo };
  updatePrepare: { args: None; result: string };
  updateNow: { args: { channel: UpdateChannel }; result: 'updating' };
  updateProgress: { args: None; result: { step: string; stopped?: string } | null };
  // what to tell the person of an update that stopped after it had closed the copy that started it; null when the last one
  // finished, told of it itself or is still at work
  updateEnded: { args: None; result: string | null };
  // a file or folder shown in the system's file manager: the boards folder when no path is given
  reveal: { args: { path?: string }; result: true };
  openURL: { args: { url: string }; result: true };
  // a script error or a promise rejection nobody caught, as the page saw it. The host keeps no page content: only the
  // words of the error (cleaned), where it was thrown and a few frames of its stack (src/host/callLog.ts). `code` is the
  // HostError code of a rejected bridge call, and `dropped` how many the page held back since the last one it sent
  log: {
    args: {
      kind: 'error' | 'rejection';
      message: string;
      source?: string;
      line?: number;
      col?: number;
      stack?: string;
      code?: ErrorCode;
      dropped?: number;
    };
    result: true;
  };
};

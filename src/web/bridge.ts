import { appFallbacks, appOps } from './app/hostOps.ts';
import { boardFallbacks, boardOps } from './core/boardOps.ts';
import { exportFallbacks, exportOps } from './features/exportOps.ts';
import { call, listenForReplies, native, platform } from './hostCall.ts';
import { zipFallbacks, zipOps } from './library/zipOps.ts';
import { mediaFallbacks, mediaOps } from './media/mediaOps.ts';
import { myraFallbacks, myraOps } from './myra/hostOps.ts';
import { repoFallbacks, repoOps } from './repo/hostOps.ts';
import { vaultFallbacks, vaultOps } from './vault/hostOps.ts';

// The bridge between the canvas and wherever it's running.
// Inside the desktop app, calls go to its host (src/host/main.ts: saving board files, link previews, asking Myra through Claude Code).
// In a plain browser (for building and demos) it falls back to localStorage and a pretend Myra.
// the web demo: a real website (or ?web) can't reach Claude Code, Mobbin or Higgsfield on the visitor's computer
const web =
  !native && (!/^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname) || /[?&]web\b/.test(location.search));
const browser: Omit<FenmyrApi, 'native' | 'platform'> = {
  ...boardFallbacks,
  ...vaultFallbacks,
  ...mediaFallbacks,
  ...exportFallbacks,
  ...myraFallbacks,
  ...appFallbacks,
  ...repoFallbacks,
  ...zipFallbacks,
  web,
  getURL: 'https://github.com/chiangs/fenmyr/releases/latest',
  async connections() {
    return { claude: false, mobbin: false, higgsfield: false, browser: true, web };
  },
};
const nativeApi = {
  native,
  web,
  // only the browser version has a page to send people to for the app
  getURL: '',
  platform,
  ...boardOps,
  ...vaultOps,
  ...mediaOps,
  ...exportOps,
  ...myraOps,
  ...appOps,
  connections: () => call('connections'),
  ...repoOps,
  ...zipOps,
};
export type FenmyrApi = typeof nativeApi;
const api: FenmyrApi = native ? nativeApi : Object.assign({ native: false, platform }, browser);
export function initBridge() {
  listenForReplies();
  window.Fenmyr = api;
}

import { fit } from '../canvas/handles.ts';
import { appState, session } from '../core/state.ts';
import { loadTemplates } from '../features/templates.ts';
import { loadLib } from '../library/nesting.ts';
import { openBoard } from '../library/openBoard.ts';
import { clearUnusedMedia } from '../media/sweep.ts';
import { newBoard } from '../model/boards.ts';
import { greet } from '../myra/greet.ts';
import { showConnections } from '../myra/helpers.ts';
import { phone } from '../platform/phone.ts';
import { applySettings } from '../settings/widgets.ts';
import { loadVaults } from '../vault/vaults.ts';
import { tellKeptAside } from './keptAside.ts';
import { currentVersion, maybeNews, newsKey } from './news.ts';
import { openSetup } from './onboarding.ts';
import { checkUpdate } from './updates.ts';

// the website version keeps a copy of itself so it still opens with no internet; the desktop app reads its files from disk
function keepOfflineCopy() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost'))
    // ignores on purpose: the offline copy is a nicety, and the page works without it
    navigator.serviceWorker.register('sw.js').catch(() => {});
}

// The board whose opening fit has run, for a test to wait on: nothing in the page says when the 400 ms timer below is over.
let fitted: string | null = null;
export const fittedBoard = () => fitted;

export function initStart() {
  keepOfflineCopy();
  // ---------- start ----------
  void (async () => {
    void loadTemplates();
    void loadVaults();
    let list = await Fenmyr.list();
    if (!list.length) {
      const b = newBoard('My first board', 'My first board');
      await Fenmyr.save(b);
      list = await Fenmyr.list();
    }
    let last = null;
    try {
      last = localStorage.getItem('fenmyr:last');
      // ignores on purpose: storage can be blocked; the first board in the list opens instead
    } catch (_e) {}
    const first = list.find(b => b.id === last) ?? list[0];
    // projects and folders before the first board: a prototype board finds its repo through them
    await loadLib();
    if (first) await openBoard(first.id);
    applySettings();
    phone.init();
    let onboarded = true;
    try {
      onboarded = !!localStorage.getItem('fenmyr:onboarded');
      // ignores on purpose: storage can be blocked; the person then counts as set up, not met by setup every start
    } catch (_e) {}
    if (!onboarded) {
      appState.firstRunSetup = true;
      try {
        localStorage.setItem(newsKey, await currentVersion());
        // ignores on purpose: storage can be blocked or full; the news then shows, as for anyone who has seen none
      } catch (_e) {}
      setTimeout(() => {
        fit(session.board.cards);
        openSetup();
        fitted = session.board.id;
      }, 400);
      void showConnections(true);
      return;
    } // brand new: the tour covers it, no what's new
    setTimeout(() => {
      fit(session.board.cards);
      greet('start');
      fitted = session.board.id;
    }, 400);
    void showConnections(true);
    setTimeout(clearUnusedMedia, 3000);
    setTimeout(maybeNews, 700);
    setTimeout(tellKeptAside, 1000);
    setTimeout(() => checkUpdate(), 4000);
  })();
}

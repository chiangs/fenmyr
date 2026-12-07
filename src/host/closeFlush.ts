import type { BrowserWindow } from 'electron';
import { send } from './windowState.ts';

// A page that hangs or fails to answer must never stop Fenmyr closing.
const GIVE_UP_MS = 2000;

/** The page writes the board 400 ms after a change, so a window that closes at once would lose it. The first close is
 *  held while the page writes, and the page closes the window again. That is the host's call and not the page's, because
 *  beforeunload also fires on a reload. Ctrl+Q and the Mac menu's Quit end in the window closing, so they come here too. */
export function holdCloseForSave(w: BrowserWindow, closing: () => void) {
  let waiting: ReturnType<typeof setTimeout> | undefined;
  w.on('close', e => {
    if (waiting === undefined) {
      e.preventDefault();
      waiting = setTimeout(() => w.close(), GIVE_UP_MS);
      send('flushBeforeClose', null);
      return;
    }
    // the page's own close, or the timer's, or a second try while the page writes: let it go
    clearTimeout(waiting);
    closing();
  });
  // a page that refuses to close, as it does while something records, leaves the window open, and its next close writes again
  w.webContents.on('will-prevent-unload', () => {
    clearTimeout(waiting);
    waiting = undefined;
  });
}

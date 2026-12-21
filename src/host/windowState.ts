import type { BrowserWindow } from 'electron';
import type { HostEvents } from '../shared/ops.ts';

export let win: BrowserWindow | null = null;
export const setWin = (w: BrowserWindow) => {
  win = w;
};
export function theWindow() {
  if (!win) throw new Error('The window is not open');
  return win;
}

export function send<K extends keyof HostEvents>(name: K, data: HostEvents[K]) {
  if (win && !win.isDestroyed()) win.webContents.send('fenmyr-event', name, data);
}

// A Mac's own window buttons, which the page moves inside the raised look's rim. Other systems draw no buttons of their own.
export function placeWindowButtons(at: { x: number; y: number }) {
  if (process.platform === 'darwin' && win && !win.isDestroyed()) win.setWindowButtonPosition(at);
  return true as const;
}

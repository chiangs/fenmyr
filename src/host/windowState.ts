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

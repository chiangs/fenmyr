// Fenmyr's main process: the window around web/, and the things a page can't do (files, programs, the network, Claude Code).
import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, ipcMain, Menu, protocol, session, shell, type WebContents } from 'electron';
import { DEFAULT_BOARD } from '../shared/defaultBoard.ts';
import { errorReply, HostError } from '../shared/hostError.ts';
import type { Ops } from '../shared/ops.ts';
import { whenBehind } from './boardOutside.ts';
import { watchBoards } from './boardWatch.ts';
import { unlessBuilding } from './build.ts';
import { logCall } from './callLog.ts';
import { stopCodeAgents } from './claudeCode.ts';
import { holdCloseForSave } from './closeFlush.ts';
import { disableFeatures } from './colourSwitch.ts';
import { startCrashReporter, watchHost, watchWindow } from './diagnostics.ts';
import { appHandlers } from './handlers/app.ts';
import { boardHandlers } from './handlers/board.ts';
import { myraHandlers } from './handlers/myra.ts';
import { protoHandlers } from './handlers/proto.ts';
import { repoHandlers } from './handlers/repo.ts';
import type { Handlers } from './handlers/types.ts';
import { vaultHandlers } from './handlers/vault.ts';
import { serveMedia } from './mediaServe.ts';
import P from './paths.ts';
import { limitPermissions } from './permissions.ts';
import { PREVIEW_SCHEME, servePage } from './previewPages.ts';
import { fromAppPage } from './senderCheck.ts';
import * as storage from './storage.ts';
import * as theme from './theme.ts';
import * as update from './update.ts';
import { isRecord, readJSON, stopChildren } from './util.ts';
import { send, setWin, win } from './windowState.ts';

app.setName('Fenmyr');
if (process.platform === 'linux') app.setDesktopName('fenmyr.desktop');
const featuresOff = disableFeatures(process.platform, process.env, name => app.commandLine.getSwitchValue(name));
if (featuresOff !== null) app.commandLine.appendSwitch('disable-features', featuresOff);
// the taskbar groups the window with the Start Menu shortcut that carries the same id (appId in package.json)
if (process.platform === 'win32') app.setAppUserModelId('io.github.chiangs.fenmyr');
// one Fenmyr at a time: opening it again brings the open one forward
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}
startCrashReporter();
watchHost();
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'fenmyrmedia',
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
      corsEnabled: true,
      // no bypassCSP: Fenmyr's own page sets no policy, and a prototype's preview must not get round its own
    },
  },
  PREVIEW_SCHEME,
]);

const appPage = () => path.join(app.getAppPath(), 'web', 'index.html');
function bounds() {
  const b = readJSON(P.windowFile);
  if (isRecord(b) && Number(b.width) >= 380 && Number(b.height) >= 520) {
    const place = typeof b.x === 'number' && typeof b.y === 'number' ? { x: b.x, y: b.y } : {};
    return { ...place, width: Number(b.width), height: Number(b.height), maximized: b.maximized === true };
  }
  return { width: 1440, height: 900, maximized: false };
}
function saveBounds() {
  if (!win || win.isDestroyed()) return;
  try {
    fs.writeFileSync(P.windowFile, JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
    // ignores on purpose: a window size that isn't kept only means the next start opens at the old one
  } catch {}
}
function createWindow() {
  const { maximized, ...b } = bounds();
  const root = app.getAppPath();
  const w = new BrowserWindow({
    ...b,
    // narrow enough to sit beside other apps; below 700 wide it switches to the phone layout
    minWidth: 380,
    minHeight: 520,
    // Linux and Windows: no frame, and the page draws its own dots. Mac: the real traffic lights, where
    // those dots would be, which the page moves inside a raised look's rim (src/web/platform/windowButtons.ts)
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 14, y: 12 } }
      : { frame: false }),
    show: false,
    title: 'Fenmyr',
    // what shows before the page paints. The saved mode and theme live in the page's storage, which the host can't read here, so
    // it is the light Default's board and not the chosen theme's
    backgroundColor: DEFAULT_BOARD.light,
    icon: path.join(root, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(root, 'dist', 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      spellcheck: true,
      // the test launcher passes --fenmyr-test; the renderer only sees switches given to it here
      additionalArguments: process.argv.includes('--fenmyr-test') ? ['--fenmyr-test'] : [],
    },
  });
  setWin(w);
  watchWindow(w);
  if (maximized) w.maximize();
  w.once('ready-to-show', () => w.show());
  holdCloseForSave(w, saveBounds);
  w.loadFile(appPage());
  const wc = w.webContents;
  // links on the board open in the browser, not inside the app
  wc.on('will-navigate', (e, url) => {
    if (/^https?:/i.test(url)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // No Ctrl+M to minimize: tiling compositors like Hyprland have no minimize, and Chromium then thinks the window is hidden and stops painting it.
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const k = i.key.toLowerCase();
    if (i.control && !i.shift && k === 'q') {
      e.preventDefault();
      app.quit();
    } else if (k === 'f12' || (i.control && i.shift && k === 'i')) {
      e.preventDefault();
      wc.toggleDevTools();
    } else if (k === 'f11') {
      e.preventDefault();
      w.setFullScreen(!w.isFullScreen());
    }
  });
}

function reply(wc: WebContents, id: number, ok: boolean, value: unknown) {
  if (!wc.isDestroyed()) wc.send('fenmyr-reply', id, ok, value === undefined ? null : value);
}

// The Mac needs a menu bar: ⌘Q, ⌘C, ⌘V and ⌘Z in text, and the window keys all live there.
const macMenu = () =>
  Menu.buildFromTemplate([
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'Command+,', click: () => send('settings', null) },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    { role: 'windowMenu' },
  ]);

const OPS = {
  ...boardHandlers,
  ...vaultHandlers,
  ...myraHandlers,
  ...protoHandlers,
  ...repoHandlers,
  ...appHandlers,
} satisfies Handlers;

const isOp = (op: string): op is keyof Ops => Object.hasOwn(OPS, op);
// every handler narrows its own arguments, so here they all take the same untrusted object
const dispatch = (op: keyof Ops, args: Record<string, unknown>): unknown => {
  const handler: (a: Record<string, unknown>) => unknown = OPS[op];
  return unlessBuilding(op, args, () => handler(args));
};

// Each call gets a line in the log: its name, how long it took and, if it failed, its code. Never its arguments or what
// it answered (callLog.ts).
ipcMain.on('fenmyr', async (e, m: unknown) => {
  if (!fromAppPage(e.senderFrame, win?.webContents.mainFrame, appPage(), 'fenmyr', m)) return;
  if (!isRecord(m) || typeof m.id !== 'number' || typeof m.op !== 'string') return;
  const started = performance.now();
  if (!isOp(m.op)) {
    const err = new HostError('unknown-op', `unknown op ${m.op}`);
    reply(e.sender, m.id, false, errorReply(err));
    logCall(m.op, started, { err });
    return;
  }
  try {
    reply(e.sender, m.id, true, await dispatch(m.op, isRecord(m.args) ? m.args : {}));
    logCall(m.op, started);
  } catch (err) {
    reply(e.sender, m.id, false, errorReply(err));
    logCall(m.op, started, { err });
  }
});
ipcMain.on('win', (e, what: unknown) => {
  if (!win) return;
  if (!fromAppPage(e.senderFrame, win.webContents.mainFrame, appPage(), 'win', what)) return;
  if (what === 'minimize') win.minimize();
  else if (what === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
  else if (what === 'close') win.close();
});

app.whenReady().then(() => {
  fs.mkdirSync(P.boardsDir, { recursive: true });
  fs.mkdirSync(P.templatesDir, { recursive: true });
  fs.mkdirSync(P.mediaDir, { recursive: true });
  Menu.setApplicationMenu(process.platform === 'darwin' ? macMenu() : null);
  protocol.handle('fenmyrmedia', req => serveMedia(req));
  protocol.handle('fenmyrpreview', req => servePage(req));
  limitPermissions(session.defaultSession);
  // before the page lists them: a linked project's board saved before boards lived in its repo moves there now
  storage.settle();
  createWindow();
  theme.watch(s => send('caelestia', s));
  watchBoards(outside => {
    storage.forget();
    send('boardsChanged', { outside });
  });
  whenBehind(id => send('boardsChanged', { outside: [id] }));
});
app.on('accessibility-support-changed', (_e, on) => send('assistiveTech', on));
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', saveBounds);
// not in before-quit, which runs before the windows close: the page can cancel the close, and the quit with it
app.on('will-quit', update.onQuit);
// first, since on Windows it waits until everything has ended, and stopCodeAgents doesn't
app.on('will-quit', stopChildren);
app.on('will-quit', stopCodeAgents);

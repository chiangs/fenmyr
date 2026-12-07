// Fenmyr's main process: the window around web/, and the things a page can't do (files, programs, the network, Claude Code).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell, type WebContents } from 'electron';
import type { HostEvents, Ops } from '../shared/ops.ts';
import { appBuild } from './appBuild.ts';
import { startBuild, stopBuild, undoBuild, unlessBuilding } from './build.ts';
import * as claude from './claude.ts';
import { stopCodeAgents } from './claudeCode.ts';
import { explainCode } from './explain.ts';
import { zipExport, zipImport } from './fenmyrZip.ts';
import * as gh from './gh.ts';
import * as git from './git.ts';
import { packageManager } from './install.ts';
import { parseMacFonts } from './macFonts.ts';
import { listModels } from './models.ts';
import * as net from './net.ts';
import * as output from './output.ts';
import P from './paths.ts';
import { limitPermissions } from './permissions.ts';
import { keepPage, PREVIEW_SCHEME, servePage } from './previewPages.ts';
import * as prototypes from './prototypes.ts';
import { fromAppPage } from './senderCheck.ts';
import { lookupSong } from './songLookup.ts';
import * as speech from './speech.ts';
import * as storage from './storage.ts';
import * as theme from './theme.ts';
import * as update from './update.ts';
import { isRecord, readJSON, strings, text, type Untrusted } from './util.ts';
import * as vault from './vault.ts';
import * as vaultTasks from './vaultTasks.ts';

type Handlers = {
  [K in keyof Ops]: (args: Untrusted<Ops[K]['args']>) => Ops[K]['result'] | Promise<Ops[K]['result']>;
};

app.setName('Fenmyr');
if (process.platform === 'linux') app.setDesktopName('fenmyr.desktop');
// one Fenmyr at a time: opening it again brings the open one forward
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}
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

let win: BrowserWindow | null = null;
const appPage = () => path.join(app.getAppPath(), 'web', 'index.html');
function theWindow() {
  if (!win) throw new Error('The window is not open');
  return win;
}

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
    // Linux: no frame, and the page draws its own dots. Mac: the real traffic lights, where those dots would be.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 14, y: 12 } }
      : { frame: false }),
    show: false,
    title: 'Fenmyr',
    backgroundColor: '#faf7f2',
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
  win = w;
  if (maximized) w.maximize();
  w.once('ready-to-show', () => w.show());
  w.on('close', saveBounds);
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
function send<K extends keyof HostEvents>(name: K, data: HostEvents[K]) {
  if (win && !win.isDestroyed()) win.webContents.send('fenmyr-event', name, data);
}

// the font families installed on this computer, for notes, docs and Myra's type specimens
let fontCache: Promise<string[]> | null = null;
// the fonts the app always has, listed even if the system doesn't report them
const withOwnFonts = (names: Iterable<string>) =>
  [...new Set([...names, 'DM Sans', 'Caveat'])].sort((a, b) => a.localeCompare(b));

function fonts() {
  if (process.platform === 'darwin') {
    fontCache ??= new Promise(res => {
      const ask = ['SPFontsDataType', '-json', '-detailLevel', 'mini'];
      execFile('system_profiler', ask, { maxBuffer: 256 << 20, timeout: 30000 }, (_err, out) =>
        res(withOwnFonts(parseMacFonts(String(out)))),
      );
    });
    return fontCache;
  }
  fontCache ??= new Promise(res => {
    execFile('fc-list', [':', 'family'], { maxBuffer: 16 << 20 }, (_err, out) => {
      const names = String(out || '')
        .split('\n')
        .map(l => (l.split(',')[0] ?? '').replace(/\\-/g, '-').trim())
        .filter(n => n && !n.startsWith('.'));
      res(withOwnFonts(names));
    });
  });
  return fontCache;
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
  list: () => storage.list(),
  load: a => storage.load(text(a.id)),
  save: a => storage.save(a.board),
  remove: a => storage.remove(text(a.id)),
  templates: () => storage.templates(),
  saveTemplate: a => storage.saveTemplate(a.template),
  removeTemplate: a => storage.removeTemplate(text(a.id)),
  vaults: () => vault.vaults(),
  vaultPick: async () => {
    const r = await dialog.showOpenDialog(theWindow(), {
      title: 'Choose your Obsidian vault',
      properties: ['openDirectory'],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  },
  vaultAdd: a => vault.add(text(a.path)),
  vaultUpdate: a => vault.update(text(a.id), isRecord(a.patch) ? a.patch : {}),
  vaultRemove: a => vault.remove(text(a.id)),
  vaultScan: a => vault.scan(vault.byId(text(a.id))),
  vaultSearch: a => vault.search(vault.byId(text(a.id)), strings(a.allow), text(a.query)),
  vaultTasks: a => vaultTasks.tasks(vault.byId(text(a.id)), strings(a.allow), text(a.query)),
  vaultNotes: a => vault.list(vault.byId(text(a.id)), strings(a.allow), text(a.query)),
  vaultNote: a => {
    const v = vault.byId(text(a.id));
    const rel = text(a.rel);
    return { ...vault.note(v, rel, strings(a.allow), !!a.full), url: vault.obsidianURL(v, rel) };
  },
  folders: () => storage.folders(),
  saveFolders: a => storage.saveFolders(a.folders),
  caelestia: () => theme.read(),
  // Chromium's (and Node's) licenses ship with Electron as LICENSES.chromium.html, next to the Electron program
  chromiumLicenses: async () => {
    const dirs = [
      path.dirname(process.execPath),
      ...(process.resourcesPath ? [path.dirname(process.resourcesPath)] : []),
    ];
    const f = dirs.map(d => path.join(d, 'LICENSES.chromium.html')).find(file => fs.existsSync(file));
    if (!f) throw new Error("Chromium's licence file isn't next to Electron in this copy.");
    const err = await shell.openPath(f);
    if (err) throw new Error(err);
    return true as const;
  },
  usage: () => claude.usageSummary(),
  resetUsage: () => claude.resetUsage(),
  version: () => update.appVersion(),
  appBuild: () => appBuild(),
  linkPreview: a => net.linkPreview(text(a.url)),
  songLookup: a => lookupSong(a, update.appVersion()),
  fetchImage: async a => {
    const d = await net.fetchImage(text(a.url));
    if (!d) throw new Error("couldn't load that image");
    return d;
  },
  ask: a => claude.ask(a),
  askStop: a => claude.askStop(text(a.id)),
  rewrite: a => claude.rewrite(a),
  connections: () => claude.connections(),
  models: () => listModels(),
  higgsQuote: a => claude.higgsQuote(a),
  higgsMake: a => claude.higgsMake(a),
  drawFill: a => claude.drawFill(a),
  export: a => output.exportRect(theWindow(), a),
  saveFile: a => output.saveFile(theWindow(), a),
  docPDF: a => output.docPDF(theWindow(), a),
  fonts: () => fonts(),
  speechStatus: () => speech.status(),
  transcribe: a => speech.transcribe(text(a.audio)),
  mediaBegin: a => storage.mediaBegin(text(a.ext)),
  mediaChunk: a => storage.mediaChunk(text(a.name), text(a.data)),
  mediaEnd: a => storage.mediaEnd(text(a.name)),
  updateCheck: a => update.check(update.channelOf(a.channel)),
  updatePrepare: () => update.prepare(),
  updateNow: a => update.now(update.channelOf(a.channel)),
  updateProgress: () => update.progress(),
  zipExport: a => zipExport(theWindow(), a),
  zipImport: a => zipImport(theWindow(), a),
  reveal: a => {
    shell.showItemInFolder(text(a.path) || P.boardsDir);
    return true;
  },
  openURL: a => {
    const u = text(a.url);
    if (/^(https?|mailto|obsidian):/i.test(u)) shell.openExternal(u);
    return true;
  },
  gitStatus: a => git.status(text(a.path)),
  gitInit: a => git.init(text(a.path)),
  gitSetIdentity: a => git.setIdentity(text(a.path), text(a.name), text(a.email), a.everywhere === true),
  ghStatus: () => gh.status(),
  repoPick: async () => {
    const r = await dialog.showOpenDialog(theWindow(), {
      title: "Choose the folder for this project's prototypes",
      properties: ['openDirectory', 'createDirectory'],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  },
  packageManager: () => packageManager(),
  gitSetup: () => git.setup(),
  gitSetGlobalIdentity: a => git.setGlobalIdentity(text(a.name), text(a.email)),
  ghLogin: () => gh.startLogin(r => send('ghLogin', r)),
  ghLoginCancel: () => gh.cancelLogin(),
  ghSetupGit: () => gh.setupGit(),
  protoCreate: a => prototypes.create(text(a.root), text(a.name), a.stack === 'html' ? 'html' : 'react'),
  protoCopy: a => prototypes.copy(text(a.fromRoot), text(a.dir), text(a.toRoot)),
  protoExists: a => prototypes.exists(text(a.root), text(a.dir)),
  protoFind: a => prototypes.find(text(a.root)),
  protoAtCommit: a => prototypes.atCommit(text(a.root), text(a.dir), text(a.commit)),
  protoRename: a => prototypes.rename(text(a.root), text(a.dir), text(a.name)),
  protoRestore: a => prototypes.restore(text(a.root), text(a.dir), text(a.name), a.stack === 'html' ? 'html' : 'react'),
  protoFiles: a => prototypes.files(text(a.root), text(a.dir)),
  protoRead: a => prototypes.read(text(a.root), text(a.dir), text(a.file)),
  previewOpen: async a => {
    const err = await shell.openPath(prototypes.previewFile(text(a.html), text(a.name)));
    if (err) throw new Error(err);
    return true as const;
  },
  previewPage: a => keepPage(text(a.html)),
  protoBuild: a => startBuild(a, e => send('protoBuild', e)),
  protoBuildStop: a => stopBuild(text(a.id)),
  captureArea: async a => {
    const r = { x: Number(a.x) || 0, y: Number(a.y) || 0, width: Number(a.w) || 0, height: Number(a.h) || 0 };
    if (r.width < 4 || r.height < 4) throw new Error('Nothing to capture there.');
    const img = await theWindow().webContents.capturePage({
      x: Math.round(r.x),
      y: Math.round(r.y),
      width: Math.round(r.width),
      height: Math.round(r.height),
    });
    return img.toDataURL();
  },
  protoLastChange: a => prototypes.lastChange(text(a.root), text(a.dir)),
  protoUndo: a => undoBuild(text(a.root), text(a.dir), text(a.snapshot)),
  protoExplain: a => explainCode(a),
  protoModule: a => prototypes.moduleFile(text(a.root), text(a.file)),
  protoInstall: a => prototypes.install(text(a.root), strings(a.packages)),
  gitFetch: async a => git.fetchOrigin(text(a.root), text(a.account) ? await gh.asAccount(text(a.account)) : null),
  gitPull: a =>
    unlessBuilding(text(a.root), async () =>
      git.pull(text(a.root), text(a.account) ? await gh.asAccount(text(a.account)) : null),
    ),
  gitKeepMine: async a =>
    git.keepMine(text(a.root), text(a.branch), text(a.account) ? await gh.asAccount(text(a.account)) : null),
  gitTakeTheirs: a => unlessBuilding(text(a.root), () => git.takeTheirs(text(a.root))),
  protoWriteTweaks: a => prototypes.writeTweaks(text(a.root), text(a.dir), text(a.json)),
  gitCommit: a => unlessBuilding(text(a.root), () => git.commitFolder(text(a.root), text(a.dir), text(a.message))),
  gitPush: async a => git.push(text(a.root), text(a.account) ? await gh.asAccount(text(a.account)) : null),
  ghRepoCreate: a => gh.createRepo(text(a.path), text(a.account), text(a.name), a.private !== false),
} satisfies Handlers;

const isOp = (op: string): op is keyof Ops => Object.hasOwn(OPS, op);
// every handler narrows its own arguments, so here they all take the same untrusted object
const dispatch = (op: keyof Ops, args: Record<string, unknown>): unknown => {
  const handler: (a: Record<string, unknown>) => unknown = OPS[op];
  return handler(args);
};

ipcMain.on('fenmyr', async (e, m: unknown) => {
  if (!fromAppPage(e.senderFrame, win?.webContents.mainFrame, appPage(), 'fenmyr', m)) return;
  if (!isRecord(m) || typeof m.id !== 'number' || typeof m.op !== 'string') return;
  if (!isOp(m.op)) {
    reply(e.sender, m.id, false, `unknown op ${m.op}`);
    return;
  }
  try {
    reply(e.sender, m.id, true, await dispatch(m.op, isRecord(m.args) ? m.args : {}));
  } catch (err) {
    reply(e.sender, m.id, false, err instanceof Error && err.message ? err.message : String(err));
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
  setTimeout(() => storage.sweepMedia(), 3000);
  Menu.setApplicationMenu(process.platform === 'darwin' ? macMenu() : null);
  protocol.handle('fenmyrmedia', req => storage.serveMedia(req));
  protocol.handle('fenmyrpreview', req => servePage(req));
  limitPermissions(session.defaultSession);
  createWindow();
  theme.watch(s => send('caelestia', s));
  storage.watchBoards(() => send('boardsChanged', null));
});
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', saveBounds);
// not in before-quit, which runs before the windows close: the page can cancel the close, and the quit with it
app.on('will-quit', update.onQuit);
app.on('will-quit', stopCodeAgents);

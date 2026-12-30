import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, shell } from 'electron';
import { buildId } from '../../shared/buildStamp.ts';
import { diagnosticsText, LOG_LINES } from '../../shared/diagnosticsText.ts';
import { appBuild } from '../appBuild.ts';
import { logPageError } from '../callLog.ts';
import { fonts } from '../fonts.ts';
import { readTail } from '../log.ts';
import * as net from '../net.ts';
import P from '../paths.ts';
import { lookupSong } from '../songLookup.ts';
import * as theme from '../theme.ts';
import * as update from '../update.ts';
import { need, text } from '../util.ts';
import { placeWindowButtons } from '../windowState.ts';
import type { Handlers } from './types.ts';

export const appHandlers = {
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
  version: () => update.appVersion(),
  appBuild: () => appBuild(),
  assistiveTech: () => app.isAccessibilitySupportEnabled(),
  diagnostics: a =>
    diagnosticsText({
      build: appBuild(),
      channel: update.channelOf(a.channel),
      log: readTail(P.logsDir, LOG_LINES),
      home: os.homedir(),
      at: new Date(),
    }),
  placeWindowButtons: a => placeWindowButtons({ x: need.number(a.x, 'x', 0, 200), y: need.number(a.y, 'y', 0, 200) }),
  linkPreview: a => net.linkPreview(text(a.url)),
  songLookup: a => lookupSong(a, update.appVersion()),
  fetchImage: async a => {
    const d = await net.fetchImage(need.text(a.url, 'url'));
    if (!d) throw new Error("couldn't load that image");
    return d;
  },
  fonts: () => fonts(),
  updateCheck: a => update.check(update.channelOf(a.channel)),
  updatePrepare: () => update.prepare(),
  updateNow: a => update.now(update.channelOf(a.channel), buildId(appBuild())),
  updateProgress: () => update.progress(),
  updateEnded: () => update.lastEnded(buildId(appBuild())),
  reveal: a => {
    shell.showItemInFolder(a.path === undefined || a.path === null ? P.boardsDir : need.path(a.path, 'path'));
    return true;
  },
  openURL: a => {
    const u = text(a.url);
    if (/^(https?|mailto|obsidian):/i.test(u)) shell.openExternal(u);
    return true;
  },
  log: a => {
    logPageError(a);
    return true;
  },
} satisfies Partial<Handlers>;

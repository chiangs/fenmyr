import { shell } from 'electron';
import { startBuild, stopBuild } from '../build.ts';
import { explainCode } from '../explain.ts';
import { keepPage } from '../previewPages.ts';
import * as prototypes from '../prototypes.ts';
import { strings, text } from '../util.ts';
import { send, theWindow } from '../windowState.ts';
import type { Handlers } from './types.ts';

export const protoHandlers = {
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
  protoUndo: async a => {
    await prototypes.undo(text(a.root), text(a.dir), text(a.snapshot));
    return { kind: 'undone' } as const;
  },
  protoExplain: a => explainCode(a),
  protoModule: a => prototypes.moduleFile(text(a.root), text(a.file)),
  protoInstall: a => prototypes.install(text(a.root), strings(a.packages)),
  protoWriteTweaks: a => prototypes.writeTweaks(text(a.root), text(a.dir), text(a.json)),
} satisfies Partial<Handlers>;

import { shell } from 'electron';
import { HostError } from '../../shared/hostError.ts';
import { startBuild, stopBuild } from '../build.ts';
import { explainCode } from '../explain.ts';
import { kitStateOf, updateKit } from '../kitUpdate.ts';
import { install as installPackages } from '../packages.ts';
import { keepPage } from '../previewPages.ts';
import { ownCases, readBackYes, writeOwnCases, writeReadBackYes } from '../processChecks.ts';
import { PROCESS_FILES } from '../processFiles.ts';
import { kitFiles } from '../protoKit.ts';
import { removeProto } from '../protoRemove.ts';
import * as prototypes from '../prototypes.ts';
import { keepBuild, undo } from '../snapshots.ts';
import { trashWith } from '../trash.ts';
import { need, text } from '../util.ts';
import { send, theWindow } from '../windowState.ts';
import type { Handlers } from './types.ts';

// the repo a call works in and the prototype's folder in it, which every call that takes them names the same way
const root = (a: { root?: unknown }) => need.path(a.root, 'root');
const dir = (a: { dir?: unknown }) => need.rel(a.dir, 'dir');

// The stack and the process kit's files for a call. A process is always React, so plain HTML with it is refused; any kind
// but 'process' is screens, as any stack but 'html' is React.
function starter(a: { stack?: unknown; kind?: unknown }) {
  const stack: 'react' | 'html' = a.stack === 'html' ? 'html' : 'react';
  if (a.kind !== 'process') return { stack, kit: null };
  if (stack === 'html') throw new HostError('bad-args', 'A process is always React, so it can’t be plain HTML.');
  return { stack, kit: kitFiles() };
}

export const protoHandlers = {
  protoCreate: a => {
    const at = root(a),
      { stack, kit } = starter(a);
    return prototypes.create(at, text(a.name), stack, kit);
  },
  protoCopy: a => prototypes.copy(need.path(a.fromRoot, 'fromRoot'), dir(a), need.path(a.toRoot, 'toRoot')),
  protoRemove: a =>
    removeProto(
      root(a),
      dir(a),
      trashWith(at => shell.trashItem(at)),
    ),
  protoExists: a => prototypes.exists(root(a), dir(a)),
  protoFind: a => prototypes.find(root(a)),
  protoAtCommit: a =>
    prototypes.atCommit(
      root(a),
      dir(a),
      need.text(a.commit, 'commit'),
      a.only === undefined || a.only === null ? undefined : need.strings(a.only, 'only'),
    ),
  protoRename: a => prototypes.rename(root(a), dir(a), need.text(a.name, 'name')),
  protoRestore: a => {
    const at = root(a),
      to = dir(a),
      { stack, kit } = starter(a);
    return prototypes.restore(at, to, text(a.name), stack, kit);
  },
  protoFiles: a => prototypes.files(root(a), dir(a)),
  protoRead: a => prototypes.read(root(a), dir(a), need.rel(a.file, 'file')),
  previewOpen: async a => {
    const err = await shell.openPath(prototypes.previewFile(text(a.html), text(a.name)));
    if (err) throw new Error(err);
    return true as const;
  },
  previewPage: a => keepPage(text(a.html)),
  protoBuild: a => {
    root(a);
    dir(a);
    return startBuild(a, e => send('protoBuild', e));
  },
  protoBuildStop: a => stopBuild(need.id(a.id, 'build id')),
  captureArea: async a => {
    const r = { x: Number(a.x) || 0, y: Number(a.y) || 0, width: Number(a.w) || 0, height: Number(a.h) || 0 };
    if (r.width < 4 || r.height < 4) throw new HostError('bad-args', 'Nothing to capture there.');
    const img = await theWindow().webContents.capturePage({
      x: Math.round(r.x),
      y: Math.round(r.y),
      width: Math.round(r.width),
      height: Math.round(r.height),
    });
    return img.toDataURL();
  },
  protoLastChange: a => prototypes.lastChange(root(a), dir(a)),
  protoUndo: async a => {
    await undo(root(a), dir(a), need.text(a.snapshot, 'snapshot'));
    return { kind: 'undone' } as const;
  },
  protoKeepBuild: async a => {
    await keepBuild(root(a), dir(a), need.text(a.commit, 'commit'), PROCESS_FILES);
    return { kind: 'kept' } as const;
  },
  protoExplain: a => {
    root(a);
    dir(a);
    need.strings(a.files, 'files');
    return explainCode(a);
  },
  protoModule: a => prototypes.moduleFile(root(a), need.rel(a.file, 'file')),
  protoInstall: a => installPackages(root(a), need.strings(a.packages, 'packages')),
  protoWriteTweaks: a => prototypes.writeTweaks(root(a), dir(a), need.text(a.json, 'json')),
  protoReadBack: a => readBackYes(root(a), dir(a)),
  protoWriteReadBack: a => writeReadBackYes(root(a), dir(a), need.strings(a.yes, 'yes')),
  protoOwnCases: a => ownCases(root(a), dir(a)),
  protoWriteOwnCases: a => writeOwnCases(root(a), dir(a), need.text(a.json, 'json')),
  protoKitState: a => kitStateOf(root(a), dir(a), kitFiles()),
  protoKitUpdate: a => updateKit(root(a), dir(a), kitFiles()),
} satisfies Partial<Handlers>;

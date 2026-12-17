import { keptBeside } from '../aside.ts';
import { pictureGone } from '../bigPictures.ts';
import { boardDirs, linkedRoots } from '../boardPlaces.ts';
import { commitNotes } from '../commitNotes.ts';
import { zipExport, zipImport } from '../fenmyrZip.ts';
import { keepMedia } from '../mediaKeep.ts';
import { mediaBegin, mediaChunk, mediaEnd } from '../mediaServe.ts';
import * as output from '../output.ts';
import * as storage from '../storage.ts';
import { isRecord, keptAside, need, text } from '../util.ts';
import { theWindow } from '../windowState.ts';
import type { Handlers } from './types.ts';

// The id a board or a template is filed under, checked before anything is written for it.
const idIn = (x: unknown, what: string) => need.id(isRecord(x) ? x.id : undefined, `${what} id`);

export const boardHandlers = {
  list: () => storage.list(),
  load: a => storage.load(need.id(a.id, 'board id')),
  save: a => {
    idIn(a.board, 'board');
    return storage.save(a.board);
  },
  remove: a => storage.remove(need.id(a.id, 'board id')),
  templates: () => storage.templates(),
  saveTemplate: a => {
    idIn(a.template, 'template');
    return storage.saveTemplate(a.template);
  },
  removeTemplate: a => storage.removeTemplate(need.id(a.id, 'template id')),
  folders: () => storage.folders(),
  saveFolders: a => storage.saveFolders(a.folders),
  keptAside: () =>
    [...keptAside(boardDirs()), ...keptBeside(linkedRoots()).map(k => ({ ...k, kind: 'repoBoards' as const }))].sort(
      (a, b) => b.at - a.at,
    ),
  export: a => output.exportRect(theWindow(), a),
  saveFile: a => {
    need.text(a.data, 'data');
    return output.saveFile(theWindow(), a);
  },
  docPDF: a => output.docPDF(theWindow(), a),
  mediaBegin: a => mediaBegin(text(a.ext)),
  mediaChunk: a => mediaChunk(need.id(a.name, 'media name'), need.text(a.data, 'data')),
  mediaEnd: a => mediaEnd(need.id(a.name, 'media name')),
  mediaKeep: a => keepMedia(need.text(a.data, 'data')),
  mediaSweep: a => {
    storage.sweepMedia(need.strings(a.keep, 'keep'));
    return true;
  },
  pictureGone: a => pictureGone(need.id(a.name, 'picture name')),
  commitNotes: a => commitNotes(need.path(a.root, 'root')),
  zipExport: a => zipExport(name => output.pickSavePath(theWindow(), name, 'zip'), a),
  // no path means the open dialog, which is how a zip that wasn't dropped is chosen
  zipImport: a => {
    if (a.path !== undefined && a.path !== null) need.path(a.path, 'path');
    return zipImport(() => output.pickZip(theWindow()), a);
  },
} satisfies Partial<Handlers>;

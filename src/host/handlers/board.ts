import { zipExport, zipImport } from '../fenmyrZip.ts';
import { keepMedia } from '../mediaKeep.ts';
import * as output from '../output.ts';
import { boardChanged, libraryChanged } from '../repoCopies.ts';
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
    const id = idIn(a.board, 'board');
    storage.save(a.board);
    boardChanged(id);
    return true;
  },
  remove: a => {
    const id = need.id(a.id, 'board id');
    storage.remove(id);
    boardChanged(id);
    return true;
  },
  templates: () => storage.templates(),
  saveTemplate: a => {
    idIn(a.template, 'template');
    return storage.saveTemplate(a.template);
  },
  removeTemplate: a => storage.removeTemplate(need.id(a.id, 'template id')),
  folders: () => storage.folders(),
  saveFolders: a => {
    storage.saveFolders(a.folders);
    libraryChanged();
    return true;
  },
  keptAside: () => keptAside(),
  export: a => output.exportRect(theWindow(), a),
  saveFile: a => {
    need.text(a.data, 'data');
    return output.saveFile(theWindow(), a);
  },
  docPDF: a => output.docPDF(theWindow(), a),
  mediaBegin: a => storage.mediaBegin(text(a.ext)),
  mediaChunk: a => storage.mediaChunk(need.id(a.name, 'media name'), need.text(a.data, 'data')),
  mediaEnd: a => storage.mediaEnd(need.id(a.name, 'media name')),
  mediaKeep: a => keepMedia(need.text(a.data, 'data')),
  mediaSweep: a => {
    storage.sweepMedia(need.strings(a.keep, 'keep'));
    return true;
  },
  zipExport: a => zipExport(name => output.pickSavePath(theWindow(), name, 'zip'), a),
  // no path means the open dialog, which is how a zip that wasn't dropped is chosen
  zipImport: a => {
    if (a.path !== undefined && a.path !== null) need.path(a.path, 'path');
    return zipImport(() => output.pickZip(theWindow()), a);
  },
} satisfies Partial<Handlers>;

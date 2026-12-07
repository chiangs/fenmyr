import { zipExport, zipImport } from '../fenmyrZip.ts';
import * as output from '../output.ts';
import * as storage from '../storage.ts';
import { keptAside, text } from '../util.ts';
import { theWindow } from '../windowState.ts';
import type { Handlers } from './types.ts';

export const boardHandlers = {
  list: () => storage.list(),
  load: a => storage.load(text(a.id)),
  save: a => storage.save(a.board),
  remove: a => storage.remove(text(a.id)),
  templates: () => storage.templates(),
  saveTemplate: a => storage.saveTemplate(a.template),
  removeTemplate: a => storage.removeTemplate(text(a.id)),
  folders: () => storage.folders(),
  saveFolders: a => storage.saveFolders(a.folders),
  keptAside: () => keptAside(),
  export: a => output.exportRect(theWindow(), a),
  saveFile: a => output.saveFile(theWindow(), a),
  docPDF: a => output.docPDF(theWindow(), a),
  mediaBegin: a => storage.mediaBegin(text(a.ext)),
  mediaChunk: a => storage.mediaChunk(text(a.name), text(a.data)),
  mediaEnd: a => storage.mediaEnd(text(a.name)),
  zipExport: a => zipExport(name => output.pickSavePath(theWindow(), name, 'zip'), a),
  zipImport: a => zipImport(() => output.pickZip(theWindow()), a),
} satisfies Partial<Handlers>;

import type { ImportResult, Manifest } from '../fenmyrZip.ts';
import type { None } from './common.ts';

export type Board = { id: string; [key: string]: unknown };

export type BoardSummary = {
  id: string;
  name: string;
  color: string;
  folder: string | null;
  parent: string | null;
  updated: number;
  // set when the board has its own vault access (not its project's): the vaults it may read, and whether AI may read them
  vaultAccess?: { vault: string; ai: boolean }[];
  // how many of the other computer's changes clash with this one's and wait to be looked at (clashes.ts)
  clashes?: number;
  // set when one of them is the other computer having taken the board out of the project, which asks Keep here or Remove here
  goneThere?: true;
  // a prototype board carries its code folder, so the library knows which folders boards already use
} & ({ kind?: never; dir?: never } | { kind: 'prototype'; dir: string });
export type Template = {
  id: string;
  name: string;
  // the format its cards were written in (src/shared/boardFormat.ts)
  v?: number;
  desc?: string;
  mode?: string;
  cards: unknown[];
  [key: string]: unknown;
};

// a file the host couldn't parse and moved out of the way (src/host/util.ts): its name, what it held, and when. Or a
// linked repo's boards that couldn't all be put back after git ran (src/host/aside.ts): the folder in Fenmyr's folder that
// keeps them, and the repo, or null when it isn't one linked here
export type KeptAside =
  | { name: string; kind: 'board' | 'template' | 'folders' | 'vaults'; at: number }
  | { name: string; kind: 'repoBoards'; at: number; root: string | null; path: string };

export type BoardOps = {
  list: { args: None; result: BoardSummary[] };
  load: { args: { id: string }; result: Board | null };
  save: { args: { board: Board }; result: true };
  remove: { args: { id: string }; result: true };
  templates: { args: None; result: Template[] };
  saveTemplate: { args: { template: Template }; result: true };
  removeTemplate: { args: { id: string }; result: true };
  // the page's library file (projects, folders, board order), stored as the page wrote it
  folders: { args: None; result: unknown };
  saveFolders: { args: { folders: unknown }; result: true };
  // every file kept aside, newest first
  keptAside: { args: None; result: KeptAside[] };
  export: {
    args: { x: number; y: number; w: number; h: number; name: string; pdf: boolean; scale: number };
    result: string;
  };
  saveFile: { args: { data: string; name: string; ext: string }; result: string };
  docPDF: { args: { html: string; name: string; paper: 'a4' | 'letter' }; result: string };
  mediaBegin: { args: { ext: string }; result: string };
  mediaChunk: { args: { name: string; data: string }; result: true };
  mediaEnd: { args: { name: string }; result: string };
  // a picture or a sound as a data: URL, kept as a file named by what is in it; answers with the file's address
  mediaKeep: { args: { data: string }; result: string };
  // removes the media files that no board, no template and none of these addresses uses
  mediaSweep: { args: { keep: string[] }; result: true };
  // why this computer lacks a picture: tooBig when a linked repo holds the note left in place of one over the repo's size
  // limit (src/shared/repos.ts), unknown for any other reason
  pictureGone: { args: { name: string }; result: { kind: 'tooBig' | 'unknown' } };
  // for a project's commit question: each picture its repo's boards name that stays on this computer for its size, with
  // the boards that name it, and the boards in the repo that no commit of the branch has held. Both empty for a folder
  // that isn't a linked project's repo
  commitNotes: {
    args: { root: string };
    result: { tooBig: { name: string; boards: string[] }[]; firstTime: string[] };
  };
  // the stripped boards and the manifest that names them and their videos; the host asks where to save, streams the zip
  // there, and answers with its path, or null when they changed their mind
  zipExport: { args: { name: string; manifest: Manifest; boards: Board[] }; result: string | null };
  // a Fenmyr zip, by path when one was dropped or by the open dialog when not; null when they changed their mind
  zipImport: { args: { path?: string }; result: ImportResult | null };
};

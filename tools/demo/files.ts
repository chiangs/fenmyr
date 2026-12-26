// Where the demo project's data is, and how it is drafted: web/demo/ holds a manifest, a file for each board and the
// pictures, in the shape of an unzipped project export, so the app fetches them when the demo is added and the tests and
// tools read the same files from disk. The boards come from the modules in tools/demo/boards/, in reading order.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mediaUsed } from '../../src/shared/fenmyrStrip.ts';
import { FORMAT, type Manifest } from '../../src/shared/fenmyrZip.ts';
import { isRecord, type StoredBoard } from '../../src/shared/model.ts';
import { bookingFlow } from './boards/bookingFlow.ts';
import { bookingScreen } from './boards/bookingScreen.ts';
import { colours } from './boards/colours.ts';
import { feeling } from './boards/feeling.ts';
import { growAnIdea } from './boards/growAnIdea.ts';
import { howProcess } from './boards/howProcess.ts';
import { howScreens } from './boards/howScreens.ts';
import { startHere } from './boards/startHere.ts';

export const ROOT = path.resolve(import.meta.dirname, '..', '..');
export const DEMO = path.join(ROOT, 'web', 'demo');

// fixed, so a draft is the same every time; the app gives each of them a new id as the project lands
const PROJECT = { id: 'demo-project', name: 'Demo project', color: 'butter' };
export const FOLDER = { id: 'demo-boards', name: 'Boards' };

// in reading order, each board that sits inside another after the one that holds it
const MODULES: (() => StoredBoard)[] = [
  startHere,
  growAnIdea,
  colours,
  bookingFlow,
  howProcess,
  bookingScreen,
  howScreens,
  feeling,
];

// What biome gives the file, as the repo's other JSON is written. web/ is not among the files biome checks, so it is asked
// to format them as if they were in tools/demo/, where its settings apply.
export const formatted = (json: string) =>
  execFileSync(
    path.join(ROOT, 'node_modules', '.bin', 'biome'),
    ['format', `--stdin-file-path=${path.join(ROOT, 'tools', 'demo', 'file.json')}`],
    { input: json, encoding: 'utf8', cwd: ROOT },
  );

/** A board of the project as its file holds it. */
export type Filed = { id: string } & Record<string, unknown>;

/** Every board in the one folder, and one that a Canvas card of another points at with that board as its parent. */
export function placed<T extends Filed>(boards: readonly T[]): T[] {
  const holder = new Map<string, string>();
  for (const b of boards)
    for (const c of Array.isArray(b.cards) ? b.cards : [])
      if (isRecord(c) && c.type === 'canvas' && typeof c.board === 'string') holder.set(c.board, b.id);
  return boards.map(b => ({ ...b, folder: FOLDER.id, parent: holder.get(b.id) }));
}

/** The manifest for these boards: the project, its one folder, the boards in the order given and the pictures they use. */
export function manifestOf(boards: readonly Filed[]): Manifest {
  return {
    fenmyr: 'export',
    format: FORMAT,
    app: '',
    commit: null,
    changes: false,
    platform: '',
    exportedAt: '',
    root: { kind: 'project', id: PROJECT.id },
    projects: [PROJECT],
    folders: [{ ...FOLDER, project: PROJECT.id, parent: null }],
    boards: boards.map(b => b.id),
    media: mediaUsed(boards).sort(),
    left: { videos: 0, chats: false, vaultText: 0, missingCanvases: 0 },
  };
}

/** What `draft` writes, by path under web/demo/ and as the text of each file. */
export function draftFiles(): Record<string, string> {
  const boards = placed(MODULES.map(make => make()));
  const files: Record<string, string> = { 'manifest.json': JSON.stringify(manifestOf(boards)) };
  for (const b of boards) files[`boards/${b.id}.json`] = JSON.stringify(b);
  return Object.fromEntries(Object.entries(files).map(([name, json]) => [name, formatted(json)]));
}

/** Writes the draft into web/demo/, and takes out the board files it no longer has. The pictures are left as they are. */
export function writeDraft(dir = DEMO) {
  const files = draftFiles();
  fs.mkdirSync(path.join(dir, 'boards'), { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  for (const f of fs.readdirSync(path.join(dir, 'boards')))
    if (!files[`boards/${f}`]) fs.rmSync(path.join(dir, 'boards', f));
  return Object.keys(files);
}

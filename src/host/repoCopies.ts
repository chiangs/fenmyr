// What a linked project's repo holds besides its boards (#518): fenmyr/project.json, which says how the boards sit and
// which left, fenmyr/.gitattributes, which keeps git from changing their line endings, and the pictures in fenmyr/media/,
// which only the repo's boards keep there. The boards themselves are
// written where they live (boardHome.ts). Nothing here commits or pushes, and a repo folder that is missing or can't be
// written is logged and left for the next change.
import fs from 'node:fs';
import path from 'node:path';
import { goneFrom, type ProjectFile, projectFile } from '../shared/boardCopy.ts';
import { inRepoOf } from '../shared/boardHome.ts';
import type { Project } from '../shared/model.ts';
import { BOARD_HOME, TOO_BIG } from '../shared/repos.ts';
import { leaveOut, tooBig } from './bigPictures.ts';
import { boardFilesIn, type Library, moveFile, namesIn, repoBoards, repoMedia } from './boardPlaces.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import P from './paths.ts';
import { readAt } from './repoReadAt.ts';
import { isRecord, readJSONKeeping } from './util.ts';

type Gone = ProjectFile['gone'];
const ATTRIBUTES = '* -text\n';
type Why = Gone[string];
type Placed = { id: string; folder: string | null; parent: string | null };

// by repo: the boards that left its folder since its project file was last written, and why, or null for one back
const pending = new Map<string, Map<string, Why | null>>();

/** A board left a repo's folder for this reason, or came back to it (null). The project file says so when next written. */
export function noteGone(root: string, id: string, why: Why | null) {
  const had = pending.get(root) ?? new Map<string, Why | null>();
  had.set(id, why);
  pending.set(root, had);
}

/** Brings each linked project's file in step with the library and with the boards that left. */
export function projectsInStep(lib: Library, boards: readonly Placed[]) {
  for (const project of lib.projects) {
    const root = project.repo?.path;
    // a repo that is gone gets no folders made where it was
    if (!root || !fs.existsSync(root)) continue;
    try {
      projectInStep(project, root, lib, boards);
    } catch (e) {
      log('project-file-not-written', { project: project.id, ...thrownFields(e) });
    }
  }
  pending.clear();
}

const write = (file: string, text: string) => {
  let had: string | null = null;
  try {
    had = fs.readFileSync(file, 'utf8');
    // ignores on purpose: a file that isn't there yet is written
  } catch {}
  if (had === text) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

function goneIn(root: string): Gone {
  const file = readJSONKeeping(path.join(root, BOARD_HOME.project));
  return goneFrom(isRecord(file) && isRecord(file.gone) ? file.gone : {});
}

function projectInStep(project: Project, root: string, lib: Library, boards: readonly Placed[]) {
  // Until this computer has read the repo in, a folder it doesn't know is another computer's, and stays in the file.
  const read = readAt(root) !== undefined,
    kept = boards.filter(b => inRepoOf(lib, boards, b.id, project.id)),
    gone = goneIn(root),
    file = path.join(root, BOARD_HOME.project);
  for (const [id, why] of pending.get(root) ?? []) {
    if (why) gone[id] = why;
    else delete gone[id];
  }
  for (const b of kept) delete gone[b.id];
  // a clone on a system that changes line endings, as Windows' git does by default, would otherwise see every board changed
  write(path.join(root, BOARD_HOME.attributes), ATTRIBUTES);
  if (!kept.length && !Object.keys(gone).length && !fs.existsSync(file)) return;
  const mine = projectFile(lib, project, gone);
  write(file, `${JSON.stringify(read ? mine : keepingOthers(root, mine, lib), null, 2)}\n`);
}

// The project file as this computer writes it, with what the file in the repo says of folders this computer doesn't know.
function keepingOthers(root: string, mine: ProjectFile, lib: Library): ProjectFile {
  const had = readJSONKeeping(path.join(root, BOARD_HOME.project));
  if (!isRecord(had) || !Array.isArray(had.folders)) return mine;
  const known = new Set(lib.folders.map(f => f.id)),
    others = had.folders.filter(f => isRecord(f) && typeof f.id === 'string' && !known.has(f.id)),
    ids = new Set(others.map(f => (isRecord(f) ? String(f.id) : ''))),
    order = isRecord(had.order) ? had.order : {};
  return {
    ...mine,
    folders: [...mine.folders, ...others.filter(isRecord)],
    order: {
      ...mine.order,
      ...Object.fromEntries(
        Object.entries(order).flatMap(([id, list]) =>
          ids.has(id) && Array.isArray(list) ? [[id, list.filter(x => typeof x === 'string')]] : [],
        ),
      ),
    },
  };
}

/** A picture no board in the repo names any more leaves its media folder: back to Fenmyr's, where the sweep there
 *  decides, or away when Fenmyr's has it already. A board there that can't be read could be the one that names it, so
 *  then nothing moves. One over the repo's limit leaves too, with a note in its place, and a note goes with its picture's
 *  last board. */
export function sweepRepoMedia(root: string) {
  const dir = repoMedia(root);
  let files: string[];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return;
  }
  const used = new Set<string>();
  for (const f of boardFilesIn(repoBoards(root))) {
    const names = namesIn(f);
    if (!names) return;
    for (const n of names) used.add(n);
  }
  for (const name of files) {
    if (name.endsWith('.tmp')) continue;
    try {
      if (name.endsWith(TOO_BIG)) {
        if (!used.has(name.slice(0, -TOO_BIG.length))) fs.rmSync(path.join(dir, name));
        continue;
      }
      if (used.has(name)) {
        if (tooBig(path.join(dir, name))) leaveOut(root, name);
        continue;
      }
    } catch (e) {
      log('repo-picture-not-moved', { name, ...thrownFields(e) });
      continue;
    }
    const from = path.join(dir, name),
      back = path.join(P.mediaDir, name);
    try {
      if (fs.existsSync(back)) fs.rmSync(from);
      else moveFile(from, back);
    } catch (e) {
      log('repo-picture-not-moved', { name, ...thrownFields(e) });
    }
  }
}

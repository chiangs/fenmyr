import type { Folder, Project, StoredBoard } from '../../shared/model.ts';
import type { BoardSummary } from '../../shared/ops.ts';
import { uid } from '../core/base.ts';
import { appState } from '../core/state.ts';
import { chirp, say } from '../myra/say.ts';
import { rootOf } from '../repo/codeFolder.ts';
import { boardTree, renewed } from './boardTree.ts';
import { walkFolder } from './folderWalk.ts';
import { type Kind, refreshBoards, type Thing } from './rowMenu.ts';
import { boardsIn, foldersIn, saveLib, subFolders } from './tree.ts';

// A prototype's code is copied with its board, since two boards on one folder would build over each other. A copy in a
// project with no repo has nowhere to put code, so it keeps the name of the folder it came from.
async function withOwnCode(c: StoredBoard): Promise<StoredBoard> {
  const root = rootOf(c);
  if (c.kind !== 'prototype' || !root) return c;
  const { dir } = await Fenmyr.protoCopy({ fromRoot: root, dir: c.proto.dir, toRoot: root });
  return { ...c, proto: { ...c.proto, dir } };
}

// copying a board also copies the canvases inside it, so the copy doesn't share them
async function copyBoard(id: string, into: { name?: string; parent?: string; folder?: string | null } = {}) {
  const copies = renewed((await boardTree(id, Fenmyr.load)).boards, id, into).boards;
  for (const c of copies) await Fenmyr.save(await withOwnCode(c));
  return copies[0] ?? null;
}

const holdsPrototype = (f: Folder): boolean =>
  boardsIn(f.id).some(b => b.kind === 'prototype') || subFolders(f.id).some(holdsPrototype);

export async function duplicate(kind: Kind, obj: Thing) {
  try {
    await copyThing(kind, obj);
  } catch (e) {
    await refreshBoards();
    say(e instanceof Error ? e.message : String(e), 8000);
  }
}

async function copyThing(kind: Kind, obj: Thing) {
  if (kind === 'board') {
    const c = await copyBoard(obj.id, { name: `${obj.name} copy` });
    await refreshBoards();
    if (c) chirp(`Made “${c.name}” ✦`, 3500);
    return;
  }
  // copy a folder, the folders inside it and all their boards
  const copyFolder = (f0: Folder, name: string, project: string | null, parent: string | null) =>
    walkFolder<Folder, BoardSummary, Folder>(
      f0,
      { boards: f => boardsIn(f.id), subs: f => subFolders(f.id) },
      {
        folder: async (f, above) => {
          const copy: Folder = { id: uid(), name: above ? f.name : name, project, open: true },
            into = above ? above.id : parent;
          if (into) copy.parent = into;
          // a project has one Not synced, so a copy of it alone is an ordinary folder, and a copy of its project keeps it
          if (f.kind === 'prototyping' || (kind === 'project' && f.kind === 'notSynced')) copy.kind = f.kind;
          appState.folders.push(copy);
          await saveLib();
          return copy;
        },
        board: (b, into) => copyBoard(b.id, { folder: into.id }),
      },
    );
  if (kind === 'folder') await copyFolder(obj, `${obj.name} copy`, obj.project || null, obj.parent || null);
  if (kind === 'project') {
    const p: Project = { id: uid(), name: `${obj.name} copy`, open: true, ...(obj.color ? { color: obj.color } : {}) };
    appState.projects.push(p);
    await saveLib();
    for (const f0 of foldersIn(obj.id)) await copyFolder(f0, f0.name, p.id, null);
  }
  await refreshBoards();
  if (kind === 'project' && foldersIn(obj.id).some(holdsPrototype))
    return say(
      `Made “${obj.name} copy”. Its prototypes came without their code, which stays in “${obj.name}”’s repo.`,
      8000,
    );
  chirp(`Made “${obj.name} copy” ✦`, 3500);
}

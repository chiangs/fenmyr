// What a project's commit question says beyond git's list of files (#518): the pictures its boards name that stay on
// this computer for their size, and the boards in its repo that no commit of the branch has held, which are joining for
// the first time. It only reads.
import path from 'node:path';
import { BOARD_HOME, boardFile } from '../shared/repos.ts';
import { leftOut } from './bigPictures.ts';
import { boardFilesIn, linkedRoots, namesIn, repoBoards } from './boardPlaces.ts';
import { runGit } from './git.ts';

export type CommitNotes = { tooBig: { name: string; boards: string[] }[]; firstTime: string[] };

export async function commitNotes(root: string): Promise<CommitNotes> {
  if (!linkedRoots().includes(root)) return { tooBig: [], firstTime: [] };
  const big = new Map<string, string[]>(),
    ids: string[] = [];
  for (const file of boardFilesIn(repoBoards(root), false)) {
    const id = path.basename(file, '.json');
    ids.push(id);
    for (const name of namesIn(file) ?? []) if (leftOut(root, name)) big.set(name, [...(big.get(name) ?? []), id]);
  }
  // with no commit yet, git fails and every board is new
  const log = await runGit(root, [
      'log',
      '--format=',
      '--name-only',
      '--no-renames',
      '-z',
      'HEAD',
      '--',
      BOARD_HOME.boards,
    ]),
    held = new Set(log.code === 0 ? log.out.toString('utf8').split(/[\0\n]/) : []);
  return {
    tooBig: [...big].map(([name, boards]) => ({ name, boards })),
    firstTime: ids.filter(id => !held.has(boardFile(id))),
  };
}

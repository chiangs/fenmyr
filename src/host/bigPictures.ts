// Pictures too big for a repo (#518). A picture over REPO_PICTURE_MAX stays in Fenmyr's media folder on the computer it
// was added on and is never put in a repo's media folder, so GitHub never refuses a push for it. The repo holds a small
// note in its place, which tells the other computers why their copy of the board lacks it.
import fs from 'node:fs';
import path from 'node:path';
import { overRepoLimit, REPO_PICTURE_MAX_WORDS, TOO_BIG } from '../shared/repos.ts';
import { findMedia, isFile, linkedRoots, moveFile, repoMedia } from './boardPlaces.ts';
import P from './paths.ts';

const sizeOf = (file: string) => {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
};
/** Whether a picture's file is over the repo's limit. Exactly the limit goes in. */
export const tooBig = (file: string) => overRepoLimit(sizeOf(file));
export const noteFile = (root: string, name: string) => path.join(repoMedia(root), `${name}${TOO_BIG}`);
const NOTE = `This picture is over ${REPO_PICTURE_MAX_WORDS}, so it stays on the computer it was added on and isn't pushed.\n`;

/** Keeps a picture over the limit out of a repo, with the note in its place. One the repo already has goes back to
 *  Fenmyr's folder, or away when Fenmyr's has it too: its name is its content's hash, so the two are the same. */
export function leaveOut(root: string, name: string) {
  const there = path.join(repoMedia(root), name),
    here = path.join(P.mediaDir, name);
  if (isFile(there)) {
    if (isFile(here)) fs.rmSync(there);
    else moveFile(there, here);
  }
  const note = noteFile(root, name);
  if (isFile(note)) return;
  fs.mkdirSync(path.dirname(note), { recursive: true });
  fs.writeFileSync(note, NOTE);
}

/** Whether a repo leaves this picture out for its size: the note is there and the picture isn't. */
export const leftOut = (root: string, name: string) =>
  isFile(noteFile(root, name)) && !isFile(path.join(repoMedia(root), name));

/** Why this computer lacks a picture: too big, when a linked repo holds the note left in its place, and unknown for any
 *  other reason, as for one that is here but couldn't be shown. */
export function pictureGone(name: string): { kind: 'tooBig' | 'unknown' } {
  if (findMedia(name)) return { kind: 'unknown' };
  return linkedRoots().some(root => isFile(noteFile(root, name))) ? { kind: 'tooBig' } : { kind: 'unknown' };
}

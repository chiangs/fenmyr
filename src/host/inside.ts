// Where git's paths and the system's meet. Git writes / on every system and Node writes \\ on Windows, so each is turned to
// one form where it enters: a folder as the system writes it, and a path inside a repo with /.
import fs from 'node:fs';
import path from 'node:path';

/** Whether a file is inside a folder. The folder itself isn't. */
export function isInside(folder: string, file: string) {
  const rel = path.relative(folder, file);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

/** A file's place in a folder, with / as git writes it. */
export const gitPath = (folder: string, file: string) => path.relative(folder, file).split(path.sep).join('/');

/** A folder's own path, whatever it was reached by: a link, a short name (RUNNER~1) or other capitals. One that isn't
 *  there is as it was asked for. */
export function realFolder(folder: string) {
  try {
    return fs.realpathSync.native(folder);
  } catch {
    return path.resolve(folder);
  }
}

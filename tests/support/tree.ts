import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** What a folder holds, to compare two moments: each file by name and what is in it, one to a line. Empty when there is no
 *  folder. */
export function fingerprint(dir: string): string {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .map(e => {
        const body = e.isFile()
          ? crypto
              .createHash('sha1')
              .update(fs.readFileSync(path.join(dir, e.name)))
              .digest('hex')
          : '';
        return `${e.name} ${e.isDirectory() ? 'folder' : body}`;
      })
      .sort()
      .join('\n');
  } catch {
    return '';
  }
}

/** The names in a folder, sorted. */
export function listing(dir: string): string[] {
  try {
    return fs.readdirSync(dir).sort();
  } catch {
    return [];
  }
}

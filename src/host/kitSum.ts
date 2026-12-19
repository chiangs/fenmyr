// The sum of the process kit's code, which src/kit/process/kit.json records beside the kit's version. tools/kit-stamp.ts
// raises the version whenever the sum changes, so a prototype holding an older kit can be told there is a newer one.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** The kit's files that are not its code: the stamp itself, and the flow and controls each prototype writes its own. */
const KIT_DATA = ['kit.json', 'flow.json', 'tweaks.json'];

/** Every file under `dir`, by its path from `dir` with `/` between folders, skipping dot files such as a .DS_Store. */
export function readKit(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (rel: string) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(r);
      else if (e.isFile()) out[r] = fs.readFileSync(path.join(dir, r), 'utf8');
    }
  };
  walk('');
  return out;
}

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

/** A short sha256 over the kit's code: each file's path and the hash of its words, in path order, leaving out KIT_DATA.
 *  Line ends are taken as \n, so a checkout that writes \r\n gets the same sum. */
export function kitSum(files: Record<string, string>): string {
  const lines = Object.keys(files)
    .filter(f => !KIT_DATA.includes(f))
    .sort()
    .map(f => `${sha((files[f] ?? '').replace(/\r\n/g, '\n'))}  ${f}\n`);
  return sha(lines.join('')).slice(0, 16);
}

// Notices boards that came, went or changed from outside Fenmyr (Claude Code, a copied file, git in a terminal), in
// Fenmyr's folder and in each linked repo's, so the library shows them without a restart. A file Fenmyr itself wrote or
// took away is not news (boardPlaces.ts keeps what it last left of each). A repo board changed from outside is named, so
// an open one can take the change in (boardOutside.ts).
import fs from 'node:fs';
import path from 'node:path';
import { isAside } from './aside.ts';
import { heardOutside } from './boardOutside.ts';
import { boardDirs, fromOutside, inRepo, isFile, rootOf } from './boardPlaces.ts';
import { isInside } from './inside.ts';

let heard: ((ids: string[]) => void) | null = null;
const watching = new Map<string, fs.FSWatcher>();
const touched = new Set<string>();
let tick: NodeJS.Timeout | undefined;
const LOOK_MS = 500;

function look() {
  const files = [...touched];
  touched.clear();
  // while git runs in a repo with its boards aside, its files are git's: they are looked at once the boards are back,
  // when those put back are Fenmyr's own again
  const later = files.filter(f => f !== '' && inRepo(f) && isAside(rootOf(f)));
  if (later.length) {
    for (const f of later) touched.add(f);
    tick = setTimeout(look, LOOK_MS);
  }
  // every other file is looked at, so each change is taken as seen and told once
  const news = files.filter(f => !later.includes(f) && (f === '' || fromOutside(f)));
  if (!news.length) return;
  const changed = news.filter(f => f !== '' && inRepo(f) && isFile(f));
  for (const f of changed) heardOutside(f);
  heard?.(changed.map(f => path.basename(f, '.json')));
}

/** Watches the folders boards are in from now on; `onChange` hears of a change from outside, with the repo boards whose
 *  file changed. */
export function watchBoards(onChange: (ids: string[]) => void) {
  heard = onChange;
  rewatch();
}

/** Lets go of the folders watched inside this one until the next rewatch(). Windows won't move a folder to the trash, or
 *  rename it, while one inside it is watched. */
export function unwatch(folder: string) {
  for (const [dir, w] of watching)
    if (isInside(folder, dir)) {
      w.close();
      watching.delete(dir);
    }
}

/** The folders boards can be in changed: a project was linked or let go, or a repo's boards folder was made. */
export function rewatch() {
  if (!heard) return;
  const dirs = new Set(boardDirs());
  for (const [dir, w] of watching)
    if (!dirs.has(dir)) {
      w.close();
      watching.delete(dir);
    }
  for (const dir of dirs) {
    if (watching.has(dir) || !fs.existsSync(dir)) continue;
    try {
      const w = fs.watch(dir, (_event, name) => {
        if (name === null) touched.add('');
        else if (name.endsWith('.json')) touched.add(path.join(dir, name));
        else return;
        clearTimeout(tick);
        tick = setTimeout(look, LOOK_MS);
      });
      // a folder taken away from under the watch ends it; it is watched again when it is back
      w.on('error', () => {
        w.close();
        watching.delete(dir);
      });
      // the app's window keeps it running; a watch alone doesn't
      w.unref();
      watching.set(dir, w);
      // ignores on purpose: a folder that can't be watched only means a change from outside shows after a restart
    } catch {}
  }
}

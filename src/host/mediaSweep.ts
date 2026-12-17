// The sweep of Fenmyr's media folder (storage.ts runs it once no repo's boards are aside).
import fs from 'node:fs';
import path from 'node:path';
import { boardFilesIn, linkedRoots, namesIn, repoBoards, repoMedia } from './boardPlaces.ts';
import { originalsLeft } from './oldPictures.ts';
import P from './paths.ts';
import { sweepRepoMedia } from './repoCopies.ts';

const jsonFiles = (dir: string) => fs.readdirSync(dir).filter(f => f.endsWith('.json'));
// what keepAside leaves of a file that didn't parse; no list reads these, but the sweep must still honour what they name
const keptFiles = (dir: string) => fs.readdirSync(dir).filter(f => /\.json\.bad-\d+$/.test(f));

// Removes the files nothing uses, except those written in the last two days. `keep` is what only the page knows of: the
// cards last copied and the stamps on the wheel. It is asked for once, as the page starts, when there is nothing to undo.
// Each linked repo's media folder is swept first, which sends what its boards no longer name back here to be judged.
export function sweepUnused(keep: readonly string[]) {
  const roots = linkedRoots();
  for (const root of roots) sweepRepoMedia(root);
  let files: string[] = [];
  try {
    files = fs.readdirSync(P.mediaDir);
  } catch {
    return;
  }
  if (!files.length) return;
  // one unreadable file or folder could be the only one that names a file, so then nothing is deleted
  let used = keep.join('\n');
  // what a repo's boards name that the repo lacks is still needed here; what it has is the repo's, and goes from here
  const wanted = new Set<string>(),
    inRepos = new Set<string>();
  // what only the originals kept for 30 days name stays here unless a repo has it, where it is found as well
  let kept = '';
  try {
    for (const dir of [P.boardsDir, P.templatesDir])
      for (const f of [...jsonFiles(dir), ...keptFiles(dir)]) used += fs.readFileSync(path.join(dir, f), 'utf8');
    for (const f of boardFilesIn(P.hereDir)) used += fs.readFileSync(f, 'utf8');
    for (const f of originalsLeft()) kept += fs.readFileSync(f, 'utf8');
    for (const root of roots) {
      // a repo folder that is away (a drive not plugged in) may name anything
      if (!fs.existsSync(root)) return;
      const have = new Set(fs.existsSync(repoMedia(root)) ? fs.readdirSync(repoMedia(root)) : []),
        dir = repoBoards(root),
        boards = fs.existsSync(dir) ? [...jsonFiles(dir), ...keptFiles(dir)] : [];
      for (const f of boards) {
        const names = namesIn(path.join(dir, f));
        if (!names) return;
        for (const n of names) if (!have.has(n)) wanted.add(n);
      }
      for (const n of have) inRepos.add(n);
    }
  } catch {
    return;
  }
  const old = Date.now() - 2 * 86400 * 1000;
  for (const f of files)
    if (!used.includes(f) && !wanted.has(f) && (inRepos.has(f) || !kept.includes(f))) {
      try {
        const full = path.join(P.mediaDir, f);
        if (fs.statSync(full).mtimeMs < old) fs.rmSync(full);
        // ignores on purpose: a file that can't be removed stays until the next sweep
      } catch {}
    }
}

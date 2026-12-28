// A process prototype's copy of the kit read against the app's, and brought up to it when its owner says so. The kit is
// passed in, so nothing here needs the app and Node can run it.

import fs from 'node:fs';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import type { KitState } from '../shared/ops.ts';
import { status } from './git.ts';
import { isInside } from './inside.ts';
import { KIT_FILE, kitPlan, kitState, kitVersion } from './kitPlan.ts';
import { FLOW_FILE, fileNow } from './processFiles.ts';
import { inRepo } from './prototypes.ts';

// the files under the kit's own folders in the prototype, by path inside it
function kitDirFiles(folder: string) {
  const out: string[] = [];
  const walk = (rel: string) => {
    const at = path.join(folder, rel);
    if (!fs.existsSync(at)) return;
    for (const e of fs.readdirSync(at, { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(r);
      else out.push(r);
    }
  };
  walk('src/engine');
  walk('src/views');
  return out;
}

export async function kitStateOf(root: string, dir: string, kit: Record<string, string>): Promise<KitState> {
  const repo = await inRepo(root, dir),
    folder = path.join(repo, dir);
  if (!fs.existsSync(path.join(folder, FLOW_FILE))) return { kind: 'none' };
  const have = kitVersion(fileNow(folder, KIT_FILE)),
    ready = kitVersion(kit[KIT_FILE]);
  if (have >= ready) return kitState(have, ready, kit, []);
  const s = await status(repo);
  const changed = s.kind === 'repo' ? s.changed : [];
  const dirty = changed.filter(c => c.path.startsWith(`${dir}/`)).map(c => c.path.slice(dir.length + 1));
  const never = changed.some(c => c.path === `${dir}/${KIT_FILE}` && c.change === 'untracked');
  return kitState(have, ready, kit, dirty, never);
}

const REFUSED: Record<Exclude<KitState['kind'], 'older'>, string> = {
  none: 'This prototype isn’t a process, so it has no process engine to update.',
  current: 'This prototype’s process engine is already the newest.',
  newer: 'This prototype’s process engine is newer than this copy of Fenmyr’s.',
  changed: 'Some of the process engine’s files have changes that aren’t committed. Commit or undo them first.',
  uncommitted: 'This prototype hasn’t been committed yet. Commit it first, so the update can be undone.',
};

// a removed file's folders, as far up as the prototype's src/, while they are left empty
function pruneUp(folder: string, file: string) {
  const top = path.join(folder, 'src');
  for (let up = path.dirname(file); isInside(top, up) && !fs.readdirSync(up).length; up = path.dirname(up))
    fs.rmdirSync(up);
}

/** Writes the kit's files over the prototype's, but for its flow, controls and board, and removes what an older kit left
 *  in the kit's own folders. Refused, with nothing changed, unless the prototype's kit is older and those files are
 *  committed. */
export async function updateKit(root: string, dir: string, kit: Record<string, string>) {
  const state = await kitStateOf(root, dir, kit);
  if (state.kind !== 'older') throw new HostError('refused', REFUSED[state.kind]);
  const folder = path.join(await inRepo(root, dir), dir),
    { write, remove } = kitPlan(kit, kitDirFiles(folder));
  for (const p of remove) {
    const f = path.join(folder, p);
    fs.rmSync(f, { force: true });
    pruneUp(folder, f);
  }
  for (const p of write) {
    const f = path.join(folder, p);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, kit[p] ?? '');
  }
  return { kind: 'updated' as const, written: write.length, removed: remove.length };
}

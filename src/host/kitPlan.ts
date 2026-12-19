// Bringing a process prototype's copy of the kit up to the app's: which kit a prototype has, which of its files an
// update writes and which it removes, and where its kit stands. Pure but for reading a kit from a folder, so Node tests it.
import type { KitState } from '../shared/ops.ts';
import { readKit as kitIn } from './kitSum.ts';
import { BOARD_FILE, FLOW_FILE, TWEAKS_FILE } from './processFiles.ts';

export const KIT_FILE = 'src/kit.json';
// the person's process and controls, which a build writes: the kit only starts them
const KEPT = [FLOW_FILE, TWEAKS_FILE, BOARD_FILE];
// the folders that are the kit's alone, so a file there the kit doesn't have is one an older kit left
const KIT_DIRS = ['src/engine/', 'src/views/'];

/** The kit in a folder as the files a process prototype holds: each lands in its src/ at the same path. */
export const readKit = (base: string): Record<string, string> =>
  Object.fromEntries(Object.entries(kitIn(base)).map(([p, text]) => [`src/${p}`, text]));

/** A kit's version, `v` in its kit.json. A prototype made before there was one, or whose file doesn't read, is version 1,
 *  as the first kit was. */
export function kitVersion(text: string | undefined): number {
  try {
    const j: unknown = text === undefined ? null : JSON.parse(text);
    const v = typeof j === 'object' && j !== null && 'v' in j ? j.v : null;
    return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 1;
  } catch {
    return 1;
  }
}

/** Whether an update would write or remove this path, inside the prototype's folder. */
const kitTouches = (kit: Record<string, string>, p: string) =>
  !KEPT.includes(p) && (p in kit || KIT_DIRS.some(d => p.startsWith(d)));

/** What an update does to a prototype holding `present` (paths inside its folder): the kit's files it writes, with
 *  kit.json last so a write cut short leaves the old version to offer again, and the files in the kit's own folders that
 *  the kit no longer has, which it removes. */
export function kitPlan(kit: Record<string, string>, present: readonly string[]) {
  const write = Object.keys(kit)
    .filter(p => !KEPT.includes(p))
    .sort((a, b) => Number(a === KIT_FILE) - Number(b === KIT_FILE));
  const remove = present.filter(p => !(p in kit) && kitTouches(kit, p));
  return { write, remove };
}

/** Where a prototype's kit stands: `dirty` are the paths inside its folder with changes git hasn't committed, of which
 *  only those an update would touch count, and only when the app's kit is newer. `never`: its kit.json has never been
 *  committed, so neither has the kit, and an update couldn't be undone. */
export function kitState(
  have: number,
  ready: number,
  kit: Record<string, string>,
  dirty: readonly string[],
  never = false,
): KitState {
  if (have === ready) return { kind: 'current' };
  if (have > ready) return { kind: 'newer' };
  if (never) return { kind: 'uncommitted', have, ready };
  const files = dirty.filter(p => kitTouches(kit, p)).sort();
  return files.length ? { kind: 'changed', have, ready, files } : { kind: 'older', have, ready };
}

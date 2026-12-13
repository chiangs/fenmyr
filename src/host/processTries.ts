import path from 'node:path';
import { parseFlow } from '../kit/process/engine/parse.ts';
import { readTries } from '../kit/process/engine/readTries.ts';
import type { Try } from '../kit/process/engine/tries.ts';
import { triesMade } from '../kit/process/engine/triesMade.ts';
import { controlValues, withTweaks } from '../kit/process/engine/tweaks.ts';
import { HostError } from '../shared/hostError.ts';
import { readTriedChanges, type TriedChange } from '../shared/triedChanges.ts';
import { FLOW_FILE, fileNow, parsedJson, TWEAKS_FILE } from './processFiles.ts';
import { atCommit } from './prototypes.ts';

/** The changes a process build was sent to put on the board, each as the person saw it beside the kit's description of it. */
export type Asked = { tried: TriedChange[]; tries: Try[] };

/** Reads what a window sent as a build's `tries`, where it enters: none when it sent none, and a call that can't be read,
 *  because a list that isn't one or a change the kit can't read would never be checked, is refused. */
export function readAsked(x: unknown): Asked | null {
  if (x === undefined || x === null) return null;
  const read = readTriedChanges(x),
    tries = read.kind === 'ok' ? readTries(read.tries.map(t => t.try)) : null;
  if (read.kind !== 'ok' || !tries)
    throw new HostError('bad-args', 'The changes to check the build against couldn’t be read.');
  return { tried: read.tries, tries };
}

// the flow as the prototype's controls set it, from the text of its two files, or null where either doesn't read
function flowOf(flow: string | undefined, tweaks: string | undefined) {
  const parsed = parseFlow(parsedJson(flow));
  return parsed.kind === 'ok' ? withTweaks(parsed.flow, controlValues(parsedJson(tweaks))).flow : null;
}

/** The changes the build left unmade: its flow as it is now, controls and all, against the flow it started from. Nothing
 *  when either doesn't read, since there is nothing to compare. A change with the same wording stays in the order it was
 *  sent. */
export async function missedTries(root: string, dir: string, snap: string, asked: Asked): Promise<TriedChange[]> {
  const folder = path.join(root, dir),
    was = await atCommit(root, dir, snap, [FLOW_FILE, TWEAKS_FILE]),
    before = flowOf(was[FLOW_FILE], was[TWEAKS_FILE]),
    after = flowOf(fileNow(folder, FLOW_FILE), fileNow(folder, TWEAKS_FILE));
  if (!before || !after) return [];
  const { missed } = triesMade(before, asked.tries, after);
  return asked.tried.filter((_, i) => missed.some(t => t === asked.tries[i]));
}

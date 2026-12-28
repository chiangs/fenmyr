import fs from 'node:fs';
import path from 'node:path';
import { readBoardBrief } from '../kit/process/engine/board.ts';
import { unasked } from '../kit/process/engine/unasked.ts';
import type { UnaskedNote } from '../shared/unasked.ts';
import { BOARD_FILE, FLOW_FILE, fileNow, PROCESS_FILES, parsedJson, TWEAKS_FILE } from './processFiles.ts';
import { atCommit } from './prototypes.ts';
import { filesSince, snapshot } from './snapshots.ts';

// `value` written as `text` was: its indent and its last line end, so a file put back keeps its layout
const dump = (text: string | undefined, value: unknown) => {
  const indent = text === undefined ? 2 : /\n([ \t]+)\S/.exec(text)?.[1];
  return `${JSON.stringify(value, null, indent)}\n`;
};

/** Checks a process build that has just been put to its three files (src/flow.json, src/tweaks.json and the board it was
 *  sent) against the build before it, and puts back what no changed card and nothing in the request asked for: the parts
 *  of its flow that changed with their cards as they were, the order of a step's moves, any case or control it dropped,
 *  and, from any build, a number no card or request gave. Before it does, the build's own files are saved with a
 *  snapshot, which the note keeps so Keep the build's version can bring them back. Null when there is nothing to say:
 *  files that can't be read, or nothing unasked. */
export async function putBackUnasked(
  root: string,
  dir: string,
  snap: string,
  request: string,
): Promise<UnaskedNote | null> {
  const folder = path.join(root, dir),
    was = await atCommit(root, dir, snap, PROCESS_FILES);
  // a first build has no board before it: every card is then new, so only a number nobody gave is put back
  const before = readBoardBrief(parsedJson(was[BOARD_FILE])) ?? { v: 1 as const, cards: [] },
    after = readBoardBrief(parsedJson(fileNow(folder, BOARD_FILE)));
  if (!after) return null;
  const texts = { flow: fileNow(folder, FLOW_FILE), tweaks: fileNow(folder, TWEAKS_FILE) };
  const found = unasked(
    { board: before, flow: parsedJson(was[FLOW_FILE]), tweaks: parsedJson(was[TWEAKS_FILE]) },
    { board: after, flow: parsedJson(texts.flow), tweaks: parsedJson(texts.tweaks) },
    request,
  );
  const parts = found.parts.map(({ part, id, words }) => ({ part, id, words }));
  if (!parts.length) return null;
  if (found.unread) return { kind: 'unread', parts };
  const commit = await snapshot(root, dir),
    files = (await filesSince(root, dir, snap)).flatMap(f => (f.kind === 'text' ? [f] : []));
  if ('flow' in found) fs.writeFileSync(path.join(folder, FLOW_FILE), dump(texts.flow, found.flow));
  if ('tweaks' in found) fs.writeFileSync(path.join(folder, TWEAKS_FILE), dump(texts.tweaks, found.tweaks));
  return { kind: 'back', parts, commit, files };
}

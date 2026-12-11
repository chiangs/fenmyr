import fs from 'node:fs';
import path from 'node:path';
import { readBoardBrief } from '../kit/process/engine/board.ts';
import { unasked } from '../kit/process/engine/unasked.ts';
import type { UnaskedNote } from '../shared/unasked.ts';
import { BOARD_FILE, FLOW_FILE, PROCESS_FILES, TWEAKS_FILE } from './processFiles.ts';
import { atCommit, filesSince, snapshot } from './prototypes.ts';

// parsed JSON, or undefined where there is none or it doesn't parse: the check then has nothing to compare
const json = (text: string | undefined): unknown => {
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
};

// the file as the builder wrote it, or undefined where it isn't there
const now = (folder: string, file: string) => {
  try {
    return fs.readFileSync(path.join(folder, file), 'utf8');
  } catch {
    return undefined;
  }
};

// `value` written as `text` was: its indent and its last line end, so a file put back keeps its layout
const dump = (text: string | undefined, value: unknown) => {
  const indent = text === undefined ? 2 : /\n([ \t]+)\S/.exec(text)?.[1];
  return `${JSON.stringify(value, null, indent)}\n`;
};

/** Checks a process build that has just been put to its three files (src/flow.json, src/tweaks.json and the board it was
 *  sent) against the build before it, and puts back what no changed card and nothing in the request asked for: the parts of its flow that changed
 *  with their cards as they were, the order of a step's moves, and any case or control it dropped. Before it does, the
 *  build's own files are saved with a snapshot, which the note keeps so Keep the build's version can bring them back.
 *  Null when there is nothing to say: no build before it to compare with, files that can't be read, or nothing unasked. */
export async function putBackUnasked(
  root: string,
  dir: string,
  snap: string,
  request: string,
): Promise<UnaskedNote | null> {
  const folder = path.join(root, dir),
    was = await atCommit(root, dir, snap, PROCESS_FILES);
  const before = readBoardBrief(json(was[BOARD_FILE])),
    after = readBoardBrief(json(now(folder, BOARD_FILE)));
  if (!before || !after) return null;
  const texts = { flow: now(folder, FLOW_FILE), tweaks: now(folder, TWEAKS_FILE) };
  const found = unasked(
    { board: before, flow: json(was[FLOW_FILE]), tweaks: json(was[TWEAKS_FILE]) },
    { board: after, flow: json(texts.flow), tweaks: json(texts.tweaks) },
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

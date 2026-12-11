import fs from 'node:fs';
import path from 'node:path';
import { readBoardBrief } from '../kit/process/engine/board.ts';
import { HostError } from '../shared/hostError.ts';

/** The files a process build may change, by path inside the prototype's folder: its flow, its controls and the board it
 *  was sent. The rest of the prototype is the kit and the look every build of it keeps. */
export const PROCESS_FILES = ['src/flow.json', 'src/tweaks.json', 'src/board.json'];

/** Writes src/board.json in the prototype's folder: the cards a process build is sent, as the builder reads them, in the
 *  order they were sent. `cards` is the JSON list the builder is given, or '' when it is given none. */
export function writeBoard(folder: string, cards: string) {
  const unread = new HostError('bad-args', 'The cards for this build couldn’t be read.');
  let sent: unknown;
  try {
    sent = JSON.parse(cards || '[]');
  } catch {
    throw unread;
  }
  const brief = readBoardBrief({ v: 1, cards: sent });
  if (!brief) throw unread;
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'src', 'board.json'), `${JSON.stringify(brief, null, 2)}\n`);
}

import fs from 'node:fs';
import path from 'node:path';
import { readBoardBrief } from '../kit/process/engine/board.ts';
import { parseFlow } from '../kit/process/engine/parse.ts';
import { HostError } from '../shared/hostError.ts';

/** The files a process build may change, by path inside the prototype's folder: its flow, its controls and the board it
 *  was sent. The rest of the prototype is the kit and the look every build of it keeps. */
export const FLOW_FILE = 'src/flow.json';
export const TWEAKS_FILE = 'src/tweaks.json';
export const BOARD_FILE = 'src/board.json';
export const PROCESS_FILES = [FLOW_FILE, TWEAKS_FILE, BOARD_FILE];

/** What the person checks the process against, which no build writes: it is outside PROCESS_FILES, so a build's change to it
 *  is put back, and outside src/, so the kit never brings one and the preview never bundles it. The readings of the board
 *  they said are right and the cases they wrote with the ends they expect are kept here (processChecks.ts). */
export const CHECKS_DIR = 'checks';
export const READ_BACK_FILE = `${CHECKS_DIR}/read-back.json`;
export const OWN_CASES_FILE = `${CHECKS_DIR}/cases.json`;

/** Parsed JSON, or undefined where there is none or it doesn't parse: a check then has nothing to compare. */
export const parsedJson = (text: string | undefined): unknown => {
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** A file of the prototype's folder as it is now, or undefined where it isn't there. */
export const fileNow = (folder: string, file: string) => {
  try {
    return fs.readFileSync(path.join(folder, file), 'utf8');
  } catch {
    return undefined;
  }
};

/** True when the prototype's flow is blank, a name and no parts, as the kit starts it. A process build that leaves it so
 *  wrote no process. A flow that is missing or doesn't read is not blank: it has its own problem for the preview to say. */
export const flowIsBlank = (folder: string) => parseFlow(parsedJson(fileNow(folder, FLOW_FILE))).kind === 'empty';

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

import path from 'node:path';
import { readBoardBrief } from '../kit/process/engine/board.ts';
import { parseFlow } from '../kit/process/engine/parse.ts';
import { misreadWires } from '../kit/process/engine/wireReading.ts';
import { MAX_MISREAD, type Misread } from '../shared/misreadWires.ts';
import { BOARD_FILE, FLOW_FILE, fileNow, parsedJson } from './processFiles.ts';

/** The wires of the board a process build was sent that the flow it left reads wrongly (a dashed one as a path every case
 *  takes, a flow one as no path, a hierarchy one as a path), the first few. Nothing when the board or the flow doesn't
 *  read, since there is nothing to compare. */
export function misreadIn(root: string, dir: string): Misread[] {
  const folder = path.join(root, dir),
    board = readBoardBrief(parsedJson(fileNow(folder, BOARD_FILE))),
    flow = parseFlow(parsedJson(fileNow(folder, FLOW_FILE)));
  return board && flow.kind === 'ok' ? misreadWires(board, flow.flow).slice(0, MAX_MISREAD) : [];
}

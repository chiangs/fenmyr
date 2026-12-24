import fs from 'node:fs';
import path from 'node:path';
import { type Card, isRecord, parseBoard, type Wire } from '../../src/shared/model.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const BOARDS = 'web/demo/boards';

/** A demo board as the tests read it: its file from the root of the repo, as the file holds it and as the app reads it. */
export type DemoBoard = {
  file: string;
  raw: Record<string, unknown>;
  id: string;
  name: string;
  /** What its strings say, a line of the file to each line. */
  words: string;
  cards: Card[];
  tray: Card[];
  wires: Wire[];
};

/** The files of the demo project's boards, from the root of the repo. */
export const demoBoardFiles = () =>
  fs
    .readdirSync(path.join(ROOT, BOARDS))
    .filter(f => f.endsWith('.json'))
    .sort()
    .map(f => `${BOARDS}/${f}`);

/** Every board of the demo project, read as the app reads a board file. */
export const demoBoards = (): DemoBoard[] =>
  demoBoardFiles().map(file => {
    const body = fs.readFileSync(path.join(ROOT, file), 'utf8'),
      raw: unknown = JSON.parse(body),
      board = parseBoard(raw);
    if (!board || !isRecord(raw)) throw new Error(`${file} is not a board this build reads`);
    return {
      file,
      raw,
      words: boardWords(body).join('\n'),
      id: board.id,
      name: board.name ?? board.id,
      cards: board.cards ?? [],
      tray: board.tray ?? [],
      wires: [...(board.wires ?? []), ...(board.trayWires ?? [])],
    };
  });

// every string of a line, keys included: matching them one after the other keeps each quote with its own string
const STRINGS = /"(?:[^"\\]|\\.)*"/g;

/** The lines of a board file with everything blanked but the words its strings hold, every string the file has but a key, so a
 *  test reads what a person is told on a card or a wire and not the names around it. A line keeps its number, so a test can
 *  name `web/demo/boards/grow-an-idea.json:41`; a line break inside a card's words is a space. */
export function boardWords(body: string): string[] {
  return body.split('\n').map(line =>
    [...line.matchAll(STRINGS)]
      .filter(m => !/^\s*:/.test(line.slice((m.index ?? 0) + m[0].length)))
      .map(m => {
        const text: unknown = JSON.parse(m[0]);
        return typeof text === 'string' ? text.replace(/\s+/g, ' ') : '';
      })
      .join(' '),
  );
}

/** What every demo board says, one board after another. */
export const demoWords = () =>
  demoBoards()
    .map(b => b.words)
    .join('\n');

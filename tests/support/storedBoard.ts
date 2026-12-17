// Reads a board as the app stored it, wherever its home is: Fenmyr's own folder, or a linked project's repo with this
// computer's part beside it, joined as the app joins them.
import fs from 'node:fs';
import path from 'node:path';
import { joinBoard } from '../../src/shared/herePart.ts';
import { BOARD_HOME } from '../../src/shared/repos.ts';

const linkedRoots = (data: string): string[] => {
  const file = path.join(data, 'fenmyr', 'folders.json');
  if (!fs.existsSync(file)) return [];
  const lib = JSON.parse(fs.readFileSync(file, 'utf8'));
  const projects: unknown[] = Array.isArray(lib?.projects) ? lib.projects : [];
  return projects.flatMap(p =>
    typeof p === 'object' && p && 'repo' in p && typeof p.repo === 'object' && p.repo && 'path' in p.repo
      ? [String(p.repo.path)]
      : [],
  );
};
const homes = (data: string) => [
  path.join(data, 'fenmyr', 'boards'),
  ...linkedRoots(data).map(r => path.join(r, BOARD_HOME.boards)),
];

/** The board's file in whichever home holds it; Fenmyr's folder first, as the app reads them. */
export function storedFile(data: string, id: string) {
  const found = homes(data)
    .map(dir => path.join(dir, `${id}.json`))
    .find(f => fs.existsSync(f));
  if (!found) throw Object.assign(new Error(`no stored board ${id}`), { code: 'ENOENT' });
  return found;
}

function readAt(data: string, file: string) {
  const text = fs.readFileSync(file, 'utf8');
  if (path.dirname(file) === path.join(data, 'fenmyr', 'boards')) return JSON.parse(text);
  const here = path.join(data, 'fenmyr', 'here', path.basename(file));
  const part = fs.existsSync(here) ? JSON.parse(fs.readFileSync(here, 'utf8')) : null;
  // through JSON again, so a test reads the joined board as loosely as it reads a parsed file
  return JSON.parse(JSON.stringify(joinBoard(JSON.parse(text), part)));
}

/** The board as the app would load it. Throws as reading a missing file does, so a wait on it keeps waiting. */
export const storedBoard = (data: string, id: string) => readAt(data, storedFile(data, id));

/** Every stored board, in every home, each once. */
export function storedBoards(data: string) {
  const seen = new Set<string>();
  return homes(data).flatMap(dir =>
    (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
      .filter(f => f.endsWith('.json') && !seen.has(f) && seen.add(f))
      .map(f => readAt(data, path.join(dir, f))),
  );
}

/** Whether any home holds the board. */
export const isStored = (data: string, id: string) =>
  homes(data).some(dir => fs.existsSync(path.join(dir, `${id}.json`)));

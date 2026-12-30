// The Beta testing board is designed by hand in the app, not placed by code, and this tool carries it between the app and
// the repo. Its data is src/web/content/betaBoard.json, one stored board such as boards/<id>.json holds, read through
// parseBoard() like any board file.
//
//   node tools/beta-board.ts zip [out.zip]    writes the board as a zip that Home → Import a zip… opens, checked by readZip
//   node tools/beta-board.ts take <board.zip> reads a board exported from the app back into betaBoard.json, formatted by biome
//
// The loop for each beta: zip, import it, finish the board by hand, export it with Export as zip…, take. `take` refuses
// what must not ship in the repo: a picture, voice memo or recorded video held inside the board, and a zip with other
// boards in it. It drops where the board sat on the computer that made it (`view`, its pan and zoom, and `folder` and
// `parent`), and gives it the file's own id, since a board made from the file gets new ids and its place in a Beta
// project anyway. Finish the board that was imported, never one made in the app on Linux or Windows, whose shortcuts are
// already spelt Ctrl+K and would ship so to a Mac. A `zip` then `take` leaves the file as it was, which is how a file in the shape this tool writes is
// told from one that is not.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appBuildOf } from '../src/shared/buildStamp.ts';
import { cardName, labelOf } from '../src/shared/cardTypes.ts';
import { without } from '../src/shared/fenmyrStrip.ts';
import { buildZip, makeManifest, REFUSALS, readZip } from '../src/shared/fenmyrZip.ts';
import { isRecord, parseBoard, type StoredBoard } from '../src/shared/model.ts';
import { storedBoard } from '../src/shared/stored.ts';

// the file's own id: a board made from it gets new ones, so this only keeps the file the same from one take to the next
const BOARD_ID = 'beta-testing';
const ROOT = path.resolve(import.meta.dirname, '..');
const FILE = path.join(ROOT, 'src', 'web', 'content', 'betaBoard.json');
const DEFAULT_ZIP = path.join(os.tmpdir(), 'Beta testing (draft).fenmyr.zip');
// held inside a board by the app on this computer, so neither travels in a file in the repo
const PER_COMPUTER = /^(data|fenmyrmedia):/;

const fail = (...lines: string[]): never => {
  console.error(lines.join('\n'));
  return process.exit(1);
};
const rel = (file: string) => {
  const near = path.relative(process.cwd(), file);
  return near && !near.startsWith('..') ? near : file;
};

// check:fast holds this file to the repo's formatter like any other JSON, so what `take` writes is what biome gives
const formatted = (json: string) =>
  execFileSync(path.join(ROOT, 'node_modules', '.bin', 'biome'), ['format', `--stdin-file-path=${FILE}`], {
    input: json,
    encoding: 'utf8',
    cwd: ROOT,
  });

function version() {
  const pkg: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  return isRecord(pkg) && typeof pkg.version === 'string' ? pkg.version : '0.0.0';
}

// What would break the board once it is made from this file, one line each. The card is named as a person would call it.
function problems(board: StoredBoard) {
  const cards = [...(board.cards ?? []), ...(board.tray ?? [])];
  const lines: string[] = [];
  const ids = new Set<string>();
  for (const c of cards) {
    const here: Record<string, unknown> = { ...c };
    const who = `${labelOf(c.type)} “${cardName(c)}” (${c.id})`;
    if (ids.has(c.id)) lines.push(`${who}: its id is used twice`);
    ids.add(c.id);
    if (c.type === 'unknown') lines.push(`${who}: this build can't read it`);
    for (const [field, value] of Object.entries(here))
      if (typeof value === 'string' && PER_COMPUTER.test(value))
        lines.push(`${who}: ${field} is a ${value.slice(0, value.indexOf(':') + 1)} URL, held inside the board`);
  }
  for (const c of cards)
    if (c.type === 'collection')
      for (const k of c.kids.filter(kid => !ids.has(kid)))
        lines.push(`${labelOf(c.type)} “${cardName(c)}” (${c.id}): holds ${k}, which is not on the board`);
  for (const w of [...(board.wires ?? []), ...(board.trayWires ?? [])])
    for (const end of [w.a, w.b])
      if (!ids.has(end)) lines.push(`Wire ${w.id}: joins ${end}, which is not on the board`);
  return lines;
}

function readBoardFile() {
  const raw: unknown = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const board = parseBoard(raw);
  if (!board || !isRecord(raw)) return fail(`${rel(FILE)} is not a board file.`);
  const size = (list: unknown) => (Array.isArray(list) ? list.length : 0);
  return { board, cards: size(raw.cards) + size(raw.tray) };
}

function zip(out: string) {
  const { board, cards } = readBoardFile();
  const bad = problems(board);
  if (bad.length) fail(`${rel(FILE)} can't be made into a board:`, ...bad.map(l => `  ${l}`));
  const stored = storedBoard(board);
  const build = appBuildOf(
    version(),
    { commit: null, changes: false, builtAt: null },
    { install: 'checkout', platform: process.platform, arch: null, electron: null, chrome: null },
  );
  const manifest = makeManifest(
    { kind: 'board', id: stored.id },
    { boards: [stored.id], media: [], left: { videos: 0, chats: false, vaultText: 0, missingCanvases: 0 } },
    build,
  );
  const bytes = buildZip(manifest, [stored]);
  // the zip is read back as the app reads one: a card it would drop, or keep as a placeholder, is a mistake in the file
  const back = readZip(bytes);
  if (!back.ok) return fail(`The zip didn't pass readZip: ${REFUSALS[back.refusal]}`);
  const [one, ...more] = back.value.boards;
  if (!one || more.length) return fail('The zip should hold exactly one board.');
  const kept = (one.cards?.length ?? 0) + (one.tray?.length ?? 0);
  if (back.value.skipped || kept !== cards) fail(`readZip kept ${kept} of the ${cards} cards in ${rel(FILE)}.`);
  if (one.cards?.some(c => c.type === 'unknown')) fail('readZip made a placeholder of a card: check its type.');
  fs.writeFileSync(out, bytes);
  console.log(`wrote ${rel(out)}: “${one.name}”, ${kept} cards, ${one.wires?.length ?? 0} wires`);
}

// the boards a board holds as canvases, and theirs in turn
function canvasesOf(root: StoredBoard, boards: readonly StoredBoard[]) {
  const held = new Set<string>();
  const walk = (b: StoredBoard) => {
    for (const c of b.cards ?? []) {
      if (c.type !== 'canvas' || !c.board || held.has(c.board) || c.board === root.id) continue;
      held.add(c.board);
      const inner = boards.find(x => x.id === c.board);
      if (inner) walk(inner);
    }
  };
  walk(root);
  return held;
}

function take(file: string) {
  const read = readZip(new Uint8Array(fs.readFileSync(file)));
  if (!read.ok) return fail(`${rel(file)}: ${REFUSALS[read.refusal]}`);
  const { manifest, boards } = read.value;
  if (manifest.root.kind !== 'board')
    fail(`${rel(file)} is the zip of a ${manifest.root.kind}. Export the board itself: right-click it, Export as zip…`);
  const root = boards.find(b => b.id === manifest.root.id);
  if (!root) return fail(`${rel(file)} doesn't hold the board it was exported from.`);
  const held = canvasesOf(root, boards);
  const extra = boards.filter(b => b.id !== root.id && !held.has(b.id));
  if (extra.length)
    fail(
      `${rel(file)} holds ${boards.length} boards, and the file takes one. Only canvases the board holds may come with it, and these are not:`,
      ...extra.map(b => `  “${b.name}” (${b.id})`),
    );
  const bad = problems(root);
  if (bad.length)
    fail(
      `${rel(file)} holds what the repo's file must not: pictures, voice memos and videos stay out of it, and every card must be one this build reads.`,
      ...bad.map(l => `  ${l}`),
      'Put them right in the app and export again.',
    );
  // a canvas card's own board is not in the file: without the link it makes a fresh one the first time it is opened
  const dropped = (root.cards ?? []).filter(c => c.type === 'canvas' && c.board).length;
  const cards = root.cards?.map(c => (c.type === 'canvas' ? without(c, ['board']) : c));
  const kept = without(root, ['view', 'folder', 'parent', ...(root.palette?.length ? [] : ['palette'])]);
  fs.writeFileSync(FILE, formatted(JSON.stringify({ ...kept, id: BOARD_ID, cards }, null, 2)));
  const count = (root.cards?.length ?? 0) + (root.tray?.length ?? 0);
  console.log(`wrote ${rel(FILE)}: “${root.name}”, ${count} cards, ${root.wires?.length ?? 0} wires`);
  if (dropped)
    console.log(`${dropped} canvas card${dropped === 1 ? '' : 's'} lost the link to their board; each opens empty.`);
  if (read.value.skipped) console.log(`${read.value.skipped} cards had no id and were left out.`);
}

const [command, arg] = process.argv.slice(2);
try {
  if (command === 'zip') zip(path.resolve(arg ?? DEFAULT_ZIP));
  else if (command === 'take' && arg) take(path.resolve(arg));
  else fail('Usage: node tools/beta-board.ts zip [out.zip]', '       node tools/beta-board.ts take <board.zip>');
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

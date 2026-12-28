// Carries the demo project between web/demo/ and the app. `zipDemo` writes it as a zip Home's Import a zip… opens, so it
// can be finished by hand in Fenmyr; `takeDemo` reads the project back from the zip the app exports and writes it into
// web/demo/ in the shape `draft` gives it: the boards keep their own ids by name, and what the app adds as it saves
// (order keys, pan and zoom, chats) is left out, since the first save sets the keys and the file holds none of the rest.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cardName, labelOf } from '../../src/shared/cardTypes.ts';
import { mediaNameIn, mediaUsed, without } from '../../src/shared/fenmyrStrip.ts';
import { jsonBytes, openZip, packZip, REFUSALS, readManifest, readZip } from '../../src/shared/fenmyrZip.ts';
import { isRecord, type StoredBoard } from '../../src/shared/model.ts';
import { DEMO, type Filed, FOLDER, formatted, manifestOf, placed } from './files.ts';

/** The files of `dir` as a zip, checked as the app checks one it opens. */
export function zipDemo(dir = DEMO): Uint8Array {
  const raw: unknown = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')),
    listed = readManifest(raw);
  if (!listed.ok) throw new Error(`${path.join(dir, 'manifest.json')} isn't a manifest: ${REFUSALS[listed.refusal]}`);
  const { boards, media } = listed.value,
    files: Record<string, Uint8Array> = { 'fenmyr.json': jsonBytes(raw) };
  for (const id of boards) {
    const board: unknown = JSON.parse(fs.readFileSync(path.join(dir, 'boards', `${id}.json`), 'utf8'));
    files[`boards/${id}.json`] = jsonBytes(board);
  }
  for (const name of media) files[`media/${name}`] = new Uint8Array(fs.readFileSync(path.join(dir, 'media', name)));
  const bytes = packZip(files),
    back = readZip(bytes);
  if (!back.ok) throw new Error(`The zip didn't pass readZip: ${REFUSALS[back.refusal]}`);
  if (back.value.boards.length !== boards.length || back.value.skipped)
    throw new Error(`readZip kept ${back.value.boards.length} of the ${boards.length} boards, or skipped cards.`);
  return bytes;
}

// every string a card holds, with the key it sits under, however deep
function strings(x: unknown, key = ''): [key: string, text: string][] {
  if (typeof x === 'string') return [[key, x]];
  if (Array.isArray(x)) return x.flatMap(v => strings(v, key));
  return isRecord(x) ? Object.entries(x).flatMap(([k, v]) => strings(v, k)) : [];
}

// What would break the project once it is made from the files, one line each. A picture is kept, as a file of its own;
// a picture inside the board, a recording or a video is not. A card with the id of another, a wire to nowhere and a
// collection's missing card are mended as the zip is read, as they are when a board opens.
function problems(b: StoredBoard, inZip: ReadonlySet<string>): string[] {
  const lines: string[] = [];
  for (const c of [...(b.cards ?? []), ...(b.tray ?? [])]) {
    const who = `${labelOf(c.type)} “${cardName(c)}” (${c.id}) in “${b.name}”`;
    if (c.type === 'unknown') lines.push(`${who}: this build can't read it`);
    if (c.type === 'canvas' && c.board && !inZip.has(c.board)) lines.push(`${who}: its board isn't in the zip`);
    for (const [key, text] of strings(c)) {
      if (text.startsWith('data:')) lines.push(`${who}: ${key} is a data: URL, held inside the board`);
      else if (text.startsWith('fenmyrmedia:') && (c.type === 'voiceMemo' || c.type === 'video'))
        lines.push(`${who}: ${key} is a recording or a video, which stays out of the files`);
    }
  }
  return lines;
}

// what a board keeps for this computer, and where the app put it (the zip leaves out a draft and the vault grants itself)
const PER_COMPUTER = ['view', 'chat', 'chats', 'clashes', 'folder', 'parent'];
// what a first save gives a board back
const ORDER_KEYS = ['ord', 'kidOrd', 'colIds', 'colOrd'];

// Each address a picture has in the zip, at the name its file has in web/demo/media/: the app names a picture by what is in
// it, so a file made there reads as that name, and the one in the folder is found by the same sum.
function namesHere(dir: string): Map<string, string> {
  const names = new Map<string, string>(),
    media = path.join(dir, 'media');
  if (!fs.existsSync(media)) return names;
  for (const f of fs.readdirSync(media)) {
    const sum = crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(media, f)))
      .digest('hex');
    names.set(`${sum}${path.extname(f)}`, f);
  }
  return names;
}

function renamedIn(v: unknown, names: ReadonlyMap<string, string>): unknown {
  if (Array.isArray(v)) return v.map(x => renamedIn(x, names));
  if (!isRecord(v)) return v;
  return Object.fromEntries(
    Object.entries(v).map(([k, x]) => {
      const was = k === 'src' || k === 'poster' ? mediaNameIn(x) : null,
        now = was ? names.get(was) : undefined;
      return [k, now ? `fenmyrmedia://media/${now}` : renamedIn(x, names)];
    }),
  );
}

// the id each board of the files has by its name, and the order they are in
function knownIn(dir: string) {
  const ids = new Map<string, string>();
  let order: string[] = [];
  try {
    const listed = readManifest(JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')));
    if (!listed.ok) return { ids, order };
    order = listed.value.boards;
    for (const id of order) {
      const file: unknown = JSON.parse(fs.readFileSync(path.join(dir, 'boards', `${id}.json`), 'utf8'));
      if (isRecord(file) && typeof file.name === 'string') ids.set(file.name, id);
    }
    // ignores on purpose: no files yet, or ones that don't read, mean every board is new
  } catch {}
  return { ids, order };
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

/** Reads the project a zip holds into `dir`. Refuses what the files must not hold, with a line for each. Returns what it
 *  wrote. */
export function takeDemo(file: string, dir = DEMO): string {
  const zip = new Uint8Array(fs.readFileSync(file)),
    read = readZip(zip);
  if (!read.ok) throw new Error(`${file}: ${REFUSALS[read.refusal]}`);
  const { manifest, boards, skipped } = read.value,
    { media } = openZip(zip, true);
  if (manifest.root.kind !== 'project')
    throw new Error(
      `${file} is the zip of a ${manifest.root.kind}. Export the project: right-click it, Export as zip…`,
    );
  if (manifest.folders.length !== 1 || manifest.folders[0]?.name !== FOLDER.name)
    throw new Error(
      `The demo has one folder, ${FOLDER.name}; the zip has ${manifest.folders.map(f => f.name).join(', ')}.`,
    );
  const inZip = new Set(boards.map(b => b.id)),
    bad = boards.flatMap(b => problems(b, inZip));
  if (bad.length) throw new Error([`${file} holds what the files must not:`, ...bad.map(l => `  ${l}`)].join('\n'));
  const called = boards.map(b => b.name ?? '');
  if (new Set(called).size !== called.length)
    throw new Error('Two boards have the same name; the files tell them by it.');

  const known = knownIn(dir),
    ids = new Map(boards.map(b => [b.id, known.ids.get(b.name ?? '') ?? slug(b.name ?? '')])),
    renames = namesHere(dir),
    clean = (c: Record<string, unknown>): Record<string, unknown> => {
      const bare = without(c, ORDER_KEYS),
        items = Array.isArray(bare.items) ? bare.items.map(i => (isRecord(i) ? without(i, ['id', 'ord']) : i)) : null,
        pointed = typeof bare.board === 'string' ? ids.get(bare.board) : undefined;
      return { ...bare, ...(items ? { items } : {}), ...(pointed ? { board: pointed } : {}) };
    };
  const made: Filed[] = boards.map(b => {
    const bare = without(b, PER_COMPUTER);
    const list = (x: unknown) => (Array.isArray(x) ? x.map(c => (isRecord(c) ? clean(c) : c)) : x);
    const board = renamedIn({ ...bare, cards: list(b.cards), tray: list(b.tray) }, renames);
    return { ...(isRecord(board) ? board : {}), id: ids.get(b.id) ?? b.id };
  });
  // the boards in the order they were in, any new ones after them, and each one inside another after the one that holds it
  const byId = new Map(placed(made).map(b => [b.id, b])),
    first = [...known.order, ...made.map(b => b.id)].filter((id, i, all) => byId.has(id) && all.indexOf(id) === i),
    ordered: Filed[] = [];
  const put = (id: string, depth = 0) => {
    const b = byId.get(id);
    if (!b || ordered.includes(b) || depth > byId.size) return;
    if (typeof b.parent === 'string') put(b.parent, depth + 1);
    ordered.push(b);
  };
  for (const id of first) put(id);

  fs.mkdirSync(path.join(dir, 'boards'), { recursive: true });
  const out = { ...Object.fromEntries(ordered.map(b => [`boards/${b.id}.json`, JSON.stringify(b)])) };
  out['manifest.json'] = JSON.stringify(manifestOf(ordered));
  for (const [name, json] of Object.entries(out)) fs.writeFileSync(path.join(dir, name), formatted(json));
  for (const f of fs.readdirSync(path.join(dir, 'boards')))
    if (!out[`boards/${f}`]) fs.rmSync(path.join(dir, 'boards', f));
  // a picture made in the app comes with the name the app gave it; one the folder has already keeps its own
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  let pictures = 0;
  for (const name of mediaUsed(ordered)) {
    const bytes = media[name];
    if (!bytes) continue;
    fs.writeFileSync(path.join(dir, 'media', name), bytes);
    pictures++;
  }
  const more = skipped ? ` ${skipped} cards had no id and were left out.` : '';
  return `wrote ${ordered.length} boards and ${pictures} new pictures into ${path.relative(process.cwd(), dir) || '.'}.${more}`;
}

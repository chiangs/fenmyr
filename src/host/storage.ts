import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Board, BoardSummary, Template } from '../shared/ops.ts';
import { readProto } from '../shared/repos.ts';
import { storedBoard, storedLibrary } from '../shared/stored.ts';
import { MIME } from './mediaTypes.ts';
import { originalsLeft, withPicturesMoved } from './oldPictures.ts';
import P from './paths.ts';
import { isRecord, jsonSafe, readJSONKeeping, writeAtomic } from './util.ts';

const safe = (v: unknown) => String(v ?? 'x').replace(/[^\p{L}\p{N}-]/gu, '');
const stringOr = <T>(v: unknown, otherwise: T) => (typeof v === 'string' ? v : otherwise);
const isBoard = (j: unknown): j is Board => isRecord(j) && typeof j.id === 'string';
const isTemplate = (t: unknown): t is Template =>
  isRecord(t) && typeof t.id === 'string' && t.id !== '' && typeof t.name === 'string' && Array.isArray(t.cards);
const jsonFiles = (dir: string) => fs.readdirSync(dir).filter(f => f.endsWith('.json'));
// what keepAside leaves of a file that didn't parse; no list reads these, but the sweep must still honour what they name
const keptFiles = (dir: string) => fs.readdirSync(dir).filter(f => /\.json\.bad-\d+$/.test(f));

// boards with pictures can be many MB, so each board's summary is kept until its file changes (same size and time = same board)
const summaries = new Map<string, { mtimeMs: number; size: number; row: BoardSummary }>();
// which vaults a board may read on its own (only those with a folder ticked), for the list in Settings → Connections → Obsidian vaults
function grantSummary(raw: unknown): Pick<BoardSummary, 'vaultAccess'> {
  if (!Array.isArray(raw)) return {};
  const out: { vault: string; ai: boolean }[] = [];
  for (const g of raw)
    if (isRecord(g) && typeof g.vault === 'string' && Array.isArray(g.folders) && g.folders.length)
      out.push({ vault: g.vault, ai: g.ai === true });
  return { vaultAccess: out };
}
export function list(): BoardSummary[] {
  let files: string[] = [];
  try {
    files = jsonFiles(P.boardsDir);
    // ignores on purpose: a boards folder that can't be read lists no boards, as it does before the first one is saved
  } catch {}
  for (const f of summaries.keys()) if (!files.includes(f)) summaries.delete(f);
  return files
    .map(f => {
      const full = path.join(P.boardsDir, f);
      let st: fs.Stats;
      try {
        st = fs.statSync(full);
      } catch {
        return null;
      }
      const known = summaries.get(f);
      if (known && known.mtimeMs === st.mtimeMs && known.size === st.size) return known.row;
      const j = readJSONKeeping(full);
      if (!isRecord(j)) return null;
      const base = {
          id: stringOr(j.id, ''),
          name: stringOr(j.name, 'Untitled'),
          color: stringOr(j.color, 'pink'),
          folder: stringOr(j.folder, null),
          parent: stringOr(j.parent, null),
          updated: st.mtimeMs / 1000,
          ...grantSummary(j.vaultAccess),
          ...(Array.isArray(j.clashes) && j.clashes.length ? { clashes: j.clashes.length } : {}),
          ...(Array.isArray(j.clashes) && j.clashes.some(c => isRecord(c) && c.kind === 'removedThere')
            ? { goneThere: true as const }
            : {}),
        },
        proto = j.kind === 'prototype' ? readProto(j.proto) : null;
      const row: BoardSummary = proto ? { ...base, kind: 'prototype', dir: proto.dir } : base;
      summaries.set(f, { mtimeMs: st.mtimeMs, size: st.size, row });
      return row;
    })
    .filter(row => row !== null)
    .sort((a, b) => b.updated - a.updated);
}
export function load(id: string): Board | null {
  const file = path.join(P.boardsDir, `${safe(id)}.json`),
    j = readJSONKeeping(file);
  return isBoard(j) ? withPicturesMoved(file, j) : null;
}
// The board files the watcher has seen, kept up to date by Fenmyr's own saves and removals, so the watcher speaks up
// only for boards that came or went from outside. null until it watches.
let known: Set<string> | null = null;

export function save(board: unknown): true {
  // a board with no id would be written as x.json, over whichever board had no id before it
  if (!isRecord(board) || typeof board.id !== 'string' || !board.id) throw new Error('bad board');
  const file = `${safe(board.id)}.json`;
  writeAtomic(path.join(P.boardsDir, file), jsonSafe(board));
  known?.add(file);
  return true;
}
export function remove(id: string): true {
  const file = `${safe(id)}.json`;
  fs.rmSync(path.join(P.boardsDir, file), { force: true });
  known?.delete(file);
  return true;
}
export function templates(): Template[] {
  let files: string[] = [];
  try {
    files = jsonFiles(P.templatesDir);
    // ignores on purpose: a templates folder that can't be read lists no templates, as before the first one is saved
  } catch {}
  const made = (t: Template) => Number(t.made) || 0;
  return files
    .flatMap(f => {
      const file = path.join(P.templatesDir, f),
        t = readJSONKeeping(file);
      return isTemplate(t) ? [withPicturesMoved(file, t)] : [];
    })
    .sort((a, b) => made(a) - made(b));
}
export function saveTemplate(t: unknown): true {
  if (!isRecord(t) || !t.id) throw new Error('bad template');
  writeAtomic(path.join(P.templatesDir, `${safe(t.id)}.json`), jsonSafe(storedBoard(t)));
  return true;
}
export function removeTemplate(id: string): true {
  fs.rmSync(path.join(P.templatesDir, `${safe(id)}.json`), { force: true });
  return true;
}
export const folders = (): unknown => readJSONKeeping(P.foldersFile) ?? [];
export function saveFolders(f: unknown): true {
  writeAtomic(P.foldersFile, jsonSafe(storedLibrary(f ?? [], readJSONKeeping(P.foldersFile))));
  return true;
}

// a board added from outside (Claude Code, a copied file) shows up without a restart
export function watchBoards(onChange: () => void) {
  const names = () => {
    try {
      return new Set(jsonFiles(P.boardsDir));
    } catch {
      return new Set<string>();
    }
  };
  known = names();
  let tick: NodeJS.Timeout | undefined;
  try {
    fs.watch(P.boardsDir, () => {
      clearTimeout(tick);
      // only when boards come or go from outside: a board Fenmyr itself adds, as a zip's are, is in `known` already
      tick = setTimeout(() => {
        const now = names(),
          was = known ?? new Set();
        if (now.size !== was.size || [...now].some(f => !was.has(f))) {
          known = now;
          onChange();
        }
      }, 500);
    });
    // ignores on purpose: a folder that can't be watched only means a board added from outside shows after a restart
  } catch {}
}

// videos arrive in chunks and are served back through fenmyrmedia://, so big files never pass through JSON again
export function mediaBegin(ext: string): string {
  const clean = (ext || 'mp4').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 5) || 'mp4';
  const name = `${crypto.randomUUID()}.${clean}`;
  fs.writeFileSync(path.join(P.mediaDir, name), '');
  return name;
}
export function mediaChunk(name: string, data: string): true {
  const file = name.replace(/\//g, '');
  if (!file || !data) throw new Error("Couldn't save that video.");
  fs.appendFileSync(path.join(P.mediaDir, file), Buffer.from(data, 'base64'));
  return true;
}
export const mediaEnd = (name: string) => `fenmyrmedia://media/${name.replace(/\//g, '')}`;

// byte ranges, so videos can seek
export function serveMedia(req: Request): Response {
  const name = decodeURIComponent(new URL(req.url).pathname.split('/').pop() || ''),
    f = path.join(P.mediaDir, name);
  let size = 0;
  try {
    size = fs.statSync(f).size;
    // ignores on purpose: a file that can't be read has no size, which is the 404 just below
  } catch {}
  if (!name || name.includes('..') || !size) return new Response('not found', { status: 404 });
  let start = 0,
    end = size - 1,
    partial = false;
  const r = req.headers.get('range');
  if (r?.startsWith('bytes=')) {
    const [a = '', b = ''] = r.slice(6).split('-', 2);
    partial = true;
    if (!a && b)
      start = Math.max(0, size - (Number(b) || 0)); // "bytes=-500": the last 500
    else {
      start = Number(a) || 0;
      if (b) end = Math.min(Number(b), size - 1);
    }
  }
  if (start > end) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const head: Record<string, string> = {
    'Content-Type': MIME[path.extname(name).slice(1).toLowerCase()] || 'application/octet-stream',
    'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
  };
  if (partial) head['Content-Range'] = `bytes ${start}-${end}/${size}`;
  const file = fs.createReadStream(f, { start, end });
  const chunks = file[Symbol.asyncIterator]();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await chunks.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel() {
      file.destroy();
    },
  });
  return new Response(body, {
    status: partial ? 206 : 200,
    headers: head,
  });
}
// Removes the files nothing uses, except those written in the last two days. `keep` is what only the page knows of: the
// cards last copied and the stamps on the wheel. It is asked for once, as the page starts, when there is nothing to undo.
export function sweepMedia(keep: readonly string[]) {
  let files: string[] = [];
  try {
    files = fs.readdirSync(P.mediaDir);
  } catch {
    return;
  }
  if (!files.length) return;
  // one unreadable file or folder could be the only one that names a file, so then nothing is deleted
  let used = keep.join('\n');
  try {
    for (const dir of [P.boardsDir, P.templatesDir])
      for (const f of [...jsonFiles(dir), ...keptFiles(dir)]) used += fs.readFileSync(path.join(dir, f), 'utf8');
    for (const f of originalsLeft()) used += fs.readFileSync(f, 'utf8');
  } catch {
    return;
  }
  const old = Date.now() - 2 * 86400 * 1000;
  for (const f of files)
    if (!used.includes(f)) {
      try {
        const full = path.join(P.mediaDir, f);
        if (fs.statSync(full).mtimeMs < old) fs.rmSync(full);
        // ignores on purpose: a file that can't be removed stays until the next sweep
      } catch {}
    }
}

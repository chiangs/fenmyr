import { type CardOf, isRecord } from '../../shared/model.ts';
import { session } from '../core/state.ts';
import { cardIn, changeBoard } from '../library/boardWrites.ts';
import { dataOf, keptSrc } from '../media/keep.ts';
import type { DocEditor } from './editorTypes.ts';

// The pictures in a doc. One dropped, picked or pasted goes in as it comes, so it shows at once, and once the doc is saved
// it is moved to a file and the doc holds its address. What leaves the app takes the pictures themselves.
const FILE = /fenmyrmedia:\/\/media\/[^"'?#\s)]+/g;

// where each picture's src moves to
export type Srcs = ReadonlyMap<string, string>;

/** The doc with each picture whose src is in `to` at the src it gives. */
function withSrcs(node: unknown, to: Srcs): unknown {
  if (Array.isArray(node)) return node.map(n => withSrcs(n, to));
  if (!isRecord(node)) return node;
  const src = node.type === 'image' && isRecord(node.attrs) ? to.get(String(node.attrs.src)) : undefined;
  if (src !== undefined) return { ...node, attrs: { ...(isRecord(node.attrs) ? node.attrs : {}), src } };
  return 'content' in node ? { ...node, content: withSrcs(node.content, to) } : node;
}

function srcsIn(node: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) for (const n of node) srcsIn(n, found);
  else if (isRecord(node)) {
    if (node.type === 'image' && isRecord(node.attrs) && typeof node.attrs.src === 'string') found.add(node.attrs.src);
    srcsIn(node.content, found);
  }
  return found;
}

/** Moves the pictures in the open doc, in place and out of the undo history, so Undo goes on taking back what the person
 *  did. */
export function swapInEditor(e: DocEditor, to: Srcs) {
  const { tr } = e.state;
  e.state.doc.descendants((node, pos) => {
    const src = node.type.name === 'image' ? to.get(String(node.attrs.src)) : undefined;
    if (src !== undefined) tr.setNodeAttribute(pos, 'src', src);
  });
  e.view.dispatch(tr.setMeta('addToHistory', false));
}

// so the picture at its address takes the place of the one that is drawn without a blank frame between
async function ready(src: string) {
  const img = new Image();
  img.src = src;
  // ignores on purpose: one that can't be drawn at its address couldn't be drawn before either
  await img.decode().catch(() => {});
}

/** Moves the pictures this doc holds to files of their own. `swap` puts their addresses in the doc while it is open. It
 *  can be closed while they are written: swap answers false then, and the card gets them on its board, open or not. */
export async function keepPictures(c: CardOf<'doc'>, swap: (to: Srcs) => boolean) {
  const board = session.board.id,
    to = new Map<string, string>();
  for (const src of srcsIn(c.doc)) {
    const kept = await keptSrc(src);
    if (kept !== src) to.set(src, kept);
  }
  if (!to.size) return;
  await Promise.all([...to.values()].map(ready));
  if (swap(to)) return;
  await changeBoard(board, b => {
    const x = cardIn(b, c.id);
    if (x?.type !== 'doc') return false;
    x.doc = withSrcs(x.doc, to);
    return true;
  });
}

// a file that is gone leaves its address, which shows as a picture that isn't there
async function contentsOf(addresses: Iterable<string>): Promise<Srcs> {
  const to = new Map<string, string>();
  for (const src of new Set(addresses)) to.set(src, await dataOf(src).catch(() => src));
  return to;
}

/** The doc with its pictures inside it again, for a Word file. */
export const withPictures = async (doc: unknown) =>
  withSrcs(doc, await contentsOf([...srcsIn(doc)].filter(src => src.match(FILE))));

// the same for HTML
async function htmlWithPictures(html: string) {
  const to = await contentsOf(html.match(FILE) ?? []);
  return html.replace(FILE, src => to.get(src) ?? src);
}

// Another app can't read an address here, so what was copied is written again with the pictures themselves.
export function copyPictures(e: ClipboardEvent) {
  const html = e.clipboardData?.getData('text/html') ?? '',
    text = e.clipboardData?.getData('text/plain') ?? '';
  if (!html.match(FILE)) return;
  const blob = async () => new Blob([await htmlWithPictures(html)], { type: 'text/html' });
  void navigator.clipboard.write([
    new ClipboardItem({ 'text/html': blob(), 'text/plain': new Blob([text], { type: 'text/plain' }) }),
  ]);
}

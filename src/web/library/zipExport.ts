import { type ExportOptions, heldMedia, KEEP_ALL, mediaUsed, noCut, stripBoard } from '../../shared/fenmyrStrip.ts';
import { makeManifest } from '../../shared/fenmyrZip.ts';
import type { StoredBoard } from '../../shared/model.ts';
import type { Board } from '../../shared/ops.ts';
import { saveNow } from '../core/history.ts';
import { say } from '../myra/say.ts';
import type { Kind } from './rowMenu.ts';
import { askExport, type Found } from './zipDialog.ts';
import { type Gathered, gather } from './zipGather.ts';

// Save a board, a folder or a project, with the boards inside it, as a Fenmyr zip: what there is, what the person leaves
// in, then the host writes it. Everything that comes out of a board is cut here, by the table in src/shared/fenmyrStrip.ts.
const cardsOf = (b: StoredBoard) => [...(b.cards ?? []), ...(b.tray ?? [])];
const hasChat = (b: StoredBoard) => !!(b.chat?.length || b.chats?.length);

// the size of a file in the media folder, from the header of the page's own request for it
async function mediaSize(name: string) {
  try {
    const r = await fetch(`fenmyrmedia://media/${name}`);
    void r.body?.cancel();
    return Number(r.headers.get('content-length')) || 0;
  } catch {
    return 0;
  }
}

function survey({ boards, roots, projects, folders }: Gathered, videoBytes: number): Found {
  const cards = boards.flatMap(cardsOf);
  return {
    projects: projects.length,
    folders: folders.length,
    boards: boards.length,
    canvases: boards.length - roots,
    images: cards.filter(c => c.type === 'image' && c.src).length,
    memos: cards.filter(c => c.type === 'voiceMemo' && c.src).length,
    // a video bundled with the app goes as its address, so it isn't one of the videos that are going
    videos: cards.filter(c => c.type === 'video' && heldMedia(c)).length,
    videoBytes,
    chats: boards.some(hasChat),
    vaultNotes: cards.filter(c => c.type === 'vaultNote' && (c.excerpt || c.props?.length)).length,
  };
}

function cut(boards: StoredBoard[], opts: ExportOptions) {
  const left = noCut();
  const out: Board[] = boards.map(b => ({ ...stripBoard(b, opts, left), id: b.id }));
  return { boards: out, left };
}

export async function exportZip(kind: Kind, id: string) {
  // an edit still waiting to save is part of what is exported
  await saveNow();
  const tree = await gather(kind, id);
  if (!tree) return say(`I couldn't read that ${kind}.`, 4000);
  const { name } = tree,
    // pictures and recordings always go, so only what is left once the videos are cut counts as theirs
    always = new Set(mediaUsed(cut(tree.boards, { ...KEEP_ALL, videos: false }).boards)),
    bytesOf = async (names: string[]) =>
      Fenmyr.native ? (await Promise.all(names.map(mediaSize))).reduce((n, s) => n + s, 0) : 0,
    videoBytes = await bytesOf(mediaUsed(tree.boards).filter(n => !always.has(n))),
    otherBytes = await bytesOf([...always]),
    found = survey(tree, videoBytes),
    json = (o: ExportOptions) => cut(tree.boards, o).boards.reduce((n, b) => n + JSON.stringify(b).length, 0),
    opts = await askExport({
      name,
      found,
      native: Fenmyr.native,
      sizeFor: o => json(o) + otherBytes + (o.videos ? videoBytes : 0),
    });
  if (!opts) return;
  const { boards, left } = cut(tree.boards, opts),
    media = mediaUsed(boards),
    manifest = makeManifest(
      tree.root,
      {
        boards: boards.map(b => b.id),
        media,
        left: { ...left, missingCanvases: tree.missing },
        projects: tree.projects,
        folders: tree.folders,
      },
      await Fenmyr.appBuild(),
    );
  try {
    const saved = await Fenmyr.zipExport({ name, manifest, boards });
    if (!saved) return;
    const show = Fenmyr.native ? [{ label: 'Show in folder', run: () => Fenmyr.reveal(saved) }] : [];
    say(`Saved “${name}” ✦`, 9000, show);
  } catch (e) {
    say(e instanceof Error ? e.message : String(e), 6000);
  }
}

import { mediaNameIn } from '../../shared/fenmyrStrip.ts';
import { type ImportResult, readImport, readManifest, relinkMedia } from '../../shared/fenmyrZip.ts';
import { renewAll } from '../../shared/freshIds.ts';
import type { StoredBoard } from '../../shared/model.ts';
import { viewFitting } from '../canvas/handles.ts';
import { uid } from '../core/base.ts';
import { appState } from '../core/state.ts';
import { dataOf } from '../media/keep.ts';
import { say } from '../myra/say.ts';
import { keysSpelt } from '../platform/osWords.ts';
import { uniqueName } from './create.ts';
import { offerDemo } from './demoPort.ts';
import { loadLib } from './nesting.ts';
import { destroy, refreshBoards } from './rowMenu.ts';
import { boardsIn, saveLib } from './tree.ts';
import { landStructure } from './zipFolders.ts';

// The demo project: example boards that show how the tools combine. Its data is the files in web/demo/ (a manifest, a file
// for each board and the pictures, as an unzipped project export has them, drafted by tools/demo-project.ts), fetched only
// when it is added. It lands as a zip of a project lands, by landStructure, so it is a project of the person's own: every
// project, folder and board gets a new id, and so does every card and wire, which a zip's cards keep, so two adds share
// nothing. Pictures are kept as files named by what is in them, so two adds share those.

const HERE = 'demo/';
const FAILED = "I couldn't add the demo project.";
// per computer, like the Beta testing board's: the project the demo was last added as, which Home offers to add again once
// nothing has that id
const REMEMBERED = 'fenmyr:demoProject';

// One job at a time, so a button pressed while the demo is being added waits for it instead of adding a second.
let working: Promise<unknown> = Promise.resolve();
const queue = <T>(job: () => Promise<T>): Promise<T> => {
  const done = working.then(job);
  // ignores on purpose: the next job waits for this one to end, whether it worked or not, and its caller sees the
  // failure through `done`
  working = done.catch(() => {});
  return done;
};

const remember = (id: string) => {
  try {
    localStorage.setItem(REMEMBERED, id);
    // ignores on purpose: storage can be blocked or full; Home then offers the demo again, which is only a second copy
  } catch {}
};

/** The project the demo was last added as, while a project has that id. Null when it was never added, or has been deleted. */
export function demoProjectId(): string | null {
  let id: string | null = null;
  try {
    id = localStorage.getItem(REMEMBERED);
    // ignores on purpose: storage can be blocked; nothing is remembered then
  } catch {}
  return id && appState.projects.some(p => p.id === id) ? id : null;
}

// a file that is not there makes fetch reject, or its body not parse, so the add stops either way
async function json(url: string): Promise<unknown> {
  return (await fetch(url)).json();
}

// Everything the demo is made of, read and not yet kept anywhere: the boards through readImport, as a zip's are, and each
// picture whole.
async function read(source: string) {
  const raw = await json(`${source}manifest.json`),
    listed = readManifest(raw);
  if (!listed.ok) throw new Error('the demo manifest does not read');
  const boards = await Promise.all(listed.value.boards.map(id => json(`${source}boards/${id}.json`))),
    got = readImport({ manifest: raw, boards, skipped: 0, missing: 0 });
  if (!got || got.boards.length !== listed.value.boards.length) throw new Error('a demo board does not read');
  const pictures = await Promise.all(
    got.manifest.media.map(async name => [name, await dataOf(`${source}media/${name}`)] as const),
  );
  return { got, pictures };
}

// Each picture as a file of its own, named by what is in it, so the same picture is one file however often it is added.
async function keep(pictures: readonly (readonly [string, string])[]) {
  const copies = new Map<string, string>();
  for (const [name, data] of pictures) {
    const address = await Fenmyr.mediaKeep(data);
    // a browser keeps no file and answers with the picture itself, which a board of the demo never holds
    if (!mediaNameIn(address)) throw new Error(`${name} was not kept as a file`);
    copies.set(name, address);
  }
  return copies;
}

// The board with an id of its own for every card and wire, Unsorted and its wires too, and each pointing at the new ones. A
// board with cards opens fitted to them, in this window, as Start here does, where a board with no view of its own opens at
// 100% with its corner under the sidebar. The view is per computer, so it is the one of the computer that adds the demo.
function renewedBoard(b: StoredBoard): StoredBoard {
  const wires = b.wires ?? [],
    loose = b.trayWires ?? [],
    all = keysSpelt(renewAll({ cards: b.cards ?? [], wires: [...wires, ...loose], tray: b.tray ?? [] }, uid));
  return {
    ...b,
    ...(all.cards.length ? { view: viewFitting(all.cards) } : {}),
    cards: all.cards,
    tray: all.tray,
    wires: all.wires.slice(0, wires.length),
    ...(b.trayWires ? { trayWires: all.wires.slice(wires.length) } : {}),
  };
}

// A folder's boards in the order the manifest lists them, which the library keeps as the order they were put in. The boards
// that sit inside another are not in the folder's list.
async function putInOrder(project: string, got: ImportResult) {
  await loadLib();
  const filed = new Set(got.boards.map(b => b.id));
  for (const folder of appState.folders.filter(f => f.project === project)) {
    const listed = got.manifest.folders.find(f => f.name === folder.name),
      names = got.manifest.boards.flatMap(id => {
        const b = got.boards.find(x => x.id === id);
        return b && b.folder === listed?.id && !(b.parent && filed.has(b.parent)) ? [b.name ?? ''] : [];
      }),
      here = boardsIn(folder.id);
    appState.boardOrder[folder.id] = names.flatMap(n => here.find(b => b.name === n)?.id ?? []);
  }
  await saveLib();
  await refreshBoards();
}

// A landing that failed part of the way can leave a project with some of its boards. The library is read again from disk,
// so what only reached memory is gone, and the project this add made is deleted with what it holds. It is known by the
// name landStructure gives it, and by not being there before, so a project someone made meanwhile is left alone.
async function takeBack(had: ReadonlySet<string>, name: string) {
  try {
    await loadLib();
    for (const p of appState.projects.filter(x => !had.has(x.id) && x.name === name)) await destroy('project', p);
  } catch (e) {
    console.error('The demo project could not be taken back', e);
  }
}

async function land(got: ImportResult, copies: ReadonlyMap<string, string>) {
  const linked = relinkMedia(got.boards, copies);
  if (linked.missing) throw new Error('a picture has no file');
  const had = new Set(appState.projects.map(p => p.id)),
    source = got.manifest.projects.find(p => p.id === got.manifest.root.id),
    name = uniqueName(appState.projects, source?.name ?? '');
  try {
    const landed = await landStructure(
      { ...got, boards: linked.boards.map(renewedBoard) },
      { project: null, folder: null },
      false,
    );
    if (landed.kind === 'blocked') throw new Error(landed.why);
    const id = landed.home.slice('project:'.length);
    await putInOrder(id, got);
    return id;
  } catch (e) {
    await takeBack(had, name);
    throw e;
  }
}

async function add(source: string): Promise<string | null> {
  try {
    // read first, since a library that was never read would be written over by the first save; a list of boards that
    // can't be read stops the add here (a folders file that can't be read reads as an empty library, as everywhere)
    await loadLib();
  } catch (e) {
    console.error('The library could not be read', e);
    say(FAILED, 8000);
    return null;
  }
  try {
    const { got, pictures } = await read(source),
      id = await land(got, await keep(pictures));
    remember(id);
    return id;
  } catch (e) {
    console.error('The demo project could not be added', e);
    say(FAILED, 8000);
    return null;
  }
}

/** Adds the demo project, from the files at `source` (web/demo/ unless a test says otherwise), and answers with the new
 *  project's id. Each call makes another, numbered, that shares nothing with the others but the pictures. Anything that
 *  fails, in the reading or part of the way through, leaves no project behind, and Myra says so; the answer is then null. */
export const addDemoProject = (source = HERE): Promise<string | null> => queue(() => add(source));

/** Hands Home and setup what they ask of the demo project. They sit in a cycle of imports that this module's own would join,
 *  so they reach it through demoPort.ts, which main.ts fills at start. */
export const initDemoProject = () => offerDemo({ id: demoProjectId, add: addDemoProject });

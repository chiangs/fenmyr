import type { Board, Card, Folder, Project, Wire } from '../../shared/model.ts';
import type { Proto } from '../../shared/repos.ts';
import { selectOnly } from '../canvas/selection.ts';
import { appState } from '../core/state.ts';
import { blankBoard, createBoard, uniqueName } from '../library/create.ts';
import { closeHome } from '../library/home.ts';
import { openBoard } from '../library/openBoard.ts';
import { refreshBoards } from '../library/rowMenu.ts';
import { makeFolder, saveLib } from '../library/tree.ts';
import { newBoard } from '../model/boards.ts';
import { chirp } from '../myra/say.ts';
import { besideWelcome, prototypeWelcome, showWelcome } from '../proto/welcome.ts';
import { child, esc } from '../ui/dom.ts';
import { showDialog } from '../ui/popover.ts';
import { placeSegs, segHtml, setSeg } from '../ui/seg.ts';
import { wholeRepo } from './codeFolder.ts';
import { linkRepo } from './link.ts';
import { readyToBuild } from './needs.ts';
import { readIn } from './sync.ts';

// what the Name field suggests, by kind: a name this kind of prototype might have
const SCREENS_NAME = 'Checkout flow';
const PROCESS_NAME = 'Expense approval';
const SCREENS_NOTE =
  'React suits screens with state and reusable parts. Plain HTML suits a simple page anyone can edit.';
const PROCESS_NOTE = 'A process: people, steps and the messages between them, which you can walk through case by case.';

// on Windows the dialog says why not, so Myra doesn't ask for a repo beside it
const canLink = () => Fenmyr.platform !== 'windows';
const projectOf = (f: Folder) => appState.projects.find(p => p.id === f.project);

// Prototypes live in prototyping folders, and their code in the project's repo, so a project needs a repo first.
export async function newPrototypingFolder(p: Project) {
  if (!p.repo) {
    if (canLink()) chirp(`Link “${p.name}” to a repo first. Its prototypes are saved there ✦`, 4000);
    return linkRepo(p);
  }
  const f = makeFolder(uniqueName(appState.folders, 'Prototypes'), p.id);
  f.kind = 'prototyping';
  await saveLib();
  await refreshBoards();
  return f;
}

type Wish = { name: string; stack: Proto['stack']; kind?: Proto['kind']; purpose?: string; device?: Proto['device'] };
// cards brought from another board, such as wireframe screens picked with Prototype this
export type Seed = { cards: Card[]; wires: Wire[] };

// A prototype board and its own folder of code in the repo, opened. Brought cards go beside Myra's notes, selected,
// so asking her to build uses them. `saved` runs once the board is saved, while the board it was started from is still
// open.
export async function createPrototype(f: Folder, root: string, w: Wish, seed?: Seed, saved?: () => void) {
  const made = await Fenmyr.protoCreate({ root, name: w.name, stack: w.stack, ...(w.kind ? { kind: w.kind } : {}) });
  // a process is a flow read on a wide page, so it starts on the tablet device, which a preview beside the board can show
  // near its full size, where screens start on the phone
  const device = w.device ?? (w.kind ? 'tablet' : undefined);
  const proto: Proto = {
    ...made,
    ...(w.purpose ? { purpose: w.purpose } : {}),
    ...(device ? { device } : {}),
  };
  const brought = seed ? besideWelcome(seed.cards, w.kind) : [];
  const b: Board = {
    ...newBoard(w.name),
    kind: 'prototype',
    proto,
    folder: f.id,
    cards: [...prototypeWelcome(w.kind), ...brought],
    wires: seed?.wires ?? [],
  };
  await Fenmyr.save(b);
  saved?.();
  await refreshBoards();
  // made from a folder's home, it opens in place of the home, as a new board does
  if (await openBoard(b.id)) {
    closeHome();
    showWelcome(b.cards);
    if (brought.length) selectOnly(brought.map(c => c.id));
  }
  chirp(`Made “${w.name}”. Its code is in ${proto.dir} ✦`, 4000);
  return b;
}

// A repo that already holds prototypes, newly linked: each one no board in the project uses yet gets a board in the
// project's prototyping folder.
export async function adoptPrototypes(p: Project) {
  const root = p.repo?.path,
    f = appState.folders.find(x => x.project === p.id && x.kind === 'prototyping');
  if (!root || !f) return;
  // the boards kept in the repo come in first, so a prototype whose board is among them isn't given a second
  await readIn(wholeRepo(p)).catch(() => null);
  const mine = new Set(appState.folders.filter(x => x.project === p.id).map(x => x.id)),
    used = new Set(
      appState.boardList.flatMap(b => (b.kind === 'prototype' && b.folder && mine.has(b.folder) ? [b.dir] : [])),
    );
  const found = (await Fenmyr.protoFind({ root }).catch(() => [])).filter(x => !used.has(x.dir));
  if (!found.length) return;
  for (const x of found)
    await Fenmyr.save({
      ...newBoard(x.name),
      kind: 'prototype',
      proto: { dir: x.dir, stack: x.stack, ...(x.kind ? { kind: x.kind } : {}) },
      folder: f.id,
    });
  await refreshBoards();
  const what = found.length === 1 ? 'a prototype' : `${found.length} prototypes`;
  chirp(`I found ${what} already in prototypes/ and gave each a board in “${f.name}” ✦`, 6000);
}

// What adding a board to a folder did: a board made and opened, or a prototype asked for. `asked` is false when the
// project had no repo, so it was sent to link one first.
export type Added =
  { kind: 'board'; board: Board; into: Folder | undefined } | { kind: 'prototype'; into: Folder; asked: boolean };

// What adding a board to a folder means: a prototype in a prototyping folder, which holds nothing else, and an
// ordinary board everywhere else. A name that was given is the board's, so there is nothing left to type over; with
// none, the new board's name is ready to be typed.
export async function addBoardTo(f: Folder, name = ''): Promise<Added> {
  if (f.kind === 'prototyping') return { kind: 'prototype', into: f, asked: newPrototypeIn(f, undefined, name) };
  const given = name.trim(),
    at = { project: f.project ?? null, folder: f.id },
    board = await createBoard(at, { board: blankBoard(given), open: given ? 'board' : 'name' });
  return { kind: 'board', board, into: f };
}

// What it is (screens or a process), its name and its stack, then createPrototype. `want` is a name to start from, and
// `first` what it starts as when not screens. Says whether it asked: false when Myra can't build yet, or when the project
// has no repo, which it sends the person to link instead.
export function newPrototypeIn(f: Folder, seed?: Seed, want = '', first?: Proto['kind']): boolean {
  if (!readyToBuild(() => newPrototypeIn(f, seed, want, first))) return false;
  const p = projectOf(f);
  if (!p?.repo) {
    if (p) linkRepo(p);
    if (canLink()) chirp('This project needs a repo before it can hold prototypes ✦', 4000);
    return false;
  }
  const root = p.repo.path,
    title = esc(`New prototype in “${f.name}”`),
    note = first ? PROCESS_NOTE : SCREENS_NOTE,
    hint = first ? PROCESS_NAME : SCREENS_NAME,
    hideCode = first ? ' hidden' : '',
    whats = segHtml({
      label: 'What',
      value: first ?? 'screens',
      options: [
        { value: 'screens', text: 'Screens' },
        { value: 'process', text: 'A process' },
      ],
      attrs: 'id="npWhat"',
    }),
    stacks = segHtml({
      label: 'Code',
      value: 'react',
      options: [
        { value: 'react', text: 'React' },
        { value: 'html', text: 'Plain HTML' },
      ],
      attrs: 'id="npStack"',
    });
  const d = showDialog(`<div class="tdlg" role="dialog"><h3>${title}</h3>
    <label>Name<input id="npName" placeholder="${hint}"></label>
    <div class="tdlg-row"><span>What</span>${whats}</div>
    <div class="tdlg-row" id="npCode"${hideCode}><span>Code</span>${stacks}</div>
    <p class="set-note" id="npNote">${note}</p>
    <p class="rl-problem" id="npProblem"></p>
    <div class="tdlg-btns"><button class="set-btn" id="npNo">Cancel</button><button class="set-btn hot" id="npOk">Create</button></div></div>`);
  placeSegs(d);
  let stack: 'react' | 'html' = 'react',
    kind = first;
  const name = child(d, '#npName', HTMLInputElement);
  name.value = want.trim();
  name.focus();
  const create = async () => {
    try {
      await createPrototype(f, root, { name: name.value.trim() || 'Untitled prototype', stack, kind }, seed);
      d.remove();
    } catch (e) {
      child(d, '#npProblem').textContent = e instanceof Error ? e.message : String(e);
    }
  };
  d.onclick = e => {
    const t = e.target instanceof HTMLElement ? e.target : null;
    if (e.target === d || t?.id === 'npNo') return d.remove();
    if (t?.id === 'npOk') return create();
    const what = t?.closest<HTMLElement>('#npWhat');
    if (what && (t?.dataset.v === 'screens' || t?.dataset.v === 'process')) {
      // a process is always React, so the stack is set back and its row put away
      kind = t.dataset.v === 'process' ? 'process' : undefined;
      if (kind) {
        stack = 'react';
        setSeg(child(d, '#npStack'), stack);
      }
      setSeg(what, t.dataset.v);
      child(d, '#npCode').hidden = !!kind;
      child(d, '#npNote').textContent = kind ? PROCESS_NOTE : SCREENS_NOTE;
      name.placeholder = kind ? PROCESS_NAME : SCREENS_NAME;
    }
    const group = t?.closest<HTMLElement>('#npStack');
    if (group && (t?.dataset.v === 'react' || t?.dataset.v === 'html')) {
      stack = t.dataset.v;
      setSeg(group, stack);
    }
  };
  d.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') d.remove();
    if (e.key === 'Enter') void create();
  };
  return true;
}

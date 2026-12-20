import { dropMark } from '../../shared/boardHome.ts';
import { type Card, parseLibrary, type StoredBoard } from '../../shared/model.ts';
import { removeCards } from '../../shared/removeCards.ts';
import { renderAll } from '../canvas/render.ts';
import { appState, session } from '../core/state.ts';
import { card } from '../model/boards.ts';
import { chirp, say } from '../myra/say.ts';
import { canvases } from './boardTree.ts';
import { changeBoard } from './boardWrites.ts';
import { renderCrumbs } from './crumbs.ts';
import { refreshBoards } from './rowMenu.ts';
import { boardsIn, giveNotSynced, looseBoards, moveBoard, orderKey, saveLib, topLevel } from './tree.ts';

// ---------- canvases can go anywhere: inside another board (as a canvas card there), into a folder, or out on their own ----------
const insideOf = (id: string, maybeAncestor: string) => {
  let b = appState.boardList.find(x => x.id === id),
    n = 0;
  while (b?.parent && n++ < 40) {
    if (b.parent === maybeAncestor) return true;
    const parent = b.parent;
    b = appState.boardList.find(x => x.id === parent);
  }
  return false;
};

const known = (id: string) =>
  appState.boardList.find(x => x.id === id) || (session.board && session.board.id === id ? session.board : null);

// changeBoard changes the open board in place, so what it draws has to catch up
const redrawIfOpen = (id: string) => {
  if (session.board?.id === id) renderAll();
};

// take a canvas's card off the board it sat inside
export async function unhook(id: string) {
  const p = known(id)?.parent;
  if (!p) return;
  await changeBoard(p, pb => {
    const gone = new Set(pb.cards.filter(c => c.type === 'canvas' && c.board === id).map(c => c.id));
    if (!gone.size) return false;
    removeCards(pb, gone, { respectLock: false });
    return true;
  });
  redrawIfOpen(p);
}

// a Canvas card for a board, at a spot or to the right of the cards that are there
const canvasFor = (cards: readonly Card[], id: string, name: string, at?: { x: number; y: number }) =>
  card('canvas', {
    x: at ? at.x : cards.length ? Math.max(...cards.map(c => c.x + c.w)) + 60 : 0,
    y: at ? at.y : cards.length ? Math.min(...cards.map(c => c.y)) : 0,
    title: name,
    board: id,
  });

const lacksCard = (parent: StoredBoard, id: string) =>
  parent.kind !== 'prototype' && !canvases(parent).some(c => c.board === id);

/** What can be said of the board a canvas sits inside without reading anything: its name, and whether it has no card for
 *  the canvas, which only the open board can say at once (`lacks` is null for a closed one until cardlessParent reads it).
 *  Null when there is no such board to put a card on. */
export function cardBackNow(id: string) {
  const kid = known(id),
    p = kid?.parent;
  if (!kid || !p || kid.kind === 'prototype') return null;
  if (session.board?.id === p)
    return session.board.kind === 'prototype'
      ? null
      : { id: p, name: session.board.name || 'Untitled', lacks: lacksCard(session.board, id) };
  const listed = appState.boardList.find(x => x.id === p);
  return listed && listed.kind !== 'prototype' ? { id: p, name: listed.name || 'Untitled', lacks: null } : null;
}

/** The board a canvas sits inside, when no Canvas card there (on the board or in its Unsorted tray) leads to it: the
 *  card was deleted, and the canvas is nested under a board with no way to open it. Null when there's nothing to put back. */
export async function cardlessParent(id: string) {
  const now = cardBackNow(id);
  if (!now) return null;
  if (now.lacks !== null) return now.lacks ? { id: now.id, name: now.name } : null;
  const parent = await Fenmyr.load(now.id);
  return parent && lacksCard(parent, id) ? { id: now.id, name: parent.name || 'Untitled' } : null;
}

/** Puts a Canvas card for a nested board back on the board it sits inside, when that board has none. The card is new,
 *  so the place, size, Label and Wires of the one that was deleted don't come back. On the open board it is one Undo step. */
export async function putCardBack(id: string, at?: { x: number; y: number }) {
  const kid = known(id),
    parent = await cardlessParent(id);
  if (!kid || !parent) return false;
  let put = false;
  await changeBoard(
    parent.id,
    pb => {
      // the board may have changed while this waited its turn
      put = !canvases(pb).some(c => c.board === id);
      if (put) pb.cards.push(canvasFor(pb.cards, id, kid.name, at));
      return put;
    },
    { step: true },
  );
  if (!put) return false;
  redrawIfOpen(parent.id);
  chirp(`Put the card for “${kid.name}” back in “${parent.name}” ✦`, 3000);
  return true;
}

// put a board inside another one, as a canvas card (at a spot, or to the right of what's there)
export async function nestBoard(id: string, intoId: string, at?: { x: number; y: number }) {
  if (id === intoId || insideOf(intoId, id)) {
    chirp("A board can't go inside itself ✦", 2500);
    return false;
  }
  const kid = known(id);
  if (!kid) return false;
  // already inside it: a drop does something only when its card is gone
  if (kid.parent === intoId) return putCardBack(id, at);
  const into = session.board && session.board.id === intoId ? session.board : await Fenmyr.load(intoId);
  if (!into) return false;
  // nesting sets the inner board's folder, which would carry a prototype out of its prototyping folder
  if (kid.kind === 'prototype' || into.kind === 'prototype') {
    say('Prototype boards stay on their own. They don’t go inside other boards, and nothing goes inside them ✦', 5000);
    return false;
  }
  await unhook(id);
  await changeBoard(id, b => {
    b.parent = intoId;
    b.folder = into.folder || null;
    return true;
  });
  redrawIfOpen(id);
  await changeBoard(intoId, pb => {
    pb.cards.push(canvasFor(pb.cards, id, kid.name, at));
    return true;
  });
  redrawIfOpen(intoId);
  chirp(`Moved “${kid.name}” inside “${into.name}” ✦`, 3000);
  return true;
}

export const renderCrumbsSoon = () => setTimeout(() => renderCrumbs(), 50);

const onRead: (() => void)[] = [];
/** Calls `fn` each time the library has been read from disk. For an area's init function. */
export function whenLibraryRead(fn: () => void) {
  onRead.push(fn);
}

export async function loadLib(): Promise<void> {
  const written = appState.libWrites;
  const [list, lib] = await Promise.all([Fenmyr.list(), Fenmyr.folders().catch(() => null)]);
  // the library was written while this was on its way, so it is older than memory, and drawing it would put back what
  // was just changed: the host answers in turn, so the next read has the write, and the boards saved since
  if (appState.libWrites !== written) return loadLib();
  appState.boardList = list;
  const { projects, folders, order } = parseLibrary(lib);
  appState.projects = projects;
  appState.folders = folders;
  appState.boardOrder = order;
  // forget order entries for boards and folders that are gone
  {
    const ids = new Set(list.map(b => b.id));
    Object.keys(appState.boardOrder).forEach(k => {
      if (k !== 'loose' && !appState.folders.some(f => f.id === k)) {
        delete appState.boardOrder[k];
        return;
      }
      const kept = appState.boardOrder[k]?.filter(id => ids.has(id)) ?? [];
      if (kept.length) appState.boardOrder[k] = kept;
      else delete appState.boardOrder[k];
    });
  }
  // a project linked before Not synced was, or by a build without it, gets its folder the first time it's read
  if (giveNotSynced()) await saveLib();
  onRead.forEach(fn => {
    fn();
  });
}

// drag and drop between rows and tiles: boards go into folders, folders go into projects
export const dropZone = (el: HTMLElement, kind: string, onDrop: (id: string) => unknown) => {
  el.addEventListener('dragover', e => {
    if (!e.dataTransfer?.types.includes(`fenmyr/${kind}`)) return;
    e.preventDefault();
    e.stopPropagation();
    el.classList.add('drop');
  });
  el.addEventListener('dragleave', e => {
    if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) el.classList.remove('drop');
  });
  el.addEventListener('drop', async e => {
    const id = e.dataTransfer?.getData(`fenmyr/${kind}`);
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    el.classList.remove('drop');
    await onDrop(id);
    await saveLib();
    void refreshBoards();
  });
};

// drag a board between two rows to put it there (the top and bottom edge of a row; the middle still files it inside that board, as before)
const dropEdge = (e: MouseEvent, el: HTMLElement) => {
  const r = el.getBoundingClientRect(),
    y = (e.clientY - r.top) / r.height;
  return y < 0.3 ? 'before' : y > 0.7 ? 'after' : null;
};

const clearEdges = () =>
  document.querySelectorAll('.board-row.drop-before, .board-row.drop-after').forEach(x => {
    x.classList.remove('drop-before', 'drop-after');
  });

async function placeBoard(id: string, target: { id: string; folder?: string | null }, after: boolean) {
  const mine =
    appState.boardList.find(x => x.id === id) || (session.board && session.board.id === id ? session.board : null);
  if (!mine || id === target.id) return;
  const key = orderKey(target),
    from = orderKey(mine);
  if (key !== from || !topLevel(mine) || mine.parent) await moveBoard(id, key === 'loose' ? null : key);
  const ids = (key === 'loose' ? looseBoards() : boardsIn(key)).map(x => x.id).filter(x => x !== id),
    at = ids.indexOf(target.id) + (after ? 1 : 0);
  ids.splice(at < 0 ? ids.length : at, 0, id);
  appState.boardOrder[key] = ids;
  if (from !== key && appState.boardOrder[from])
    appState.boardOrder[from] = appState.boardOrder[from]?.filter(x => x !== id) ?? [];
}

export function reorderZone(el: HTMLElement, b: { id: string; folder?: string | null; parent?: string | null }) {
  if (b.parent && appState.boardList.some(x => x.id === b.parent)) return; // canvases inside another board are not part of a folder's order
  el.addEventListener('dragover', e => {
    if (!e.dataTransfer?.types.includes('fenmyr/board')) return;
    const z = dropEdge(e, el);
    el.classList.remove('drop-before', 'drop-after');
    if (!z) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    el.classList.remove('drop');
    el.classList.add(`drop-${z}`);
  });
  el.addEventListener('dragleave', e => {
    if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget)))
      el.classList.remove('drop-before', 'drop-after');
  });
  el.addEventListener('drop', async e => {
    const z = dropEdge(e, el),
      id = e.dataTransfer?.getData('fenmyr/board');
    clearEdges();
    if (!z || !id) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    await placeBoard(id, b, z === 'after');
    await saveLib();
    void refreshBoards();
  });
}

export const draggable = (el: HTMLElement, kind: string, id: string) => {
  el.draggable = true;
  el.ondragstart = e => {
    e.stopPropagation();
    e.dataTransfer?.setData(`fenmyr/${kind}`, id);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    el.classList.add('dragging');
  };
  el.ondragend = () => {
    el.classList.remove('dragging');
    clearEdges();
  };
};

export function inlineRename(el: HTMLElement, obj: { id: string; name: string }, after?: (v: string) => unknown) {
  el.contentEditable = 'true';
  el.focus();
  getSelection()?.selectAllChildren(el);
  el.onkeydown = ev => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      el.blur();
    }
    if (ev.key === 'Escape') {
      el.textContent = obj.name;
      el.blur();
    }
    ev.stopPropagation();
  };
  el.onblur = async () => {
    el.contentEditable = 'false';
    const v = (el.textContent ?? '').trim();
    // the list may have reloaded while you typed, so rename the current copy (found by id), not the one we started with
    const liveObj = [...appState.projects, ...appState.folders].find(x => x.id === obj.id) || obj;
    if (v) {
      // a marked folder that can be renamed is an ordinary one, and once renamed it is just the person's
      const folder = appState.folders.find(f => f.id === obj.id);
      if (folder && v !== folder.name) dropMark(folder);
      liveObj.name = v;
      obj.name = v;
    }
    await (after ? after(v) : saveLib());
    void refreshBoards();
  };
}

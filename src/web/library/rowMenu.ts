import { actsNotSynced } from '../../shared/boardHome.ts';
import type { Board, Folder } from '../../shared/model.ts';
export type Kind = 'board' | 'folder' | 'project';
// a row in the left box: a board, folder or project, each using the fields it has
export type Thing = {
  id: string;
  name: string;
  color?: string;
  open?: boolean;
  folder?: string | null;
  parent?: string | null;
  project?: string | null;
};

import { messageOf } from '../core/base.ts';
import { $ } from '../core/dom.ts';
import { forgetFailedSave, save, whenWritten } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { dueForget } from '../features/due.ts';
import { chirp, say } from '../myra/say.ts';
import { dropWaiting } from '../proto/buildSlot.ts';
import { renderDockHead } from '../proto/dockHead.ts';
import {
  type Code,
  codeHeld,
  codeWords,
  offerRemoval,
  offerRename,
  onlineCopy,
  removeCode,
} from '../repo/codeFolder.ts';
import { linkRepo } from '../repo/link.ts';
import { newPrototypingFolder } from '../repo/prototypes.ts';
import { child, esc } from '../ui/dom.ts';
import { keepOnScreen, removeOnOutsidePress } from '../ui/popover.ts';
import { editVaultAccess } from '../vault/vaults.ts';
import { changeBoard } from './boardWrites.ts';
import { confirmDelete } from './confirmDelete.ts';
import { renderCrumbs, where } from './crumbs.ts';
import { duplicate } from './duplicate.ts';
import { homeAt, renderHome } from './home.ts';
import { dropZone, inlineRename, loadLib } from './nesting.ts';
import { leaveForDelete } from './nextBoard.ts';
import { boardRow, folderNode, initRowIcons, projectNode } from './sidebarRows.ts';
import {
  boardsUnder,
  folderChain,
  foldersIn,
  goesWith,
  looseBoards,
  looseFolders,
  moveBoard,
  putFolder,
  saveLib,
  subFolders,
  tint,
} from './tree.ts';
import { zipAction, zipMenu } from './zipMenu.ts';

// ---------- right-click in the left box: duplicate or delete a board, folder or project ----------
async function dropBoard(id: string) {
  for (const k of appState.boardList.filter(x => x.parent === id)) await dropBoard(k.id);
  dropWaiting(id);
  forgetFailedSave(id);
  await Fenmyr.remove(id);
  dueForget(id);
}

/** Deletes what a row holds, once the person has said so: here, or in the clash review for a board. */
export async function destroy(kind: Kind, obj: Thing) {
  const { boards: ids, folders } = goesWith(kind, obj.id);
  if (codeHeld(ids)) return;
  const current = session.board?.id;
  if (current && ids.includes(current)) await leaveForDelete(new Set(ids), current);
  const left = new Set<string>(),
    removed: Code[] = [];
  try {
    for (const id of ids) {
      // the code before its board: stopped in between, the board is still here to ask about it
      const code = await removeCode(id, left);
      if (code) removed.push(code);
      await dropBoard(id);
      left.add(id);
    }
  } catch (e) {
    say(messageOf(e), 8000);
    await refreshBoards();
    return offerRemoval(removed);
  }
  // by id, since opening the next board read the library again and `obj` is from before
  appState.folders = appState.folders.filter(f => !folders.includes(f.id));
  if (kind === 'project') appState.projects = appState.projects.filter(p => p.id !== obj.id);
  await saveLib();
  await refreshBoards();
  // a deleted project leaves its repo as it is
  if (kind !== 'project') await offerRemoval(removed);
}

// Move to…: a little map of projects and folders; pick where it goes
function moveMenu(m: HTMLElement, kind: Kind, obj: Thing) {
  const here = kind === 'board' ? obj.folder || null : obj.parent ? `f:${obj.parent}` : obj.project || null,
    row = (id: string | null, label: string, depth: number, icon: string) => {
      const isHere = id === here,
        cls = isHere ? ' here' : '',
        to = id ?? '',
        pad = 12 + depth * 16,
        name = esc(label),
        mark = isHere ? '<em>here</em>' : '';
      return `<button class="mv-row${cls}" data-to="${to}" style="padding-left:${pad}px">${icon}<span>${name}</span>${mark}</button>`;
    };
  const FIC = '<i class="fic"></i>',
    PIC = (c = '') => {
      const shade = tint(c);
      return `<i class="pic" style="background:${shade}"></i>`;
    };
  const title = esc(obj.name);
  let h = `<div class="mv-head">Move “${title}” to…</div><div class="mv-list">`;
  // a prototype board can't go into Not synced, so it isn't offered
  const proto = kind === 'board' && appState.boardList.find(b => b.id === obj.id)?.kind === 'prototype';
  const tree = (f: Folder, d: number) => {
    if ((kind === 'folder' && f.id === obj.id) || (proto && actsNotSynced(appState, f))) return;
    h += row(kind === 'board' ? f.id : `f:${f.id}`, f.name, d, FIC);
    subFolders(f.id).forEach(x => {
      tree(x, d + 1);
    });
  };
  if (kind === 'board') {
    appState.projects.forEach(p => {
      const pic = PIC(p.color),
        name = esc(p.name);
      h += `<div class="mv-group" style="padding-left:12px">${pic}<span>${name}</span></div>`;
      foldersIn(p.id).forEach(f => {
        tree(f, 1);
      });
      if (!foldersIn(p.id).length) h += '<div class="mv-none">no folders yet</div>';
    });
    looseFolders().forEach(f => {
      tree(f, 0);
    });
    h += row(null, 'Not in a folder', 0, '<i class="mv-dot"></i>');
  } else {
    appState.projects.forEach(p => {
      h += row(p.id, p.name, 0, PIC(p.color));
      foldersIn(p.id).forEach(f => {
        tree(f, 1);
      });
    });
    looseFolders().forEach(f => {
      tree(f, 0);
    });
    h += row(null, 'Not in a project', 0, '<i class="mv-dot"></i>');
  }
  m.innerHTML = `${h}</div>`;
  m.classList.add('mv');
  keepOnScreen(m);
  m.onclick = async ev => {
    const b = ev.target instanceof Element ? ev.target.closest<HTMLElement>('[data-to]') : null;
    if (!b) return;
    const to = b.dataset.to || null;
    m.remove();
    if (to === here && !(kind === 'board' && obj.parent)) return;
    if (kind === 'board') {
      await moveBoard(obj.id, to);
      const f = appState.folders.find(x => x.id === to);
      if (f) {
        f.open = true;
        const p = appState.projects.find(x => x.id === f.project);
        if (p) p.open = true;
      }
    } else if (to?.startsWith('f:')) {
      const into = appState.folders.find(x => x.id === to.slice(2));
      putFolder(obj.id, into ?? null);
    } else {
      putFolder(obj.id, null, to);
      const p = appState.projects.find(x => x.id === to);
      if (p) p.open = true;
    }
    await saveLib();
    await refreshBoards();
    const dest =
      appState.folders.find(x => x.id === to || `f:${x.id}` === to) || appState.projects.find(x => x.id === to);
    chirp(
      `Moved “${obj.name}” ${dest ? `to “${dest.name}”` : kind === 'board' ? 'out of its folder' : 'out of its project'} ✦`,
      3500,
    );
  };
}

export async function renameBoard(b: { id: string }, v: string) {
  if (!v) return;
  if (session.board && session.board.id === b.id) {
    session.board.name = v;
    renderDockHead(session.board);
    const field = $('boardName');
    if (field instanceof HTMLInputElement) field.value = v;
    save();
    return offerRename(session.board);
  }
  let renamed: Board | undefined;
  await changeBoard(b.id, bb => {
    bb.name = v;
    renamed = bb;
    return true;
  });
  if (renamed) offerRename(renamed);
}

export function rowMenu(e: MouseEvent, kind: Kind, obj: Thing, nameEl?: HTMLElement) {
  e.preventDefault();
  e.stopPropagation();
  $('rowMenu')?.remove();
  const n =
    kind === 'board'
      ? 1 + appState.boardList.filter(x => x.parent === obj.id).length
      : kind === 'folder'
        ? boardsUnder(obj)
        : foldersIn(obj.id).reduce((t, f) => t + boardsUnder(f), 0);
  const m = document.createElement('div');
  m.id = 'rowMenu';
  m.className = 'row-menu';
  m.style.left = `${e.clientX}px`;
  m.style.top = `${e.clientY}px`;
  const project = kind === 'project' ? appState.projects.find(x => x.id === obj.id) : undefined,
    repoLabel = project?.repo ? 'Repo…' : 'Link a repo…',
    repoItem = `<button data-m="repo">${repoLabel}</button><button data-m="protoFolder">New prototyping folder</button>`,
    // Not synced keeps its name and its place, and goes only with its project
    fixed = kind === 'folder' && actsNotSynced(appState, obj.id),
    del = fixed ? '' : '<span class="rm-sep"></span><button data-m="del" class="danger">Delete</button>';
  const items =
    (nameEl && !fixed ? '<button data-m="ren">Rename</button>' : '') +
    (kind !== 'project' && !fixed ? '<button data-m="move">Move to…</button>' : '') +
    (kind === 'board' && obj.parent ? '<button data-m="out">Make it its own board</button>' : '') +
    (kind !== 'folder' && Fenmyr.native ? '<button data-m="vault">Vault access…</button>' : '') +
    (kind === 'project' && Fenmyr.native ? repoItem : '') +
    zipMenu(kind);
  m.innerHTML = `${items}<button data-m="dup">Duplicate</button>${del}`;
  document.body.appendChild(m);
  keepOnScreen(m);
  m.onclick = async ev => {
    const a = ev.target instanceof Element ? ev.target.closest<HTMLElement>('[data-m]')?.dataset.m : undefined;
    if (!a) return;
    if (a === 'ren') {
      m.remove();
      return nameEl && inlineRename(nameEl, obj, kind === 'board' ? v => renameBoard(obj, v) : undefined);
    }
    if (a === 'dup') {
      m.remove();
      return duplicate(kind, obj);
    }
    const zipped = zipAction(a, kind, obj);
    if (zipped !== null) {
      m.remove();
      return zipped;
    }
    if ((a === 'repo' || a === 'protoFolder') && project) {
      m.remove();
      return a === 'repo' ? linkRepo(project) : newPrototypingFolder(project);
    }
    if (a === 'vault' && kind !== 'folder') {
      m.remove();
      return editVaultAccess(kind, obj);
    }
    if (a === 'move') return moveMenu(m, kind, obj);
    if (a === 'out') {
      m.remove();
      const pb = appState.boardList.find(x => x.id === obj.parent);
      await moveBoard(obj.id, pb ? pb.folder || null : null);
      await refreshBoards();
      return chirp(`“${obj.name}” is its own board now ✦`, 3000);
    }
    if (a === 'del') {
      const code = codeWords(goesWith(kind, obj.id).boards, project);
      m.classList.add('confirm');
      m.innerHTML = confirmDelete(kind, obj, n, code);
      keepOnScreen(m);
      // git is asked while the question shows, and the reminder joins it
      const online = project ? await onlineCopy(project) : '';
      if (!online || !m.isConnected) return;
      child(m, '.rm-sub').append(` ${online}`);
      keepOnScreen(m);
      return;
    }
    if (a === 'yes') {
      m.remove();
      return destroy(kind, obj);
    }
    if (a === 'no') m.remove();
  };
  removeOnOutsidePress(m);
}
export function renameNewFolder(folder: { id: string; name: string }) {
  const row = [...document.querySelectorAll('#boards .node.folder')].find(
    n => child(n, '.fname').textContent === folder.name,
  );
  if (row) inlineRename(child(row, '.fname'), folder);
}

// A save rarely changes the sidebar. Rebuilding it only when its contents or order changed saves a repaint on every edit.
let sidebarShown = '';
const sidebarKey = () =>
  JSON.stringify([
    appState.boardList.map(b => [b.id, b.name, b.color, b.folder, b.parent]),
    appState.projects,
    appState.folders,
    appState.boardOrder,
    session.board?.id,
    session.board?.name,
  ]);
async function refreshBoardsAfterSave() {
  if (homeAt || document.querySelector('[contenteditable="true"]')) return refreshBoards();
  await loadLib();
  if (sidebarKey() !== sidebarShown) await refreshBoards();
}

// don't redraw under someone typing a name: the rename draws the list when it ends
const renaming = () => document.querySelector('#boards [contenteditable="true"], .home [contenteditable="true"]');

export async function refreshBoards() {
  if (renaming()) return;
  await loadLib();
  // a rename can open while the list loads
  if (renaming()) return;
  const el = $('boards');
  el.innerHTML = '';
  // inside a project (on Home or on one of its boards) the left box shows just that project; in All projects it shows everything
  const at = homeAt;
  const sf = at
    ? at.level === 'folder'
      ? appState.folders.find(x => x.id === at.id)
      : null
    : appState.folders.find(x => x.id === session.board?.folder);
  const sp =
    at?.level === 'project'
      ? appState.projects.find(x => x.id === at.id)
      : sf && appState.projects.find(x => x.id === sf.project);
  const scoped = at?.level !== 'all' && (sp || sf);
  $('treeLabel').textContent = scoped ? 'In this project' : 'Everything';
  if (scoped) {
    if (sp) {
      sp.open = true;
      el.appendChild(projectNode(sp));
    } else {
      const top = sf ? folderChain(sf)[0] : undefined;
      if (top) {
        top.open = true;
        el.appendChild(folderNode(top));
      }
    }
    $('homeBtn').classList.add('out');
    renderCrumbs();
    sidebarShown = sidebarKey();
    if (homeAt) renderHome();
    return;
  }
  sidebarShown = sidebarKey();
  $('homeBtn').classList.remove('out');
  appState.projects.forEach(p => {
    el.appendChild(projectNode(p));
  });
  looseFolders().forEach(f => {
    el.appendChild(folderNode(f));
  });
  const loose = document.createElement('div');
  loose.className = 'loose-zone';
  looseBoards().forEach(b => {
    loose.appendChild(boardRow(b));
  });
  el.appendChild(loose);
  dropZone(loose, 'board', id => moveBoard(id, null));
  dropZone(el, 'folder', id => putFolder(id, null, null));
  renderCrumbs();
  if (homeAt) renderHome();
}
export function initRowMenu() {
  // the little row buttons use the same line icons as the toolbar
  initRowIcons();
  whenWritten(() => void refreshBoardsAfterSave());

  // a board added from outside the app (Claude Code, a copied file): show it right away, and say where it went if it isn't in view
  window.__boardsChanged = async () => {
    const before = new Set(appState.boardList.map(b => b.id));
    await refreshBoards();
    const here = where().p,
      fresh = appState.boardList.filter(b => !before.has(b.id));
    for (const b of fresh) {
      const f = appState.folders.find(x => x.id === b.folder),
        p = f && appState.projects.find(x => x.id === f.project);
      if (p && here && p.id === here.id) say(`“${b.name}” just showed up in this project ✦`);
      else
        say(
          `“${b.name}” just showed up. You'll find it in ${p ? `your “${p.name}” project` : f ? `the “${f.name}” folder` : 'All projects'}.`,
        );
    }
  };

  addEventListener('focus', () => {
    if (session.board && !document.querySelector('[contenteditable="true"]')) window.__boardsChanged?.();
  });
}

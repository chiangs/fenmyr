import { actsNotSynced } from '../../shared/boardHome.ts';
import type { Folder, Project } from '../../shared/model.ts';
import type { BoardSummary } from '../../shared/ops.ts';
import { appState, session } from '../core/state.ts';
import { openGitBar } from '../repo/gitbar.ts';
import { addBoardTo } from '../repo/prototypes.ts';
import { repoMark } from '../repo/states.ts';
import { child } from '../ui/dom.ts';
import { boardClashMark, groupClashMark, idsUnder } from './clashMark.ts';
import { createFolder } from './create.ts';
import { closeHome } from './home.ts';
import { draggable, dropZone, inlineRename, nestBoard, reorderZone } from './nesting.ts';
import { openBoard } from './openBoard.ts';
import { type Kind, refreshBoards, renameBoard, renameNewFolder, rowMenu, type Thing } from './rowMenu.ts';
import { boardsIn, foldersIn, holdsBoard, moveBoard, putFolder, saveLib, subFolders, tint } from './tree.ts';

let FBTN: { add: string; ren: string; del: string };
export const FBTN_OF = (a: string) => (a === 'add' ? FBTN.add : a === 'ren' ? FBTN.ren : FBTN.del);

// One click opens a board and a double-click renames it right here, so a click waits a beat to tell them apart. The
// wait is shared by every row: the list can be drawn again between the two clicks, and the double-click on the new row
// must still cancel the open the first click started on the old one.
let tap: ReturnType<typeof setTimeout> | undefined;

// the left box: a small tree (projects ▸ folders ▸ boards)
export function boardRow(b: BoardSummary): Node {
  const r = document.createElement('div');
  r.className = `board-row${session.board && b.id === session.board.id ? ' on' : ''}${b.kind === 'prototype' ? ' proto' : ''}`;
  const shade = tint(b.color);
  r.innerHTML = `<i style="background:${shade}"></i><span></span>`;
  child(r, 'span').textContent = b.name;
  const name = child(r, 'span');
  name.after(boardClashMark(b.id, openFromList));
  r.onclick = () => {
    if (name.isContentEditable) return;
    clearTimeout(tap);
    tap = setTimeout(() => {
      void openBoard(b.id).then(opened => {
        if (opened) closeHome();
      });
    }, 230);
  };
  r.ondblclick = e => {
    e.stopPropagation();
    clearTimeout(tap);
    inlineRename(name, b, v => renameBoard(b, v));
  };
  const pen = document.createElement('button');
  pen.className = 'f-btn';
  pen.ariaLabel = pen.dataset.tip = 'Rename';
  pen.innerHTML = FBTN.ren;
  r.appendChild(pen);
  pen.onclick = e => {
    e.stopPropagation();
    clearTimeout(tap);
    inlineRename(name, b, v => renameBoard(b, v));
  };
  draggable(r, 'board', b.id);
  reorderZone(r, b);
  dropZone(r, 'board', id => nestBoard(id, b.id));
  r.oncontextmenu = e => rowMenu(e, 'board', b, name);
  const kids = appState.boardList.filter(x => x.parent === b.id);
  if (!kids.length) return r;
  const frag = document.createDocumentFragment(),
    sub = document.createElement('div');
  sub.className = 'sub-boards';
  kids.forEach(k => {
    sub.appendChild(boardRow(k));
  });
  frag.appendChild(r);
  frag.appendChild(sub);
  return frag;
}

// opening a board from the list closes Home, if it is open
const openFromList = (id: string) =>
  openBoard(id).then(opened => {
    if (opened) closeHome();
    return opened;
  });

function treeNode(obj: Thing, kind: Kind, count: number, kids: Node[], btns: [string, string, string][]) {
  const wrap = document.createElement('div');
  wrap.className = `node ${kind}${obj.open ? ' open' : ''}`;
  const pic = kind === 'project' ? 'pic' : 'fic',
    buttons = btns
      .map(([a, t, s]) => {
        const icon = FBTN_OF(a) || s;
        return `<button class="f-btn" data-a="${a}" data-tip="${t}" aria-label="${t}">${icon}</button>`;
      })
      .join('');
  wrap.innerHTML = `<div class="node-head"><span class="chev">▶</span><span class="${pic}"></span><span class="fname"></span><small>${count}</small>${buttons}</div><div class="node-body"></div>`;
  if (kind === 'project') child(wrap, '.pic').style.background = tint(obj.color ?? '');
  const name = child(wrap, '.fname'),
    body = child(wrap, '.node-body');
  name.textContent = obj.name;
  kids.forEach(k => {
    body.appendChild(k);
  });
  if (!kids.length) {
    const empty = kind === 'project' ? 'No folders yet' : 'Drag boards in here';
    body.innerHTML = `<div class="folder-empty">${empty}</div>`;
  }
  // a row with no rename button, such as Not synced, keeps its name
  if (btns.some(([a]) => a === 'ren'))
    name.ondblclick = e => {
      e.stopPropagation();
      inlineRename(name, obj);
    };
  return { wrap, name };
}

export function folderNode(f: Folder): HTMLElement {
  const inside = boardsIn(f.id),
    subs = subFolders(f.id),
    // Not synced is the project's own: it keeps its name and its place
    fixed = actsNotSynced(appState, f);
  if (holdsBoard(f)) f.open = true;
  const add: [string, string, string] = [
      'add',
      f.kind === 'prototyping' ? 'New prototype in this folder' : 'New board in this folder',
      '+',
    ],
    { wrap, name } = treeNode(
      f,
      'folder',
      inside.length + subs.length,
      [...subs.map(folderNode), ...inside.map(boardRow)],
      fixed ? [add] : [add, ['ren', 'Rename', '✎']],
    );
  wrap.classList.toggle('proto', f.kind === 'prototyping');
  wrap.classList.toggle('not-synced', fixed);
  name.after(groupClashMark(idsUnder([f])));
  child(wrap, '.node-head').onclick = async e => {
    const a = e.target instanceof Element ? e.target.closest<HTMLElement>('.f-btn')?.dataset.a : undefined;
    if (a === 'add') return addBoardTo(f);
    if (a === 'ren') return inlineRename(name, f);
    if (a === 'del') {
      for (const b of inside) await moveBoard(b.id, null);
      subs.forEach(x => {
        x.parent = f.parent;
        if (!x.parent) delete x.parent;
      });
      appState.folders = appState.folders.filter(x => x !== f);
      await saveLib();
      return refreshBoards();
    }
    if (name.isContentEditable) return;
    f.open = !f.open;
    wrap.classList.toggle('open', f.open);
    saveLib();
  };
  if (!fixed) draggable(child(wrap, '.node-head'), 'folder', f.id);
  child(wrap, '.node-head').oncontextmenu = e => rowMenu(e, 'folder', f, name);
  dropZone(child(wrap, '.node-head'), 'board', id =>
    moveBoard(id, f.id).then(() => {
      f.open = true;
    }),
  );
  dropZone(child(wrap, '.node-head'), 'folder', id => {
    putFolder(id, f);
  });
  return wrap;
}

export function projectNode(p: Project): HTMLElement {
  const fs = foldersIn(p.id);
  if (fs.some(holdsBoard)) p.open = true;
  const { wrap, name } = treeNode(p, 'project', fs.length, fs.map(folderNode), [
    ['add', 'New folder in this project', '+'],
    ['ren', 'Rename', '✎'],
  ]);
  child(wrap, '.node-head').onclick = async e => {
    const a = e.target instanceof Element ? e.target.closest<HTMLElement>('.f-btn')?.dataset.a : undefined;
    if (a === 'add') {
      p.open = true;
      return renameNewFolder(await createFolder({ project: p.id, folder: null }));
    }
    if (a === 'ren') return inlineRename(name, p);
    if (a === 'del') {
      fs.forEach(f => {
        f.project = null;
      });
      appState.projects = appState.projects.filter(x => x !== p);
      await saveLib();
      return refreshBoards();
    }
    if (name.isContentEditable) return;
    p.open = !p.open;
    wrap.classList.toggle('open', p.open);
    saveLib();
  };
  if (p.repo) {
    // the room after the name, which holds the mark, so it never reads as part of the count at the row's end
    const room = document.createElement('span');
    room.className = 'repo-room';
    room.append(repoMark(p.repo.path, () => openGitBar(p)));
    wrap.classList.add('linked');
    name.after(room);
  }
  (wrap.querySelector('.repo-room') ?? name).after(groupClashMark(idsUnder(fs)));
  child(wrap, '.node-head').oncontextmenu = e => rowMenu(e, 'project', p, name);
  dropZone(child(wrap, '.node-head'), 'folder', id => {
    putFolder(id, null, p.id);
    p.open = true;
  });
  return wrap;
}

// the row buttons' icons, drawn once the icon set has loaded
export function initRowIcons() {
  FBTN = { add: Icon('plus'), ren: Icon('edit'), del: Icon('close') };
}

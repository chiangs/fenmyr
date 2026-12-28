// Deleting a board, a folder or a project: the question, and what happens once the person has said yes. A project linked
// to a repo (#518) says first what isn't pushed yet and offers Push first, and its files go to the system's trash rather
// than being deleted (projectTrash.ts). The row menu reaches these through setDeleting, since this module imports it.
import { messageOf } from '../core/base.ts';
import { forgetFailedSave } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { dueForget } from '../features/due.ts';
import { say } from '../myra/say.ts';
import { dropWaiting } from '../proto/buildSlot.ts';
import { hostBusy } from '../proto/buildWait.ts';
import {
  type Code,
  codeHeld,
  codeWords,
  NO_NOTES,
  offerRemoval,
  type RepoNotes,
  removeCode,
  repoNotes,
} from '../repo/codeFolder.ts';
import { pushFirst } from '../repo/gitActions.ts';
import { keepOnScreen } from '../ui/popover.ts';
import { confirmDelete } from './confirmDelete.ts';
import { leaveForDelete } from './nextBoard.ts';
import { type Kind, refreshBoards, setDeleting, type Thing } from './rowMenu.ts';
import { goesWith, saveLib } from './tree.ts';

async function dropBoard(id: string) {
  for (const k of appState.boardList.filter(x => x.parent === id)) await dropBoard(k.id);
  dropWaiting(id);
  forgetFailedSave(id);
  await Fenmyr.remove(id);
  dueForget(id);
}

// A linked project's files go to the trash together once its code has, and the boards are then forgotten here. False
// when the repo is busy, with nothing moved.
async function trashLinked(root: string, id: string, ids: readonly string[]) {
  const r = await Fenmyr.projectTrash({ root, id });
  if (r.kind === 'busy') {
    hostBusy('delete it');
    return false;
  }
  for (const b of ids) await dropBoard(b);
  return true;
}

/** Deletes what a row holds, once the person has said so: here, or in the clash review for a board. */
async function destroy(kind: Kind, obj: Thing) {
  const { boards: ids, folders } = goesWith(kind, obj.id);
  if (codeHeld(ids)) return;
  const root = kind === 'project' ? appState.projects.find(p => p.id === obj.id)?.repo?.path : undefined,
    current = session.board?.id;
  if (current && ids.includes(current)) await leaveForDelete(new Set(ids), current);
  const left = new Set<string>(),
    removed: Code[] = [];
  try {
    for (const id of ids) {
      // the code before its board: stopped in between, the board is still here to ask about it
      const code = await removeCode(id, left);
      if (code) removed.push(code);
      if (!root) await dropBoard(id);
      left.add(id);
    }
    if (root && !(await trashLinked(root, obj.id, ids))) return refreshBoards();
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
  // a deleted project leaves the rest of its repo as it is
  if (kind !== 'project') await offerRemoval(removed);
}

/** The question in the row menu `m`, in place of its items. For a linked project it says, once git has answered, what
 *  isn't pushed yet, and Push first pushes it and asks again. */
async function ask(m: HTMLElement, kind: Kind, obj: Thing, n: number) {
  const project = kind === 'project' ? appState.projects.find(x => x.id === obj.id) : undefined,
    code = codeWords(goesWith(kind, obj.id).boards, project);
  let shown = '';
  const show = ({ unpushed, online }: RepoNotes) => {
    const said = [code, unpushed, online].filter(Boolean).join(' '),
      question = confirmDelete(kind, obj, n, said, unpushed !== '');
    // git often adds nothing, and a button drawn again under a press loses its click
    if (question === shown) return;
    shown = question;
    m.innerHTML = question;
    keepOnScreen(m);
  };
  // git is asked while the question shows, and what it says joins it
  const askGit = async () => {
    const notes = project?.repo ? await repoNotes(project) : NO_NOTES;
    if (m.isConnected) show(notes);
  };
  m.classList.add('confirm');
  show(NO_NOTES);
  m.onclick = async ev => {
    const at = ev.target instanceof Element ? ev.target.closest<HTMLElement>('[data-m]') : null;
    if (at?.dataset.m === 'yes') {
      m.remove();
      return destroy(kind, obj);
    }
    if (at?.dataset.m === 'no') return m.remove();
    if (at?.dataset.m !== 'push' || !project) return;
    for (const b of m.querySelectorAll('button')) b.disabled = true;
    at.textContent = 'Pushing…';
    shown = '';
    // when it can't push, the chat says why, and the question is asked again as git now sees it either way
    await pushFirst(project).catch((e: unknown) => say(messageOf(e), 8000));
    return askGit();
  };
  await askGit();
}

export function initDeleting() {
  setDeleting({ ask, destroy });
}

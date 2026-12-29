import type { Board, Project, StoredBoard } from '../../shared/model.ts';
import type { GitStatus } from '../../shared/ops.ts';
import { type CommitScope, folderName, githubOf, inCommit, PROTO_DIR, placeIn, protoSlug } from '../../shared/repos.ts';
import { save } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { changeBoard } from '../library/boardWrites.ts';
import { homeAt } from '../library/home.ts';
import { say } from '../myra/say.ts';
import { runningBuild } from '../proto/buildSlot.ts';
import { hostBusy } from '../proto/buildWait.ts';
import { askGit } from './askGit.ts';
import { pushWaits } from './gitActions.ts';
import { repoChanged } from './gitbar.ts';
import { committedWords } from './nextStep.ts';
import { plural } from './states.ts';

type Prototype = Extract<StoredBoard, { kind: 'prototype' }>;

// a prototype's code lives in its project's repo
export const rootOf = (b: { folder?: string | null }) => {
  const f = appState.folders.find(x => x.id === b.folder);
  return appState.projects.find(p => p.id === f?.project)?.repo?.path ?? null;
};

/** Where git acts: a project's repo, and the prototype it was asked about when there is one. */
export type RepoPlace = { project: Project; root: string; proto: Extract<Board, { kind: 'prototype' }> | null };

export function placeOf(b: Board): RepoPlace | null {
  const root = rootOf(b),
    project = appState.projects.find(p => p.repo?.path === root);
  return root && project ? { project, root, proto: b.kind === 'prototype' ? b : null } : null;
}

/** The project Home is showing, itself or one of its folders. Null on All projects, and while Home is closed. */
export function homeProject(): Project | null {
  if (!homeAt) return null;
  const { level, id } = homeAt,
    within = level === 'folder' ? appState.folders.find(f => f.id === id)?.project : id;
  return appState.projects.find(p => p.id === within) ?? null;
}

/** A project's repo as a whole, or null when it has none. */
export const wholeRepo = (project: Project | null): RepoPlace | null =>
  project?.repo ? { project, root: project.repo.path, proto: null } : null;

/** The place the person is looking at: the project or folder open in Home, else the open board's. Null when its project
 *  has no repo, or Home shows every project. */
export function openPlace(): RepoPlace | null {
  if (homeAt) return wholeRepo(homeProject());
  return session.board ? placeOf(session.board) : null;
}

/** What a commit made from a place takes: the open prototype's own changes, or every prototype's. */
export const scopeOf = ({ proto }: RepoPlace): CommitScope =>
  proto ? { kind: 'prototype', dir: proto.proto.dir } : { kind: 'project' };

const failed = (e: unknown) => say(e instanceof Error ? e.message : String(e), 6000);

async function setDir(id: string, dir: string) {
  if (session.board?.id === id && session.board.kind === 'prototype') {
    session.board.proto = { ...session.board.proto, dir };
    return save();
  }
  await changeBoard(id, b => {
    if (b.kind !== 'prototype') return false;
    b.proto = { ...b.proto, dir };
    return true;
  });
}

// After a prototype board is renamed: offer to rename its code folder to match. Saying no changes nothing.
export function offerRename(b: StoredBoard) {
  if (b.kind !== 'prototype') return;
  const root = rootOf(b),
    now = b.proto.dir.split('/').pop() ?? '',
    want = protoSlug(b.name ?? '');
  if (!root || now === want || now.startsWith(`${want}-`)) return;
  const { dir } = b.proto;
  askGit(
    `I can rename ${dir} to prototypes/${want} with git mv. Rename it?`,
    'Your code keeps working either way. Renaming only makes the folder name match the board, and the history follows it.',
    [
      {
        label: 'Rename',
        cls: 'next',
        run: () =>
          Fenmyr.protoRename({ root, dir, name: b.name ?? want })
            .then(r => setDir(b.id, r.dir).then(() => say(`Renamed it to ${r.dir} ✦`, 4000)))
            .catch(failed),
      },
      { label: 'Keep the old name', quiet: true, run: () => {} },
    ],
  );
}

async function findIt(b: Prototype, root: string) {
  const picked = await Fenmyr.repoPick();
  if (!picked) return;
  const rel = placeIn(root, picked) ?? '';
  if (!PROTO_DIR.test(rel)) return say(`That folder isn't one of the prototypes in ${root}/prototypes.`, 6000);
  await setDir(b.id, rel);
  say(`Found it. This board uses ${rel} now ✦`, 4000);
}

// When a prototype board opens and its code folder is gone, because it was moved or deleted outside Fenmyr.
export async function checkCode(b: StoredBoard) {
  if (b.kind !== 'prototype') return;
  const root = rootOf(b);
  if (!root || (await Fenmyr.protoExists({ root, dir: b.proto.dir }).catch(() => true))) return;
  const { dir, stack, kind } = b.proto;
  askGit(
    `I can't find ${dir} in ${root}. It may have been moved or deleted outside Fenmyr.`,
    'Show me where it is now, or I can bring it back as it was at the last commit (or as a fresh start if it was never committed).',
    [
      { label: 'Find it…', cls: 'next', run: () => findIt(b, root).catch(failed) },
      {
        label: 'Bring it back',
        run: () =>
          Fenmyr.protoRestore({ root, dir, name: b.name ?? 'Prototype', stack, ...(kind ? { kind } : {}) })
            .then(how =>
              say(
                how === 'restored'
                  ? `It's back as it was at the last commit ✦`
                  : 'It was never committed, so I made a fresh start ✦',
                5000,
              ),
            )
            .catch(failed),
      },
    ],
  );
}

// ---------- a deleted prototype's code ----------
export type Code = { root: string; dir: string; name: string };

function codeOfBoard(id: string): Code | null {
  const b = appState.boardList.find(x => x.id === id),
    root = b ? rootOf(b) : null;
  return b?.kind === 'prototype' && root ? { root, dir: b.dir, name: b.name } : null;
}

// boards copied before a copy had its own code can share a folder, which stays until the last of them goes
const sharedAfter = (code: Code, leaving: ReadonlySet<string>) =>
  appState.boardList.some(
    b => !leaving.has(b.id) && b.kind === 'prototype' && b.dir === code.dir && rootOf(b) === code.root,
  );

/** What the question before a delete says of the code in it, and of a project's repo. Empty when there is neither. A
 *  linked project's boards and code go to the trash, and its folder too when Fenmyr made it (projectTrash.ts). */
export function codeWords(ids: readonly string[], project: Project | undefined) {
  const leaving = new Set(ids),
    codes = ids.flatMap(id => codeOfBoard(id) ?? []),
    going = new Map(codes.filter(c => !sharedAfter(c, leaving)).map(c => [c.dir, c])),
    [one] = going.values(),
    root = project?.repo?.path,
    said: string[] = [];
  if (root) {
    const code =
      going.size === 1 && one
        ? ` and the code in ${folderName(one.root)}/${one.dir}`
        : going.size
          ? ` and the code of its ${going.size} prototypes`
          : '';
    said.push(`Its boards${code} move to the trash.`);
    said.push(
      project.repo?.made
        ? `The folder ${root} goes too, if nothing else is in it.`
        : `Everything else in ${root} stays.`,
    );
    return said.join(' ');
  }
  if (going.size === 1 && one)
    said.push(`This can’t be undone, but the code in ${folderName(one.root)}/${one.dir} moves to the trash.`);
  else if (going.size)
    said.push(`This can’t be undone, but the code of its ${going.size} prototypes moves to the trash.`);
  else if (codes.length) said.push('This can’t be undone.');
  if (codes.some(c => sharedAfter(c, leaving))) said.push('Code that another board uses stays.');
  return said.join(' ');
}

export type RepoNotes = { unpushed: string; online: string };
export const NO_NOTES: RepoNotes = { unpushed: '', online: '' };
/** What the question before deleting a linked project says of its repo, from what git says: work a push would still
 *  send (commits not pushed, and its boards' and prototypes' changes not committed), and the copy online. Each '' when
 *  there's none, and the work only when there is somewhere to push it. */
export async function repoNotes(project: Project): Promise<RepoNotes> {
  if (!project.repo) return NO_NOTES;
  const s = await Fenmyr.gitStatus(project.repo.path).catch(() => null),
    url = s?.kind === 'repo' ? (s.remotes.find(r => r.name === 'origin') ?? s.remotes[0])?.url : undefined,
    gh = url ? githubOf(url) : project.repo.github,
    where = gh ? `on GitHub at ${gh.owner}/${gh.name}` : url ? `at ${url}` : '',
    online = where && `A copy may still be ${where}. Delete it there if you don’t want it.`;
  if (s?.kind !== 'repo' || !url) return { unpushed: '', online };
  const files = s.changed.filter(c => inCommit({ kind: 'project' }, c.path)).length,
    commits = s.upstream ? (s.ahead ? plural(s.ahead, 'commit') : '') : s.head ? 'Its commits' : '',
    parts = [commits, files ? plural(files, 'changed file') : ''].filter(Boolean),
    one = parts.length === 1 && (s.ahead === 1 || (!commits && files === 1));
  return { unpushed: parts.length ? `${parts.join(' and ')} ${one ? 'isn’t' : 'aren’t'} pushed yet.` : '', online };
}

/** True, once she has said so, while a build runs in a repo these boards' code would leave. */
export function codeHeld(ids: readonly string[]) {
  const root = runningBuild()?.root;
  if (!root || !ids.some(id => codeOfBoard(id)?.root === root)) return false;
  hostBusy('delete it');
  return true;
}

/** Moves a board's code to the trash, before the board goes. `left` holds the boards this delete already took. Answers
 *  what it moved, or null when the board has no code of its own or it was gone already. */
export async function removeCode(id: string, left: ReadonlySet<string>): Promise<Code | null> {
  const code = codeOfBoard(id);
  if (!code || sharedAfter(code, new Set([...left, id]))) return null;
  const r = await Fenmyr.protoRemove({ root: code.root, dir: code.dir });
  if (r.kind === 'busy') throw new Error('I’m still building. You can delete it once it’s done.');
  return r.kind === 'removed' ? code : null;
}

async function commitRemoval(codes: readonly Code[]) {
  let last: GitStatus | undefined;
  for (const { root, dir, name } of codes) {
    const done = await Fenmyr.gitCommit({ root, scope: { kind: 'prototype', dir }, message: `Remove ${name}` });
    if (done.kind === 'busy') {
      hostBusy('commit');
      return;
    }
    last = done;
  }
  const root = codes[0]?.root;
  if (!last || !root) return;
  say(committedWords(last, 'The removal', pushWaits(root)), 6000);
  void repoChanged(root);
}

/** After a delete: offers to commit the removal. Code git never had leaves nothing to commit, so she doesn't ask. */
export async function offerRemoval(removed: readonly Code[]) {
  const root = removed[0]?.root;
  if (!root) return;
  void repoChanged(root);
  const s = await Fenmyr.gitStatus(root).catch(() => null);
  if (s?.kind !== 'repo') return;
  const codes = removed.filter(c => s.changed.some(x => x.change === 'deleted' && x.path.startsWith(`${c.dir}/`))),
    [one] = codes;
  if (!one) return;
  const repo = folderName(root),
    branch = s.branch ?? 'this branch',
    asks =
      codes.length === 1
        ? `Commit the removal of ${repo}/${one.dir} to ${branch}? Message: “Remove ${one.name}”`
        : `Commit the removal of ${codes.length} prototypes from ${repo} to ${branch}, one commit each?`,
    online = s.remotes.length ? ' The online copy keeps it until you push.' : '';
  askGit(
    asks,
    `The code is in the trash. Committing records in the project’s history that it’s gone, and its older versions stay there.${online}`,
    [
      { label: 'Commit', cls: 'next', run: () => commitRemoval(codes).catch(failed) },
      { label: 'Not now', quiet: true, run: () => {} },
    ],
  );
}

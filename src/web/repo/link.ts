import { notSyncedOf } from '../../shared/boardHome.ts';
import type { Project } from '../../shared/model.ts';
import type { RepoSuggestion } from '../../shared/ops.ts';
import { type GitHubRepo, githubOf, repoClash } from '../../shared/repos.ts';
import { $ } from '../core/dom.ts';
import { appState } from '../core/state.ts';
import { createFirstFolder, uniqueName } from '../library/create.ts';
import { openHome } from '../library/home.ts';
import { loadLib } from '../library/nesting.ts';
import { refreshBoards } from '../library/rowMenu.ts';
import { draftProject, giveNotSynced, moveBoard, saveLib } from '../library/tree.ts';
import { chirp, say } from '../myra/say.ts';
import { setTab } from '../settings/colors.ts';
import { child, closestTo, esc } from '../ui/dom.ts';
import { showDialog } from '../ui/popover.ts';
import { wholeRepo } from './codeFolder.ts';
import { type Copy, getSteps } from './getRepo.ts';
import { renderGitBar } from './gitbar.ts';
import { installCommand } from './install.ts';
import { boardsGoing, leaveSteps } from './linkLeaving.ts';
import { type GitHubLink, type GitHubStep, type Repo, type Step, screen } from './linkScreens.ts';
import { adoptPrototypes, newPrototypingFolder } from './prototypes.ts';
import { activeAccount, markWarned, visibility, wasWarned } from './publicRepo.ts';
import { putSteps } from './putOnGitHub.ts';
import { plural } from './states.ts';
import { type ReadIn, readIn } from './sync.ts';

const NONE: RepoSuggestion = { kind: 'none' };
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Lets go of the repo. Not synced means nothing without one: it goes when it is empty, and otherwise stays as an ordinary
// folder (actsNotSynced), its mark kept so linking again takes it back.
function unlink(p: Project) {
  delete p.repo;
  const own = notSyncedOf(appState.folders, p.id);
  if (own && !appState.boardList.some(b => b.folder === own.id) && !appState.folders.some(f => f.parent === own.id))
    appState.folders = appState.folders.filter(f => f !== own);
}

// The project menu's Repo… dialog: a folder suggested or chosen, or the repo got from GitHub, made a repo if needed, who
// commits named, and linked. Saving reloads the library, so the project is looked up by id each time rather than kept.
// then: what comes next once it's linked, such as naming a new prototype; Done goes on to it.
export const linkRepo = (project: Project, then?: () => unknown) => repoDialog(project, then);

/** A new project from a repo on GitHub, in the same dialog. It is a draft, in memory only, until its repo is on this
 *  computer, so stopping before then leaves no project behind. name: what the person called it, or '' for the repo's own
 *  name. back: returns to where the dialog was opened from. */
export const projectFromGitHub = (name: string, back: () => unknown) =>
  repoDialog(draftProject(name), undefined, { name, back });

type Draft = { name: string; back: () => unknown };

function repoDialog(first: Project, then?: () => unknown, draft?: Draft) {
  const title = draft ? 'New project from GitHub' : esc(`Repo for “${first.name}”`);
  const live = () => appState.projects.find(x => x.id === first.id) ?? first;
  const d = showDialog(`<div class="tdlg rl" role="dialog"><h3>${title}</h3><div class="rl-body"></div></div>`);
  const body = child(d, '.rl-body');
  let step: Step = { kind: 'start', suggested: NONE, boards: 0 },
    // what the public-repo question goes back to, and on to
    before: Step = step,
    onYes: () => Promise<unknown> = async () => undefined,
    // the folder this dialog made, and the GitHub repo it was got from, for the link to record
    made: string | null = null,
    cloned: GitHubLink | null = null,
    copy: Copy | null = null,
    // a draft is becoming a project, which is seen through or taken back, never left halfway
    joining = false;
  const show = (s: Step) => {
    const field = document.activeElement,
      caret = field instanceof HTMLInputElement && field.id === 'rlAddr' ? field.selectionStart : null;
    if (s.kind !== 'asking') step = s; // Back goes to a screen, never to a wait
    body.innerHTML = screen(s, !!draft);
    // focus inside the dialog, so Escape reaches it on screens with nothing to type
    body.querySelector<HTMLElement>('input, select, .set-btn.hot, .set-btn')?.focus();
    // an address being typed goes on where it was when GitHub's list comes in
    const again = body.querySelector<HTMLInputElement>('#rlAddr');
    if (caret === null || !again) return;
    again.focus();
    again.setSelectionRange(caret, caret);
  };
  const fail = (e: unknown) => show({ kind: 'error', message: words(e) });
  const start = async () => {
    const p = live(),
      suggested = await Fenmyr.repoSuggest(p.name).catch(() => NONE);
    show({ kind: 'start', suggested, boards: boardsGoing(p) });
  };

  // Asks before boards go to a GitHub repo that isn't known to be private, then goes on; true when there's nothing to ask
  async function publicOk(gh: GitHubRepo, account: string, known: boolean | null, yes: string, go: () => unknown) {
    const p = live();
    if (wasWarned(p, gh)) return true;
    const seen = known === null ? await visibility(gh, account) : known ? 'public' : 'private';
    if (seen === 'private') return true;
    before = step;
    onYes = async () => {
      markWarned(p, gh);
      await go();
    };
    const boards = boardsGoing(p) + keeping();
    show({ kind: 'public', where: `${gh.owner}/${gh.name}`, known: seen === 'public', boards, yes });
    return false;
  }

  // A copy that worked is never deleted, so when it ends up linked to nothing the person is told where it is
  const close = () => {
    if (joining) return;
    d.remove();
    if (!copy || appState.projects.some(p => p.repo?.path === copy?.path)) return;
    const none = draft ? 'I stopped before making the project.' : 'I stopped before linking it.';
    say(`${none} The copy of ${copy.owner}/${copy.name} is still in ${copy.shown}.`, 9000);
  };

  const link = async (r: Repo) => {
    if (!draft) return linkTo(r);
    if (!d.isConnected) return;
    joining = true;
    try {
      await linkTo(r);
    } finally {
      joining = false;
    }
  };

  const linkTo = async (r: Repo) => {
    let read: ReadIn | 'unread' | null = null;
    await keepThem();
    const p = live();
    if (p.repo?.path !== r.root) {
      p.repo = { path: r.root, ...(made === r.root ? { made: true } : {}), ...(cloned ? { github: cloned } : {}) };
      if (draft) {
        p.name = uniqueName(appState.projects, draft.name || copy?.name || 'New project');
        appState.projects.push(p);
      }
      // what stays on this computer goes in Not synced, first in the project
      giveNotSynced();
      // a library that can't be saved is read again, so no later save links the project, or adds it, behind their back
      await saveLib().catch(async e => {
        await loadLib();
        throw e;
      });
      await refreshBoards();
      chirp(`Linked “${p.name}” to its repo ✦`, 3000);
      // what another computer put in the repo comes in first, its prototyping folder with it, so none is made twice
      read = await readIn(wholeRepo(live())).catch((): 'unread' => 'unread');
      // a new project has somewhere for its first board, when its repo brought no folder for one
      if (draft && !appState.folders.some(f => f.project === p.id && !f.kind)) await createFirstFolder(live());
      // a linked project is ready for prototypes, so it gets somewhere to keep them
      if (!appState.folders.some(f => f.project === p.id && f.kind === 'prototyping')) await newPrototypingFolder(p);
      await adoptPrototypes(live());
    }
    if (draft) {
      const n = boardsGoing(live()),
        came = n ? `, with ${plural(n, 'board')}` : '. Its repo has no boards yet';
      d.remove();
      openHome(`project:${p.id}`);
      return chirp(`“${live().name}” is here from GitHub${came} ✦`, 5000);
    }
    show({ kind: 'linked', repo: r, github: live().repo?.github ?? null, came: read });
  };

  // a repo with a GitHub origin of its own may be public: its boards go there at the next push
  const linkAsking = async (r: Repo) => {
    const origin = r.remotes.find(x => x.name === 'origin'),
      gh = origin ? githubOf(origin.url) : null;
    if (!gh || cloned || live().repo?.path === r.root) return link(r);
    const watched = d.isConnected,
      ok = await publicOk(gh, await activeAccount(), null, 'Link it', () => link(r));
    if (ok && (d.isConnected || !watched)) return link(r);
  };

  const { askLeaving, answerLeaving, keepThem, keeping } = leaveSteps({
    show,
    open: () => d.isConnected,
    project: live,
    link: linkAsking,
    moveBoard,
    firstFolder: createFirstFolder,
    refresh: refreshBoards,
  });

  const check = async (dir: string) => {
    const st = await Fenmyr.gitStatus(dir);
    switch (st.kind) {
      case 'noGit':
        return show({ kind: 'noGit', dir, install: await installCommand('git') });
      case 'missing':
        return show({ kind: 'gone', path: dir });
      case 'folder': {
        const other = repoClash(appState.projects, first.id, dir);
        return show(other ? { kind: 'clash', other: other.name } : { kind: 'notRepo', dir });
      }
      case 'repo': {
        const other = repoClash(appState.projects, first.id, st.root);
        if (other) return show({ kind: 'clash', other: other.name });
        if (!st.identity.name || !st.identity.email)
          return show({ kind: 'identity', root: st.root, ...st.identity, problem: '' });
        return askLeaving(st);
      }
      default: {
        const unhandled: never = st;
        return unhandled;
      }
    }
  };

  const onGitHub = async (s: GitHubStep, gh: GitHubRepo) => {
    const p = live();
    if (!p.repo) return;
    p.repo = { ...p.repo, github: { ...gh, account: s.account } };
    await saveLib();
    await refreshBoards();
    chirp(`“${p.name}” is on GitHub as ${gh.owner}/${gh.name} ✦`, 3500);
    // the bar of a board open in this project says it at once, not only when the window is next come back to
    void renderGitBar();
    return check(s.repo.root);
  };

  const { openGitHub, typedOn, saveGitHub, pickRepos, useRepo } = putSteps({
    show,
    body,
    project: live,
    publicOk,
    onGitHub,
  });
  const { fromGitHub, listRepos, getRepo, getAddress } = getSteps({
    show,
    step: () => step,
    keep: s => {
      step = s;
      // what was wrong with the last address isn't with this one
      for (const p of body.querySelectorAll('.rl-problem')) p.textContent = '';
    },
    open: () => d.isConnected,
    project: live,
    publicOk,
    arrived: got => {
      copy = got;
      made = got.path;
      cloned = got.account ? { owner: got.owner, name: got.name, account: got.account } : null;
      if (!draft || d.isConnected) return true;
      close();
      return false;
    },
    check: path => check(path),
  });

  const act = async (a: string, at: HTMLElement | SVGElement) => {
    switch (a) {
      case 'done': {
        close();
        if (live().repo) then?.();
        return;
      }
      case 'pick': {
        cloned = null;
        const dir = await Fenmyr.repoPick();
        return dir ? check(dir) : show(step);
      }
      case 'useSuggested': {
        if (step.kind !== 'start' || step.suggested.kind !== 'free') return;
        const dir = step.suggested.path;
        cloned = null;
        await Fenmyr.gitInit(dir, true);
        made = dir;
        return check(dir);
      }
      case 'fromGitHub':
        return fromGitHub();
      case 'getRepo': {
        const chosen = step.kind === 'fromGitHub' ? step.repos?.[Number(at.dataset.i)] : undefined;
        return chosen && step.kind === 'fromGitHub' ? getRepo(chosen, step.account) : undefined;
      }
      case 'getAddress':
        return getAddress();
      case 'openHolder': {
        const p = step.kind === 'linkedHere' ? step.project : null,
          has = step.kind === 'boardsHere' && step.here.kind === 'open' ? step.here.project : p;
        close();
        return has ? openHome(`project:${has.id}`) : undefined;
      }
      // the copy goes to the project that has its boards, and this dialog with it
      case 'linkHolder': {
        if (step.kind !== 'boardsHere' || step.here.kind !== 'link' || !copy) return;
        first = step.here.project;
        draft = then = undefined;
        child(d, 'h3').textContent = `Repo for “${first.name}”`;
        // its other boards go to this repo too, which nobody has been asked about yet
        const { owner, name, account, path } = copy,
          go = () => check(path),
          as = account ?? (await activeAccount());
        return (await publicOk({ owner, name }, as, null, 'Link it', go)) ? go() : undefined;
      }
      case 'useExisting':
        return step.kind === 'github' ? pickRepos(typedOn(step, true)) : undefined;
      case 'useRepo': {
        const chosen = step.kind === 'pickGitHub' ? step.repos?.[Number(at.dataset.i)] : undefined;
        return chosen && step.kind === 'pickGitHub' ? useRepo(step, chosen) : undefined;
      }
      case 'publicYes':
        return onYes();
      case 'recheck':
        return step.kind === 'noGit' ? check(step.dir) : undefined;
      case 'copy':
        return navigator.clipboard.writeText(step.kind === 'noGit' ? (step.install ?? '') : '');
      case 'init': {
        if (step.kind !== 'notRepo') return;
        await Fenmyr.gitInit(step.dir);
        return check(step.dir);
      }
      case 'identity': {
        if (step.kind !== 'identity') return;
        const field = (id: string) => child(d, id, HTMLInputElement),
          typed = { root: step.root, name: field('#rlName').value, email: field('#rlEmail').value };
        try {
          await Fenmyr.gitSetIdentity({ path: typed.root, ...typed, everywhere: field('#rlEvery').checked });
        } catch (e) {
          return show({ kind: 'identity', ...typed, problem: words(e) });
        }
        return check(typed.root);
      }
      case 'leaveKeep':
      case 'leaveTake':
        return step.kind === 'leaving' ? answerLeaving(step, a === 'leaveKeep') : undefined;
      case 'unlink':
        return show({ kind: 'unlink', path: live().repo?.path ?? '' });
      case 'github':
        return step.kind === 'linked' ? openGitHub(step.repo) : undefined;
      case 'useGitHub':
      case 'createGitHub':
        return step.kind === 'github' ? saveGitHub(step, a === 'createGitHub') : undefined;
      case 'openHelpers':
        d.remove();
        $('gearBtn').click();
        return setTab('connections');
      case 'back': {
        if (step.kind === 'public') return show(before);
        if (step.kind === 'pickGitHub') return show(step.from);
        if (step.kind === 'useRefused') return show(step.list);
        if (step.kind === 'linkedHere') return show(step.from);
        if (draft) {
          d.remove();
          return draft.back();
        }
        const repo = live().repo;
        return repo ? check(repo.path) : start();
      }
      case 'unlinkYes': {
        const p = live(),
          path = p.repo?.path ?? '';
        unlink(p);
        // the host brings the boards back before it lets go of the repo, and refuses when it can't: still linked then
        await saveLib().catch(async e => {
          await loadLib();
          throw e;
        });
        await refreshBoards();
        d.remove();
        return chirp(
          `“${p.name}” is unlinked. Its boards are in Fenmyr’s folder, and the prototypes’ code is in ${path}`,
          5000,
        );
      }
      default:
        return undefined;
    }
  };

  d.onclick = e => {
    // the second click of a double click on what opened this lands on the backdrop, and is not meant to close it
    if (e.target === d) return e.detail < 2 ? close() : undefined;
    const at = closestTo(e.target, '[data-a]'),
      a = at?.dataset.a;
    if (!at || !a) return;
    for (const b of body.querySelectorAll('button')) b.disabled = true;
    act(a, at).catch(fail);
  };
  // another account's repos, when Get it from GitHub or Use one already on GitHub has more than one to choose from
  d.onchange = e => {
    if (!(e.target instanceof HTMLSelectElement)) return;
    if (step.kind === 'fromGitHub') listRepos(step.accounts, e.target.value).catch(fail);
    if (step.kind === 'pickGitHub') pickRepos({ ...step.from, account: e.target.value }).catch(fail);
  };
  d.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.id === 'rlAddr' && !e.isComposing) {
      // the next screen may be up before this press ends, and would take it for a press of its own first button
      e.preventDefault();
      child(d, '[data-a="getAddress"]').click();
    }
  };
  if (draft) {
    show({ kind: 'fromGitHub', accounts: [], account: '', repos: null, address: '', problem: '' });
    return void fromGitHub().catch(fail);
  }
  const linked = live().repo;
  if (linked) check(linked.path).catch(fail);
  else start().catch(fail);
}

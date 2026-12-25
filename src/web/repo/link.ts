import { inRepoOf, notSyncedOf } from '../../shared/boardHome.ts';
import type { Project } from '../../shared/model.ts';
import type { GhRepo, GhUse, RepoSuggestion } from '../../shared/ops.ts';
import { type GitHubRepo, githubOf, repoClash, repoNameFor } from '../../shared/repos.ts';
import { $ } from '../core/dom.ts';
import { appState } from '../core/state.ts';
import { loadLib } from '../library/nesting.ts';
import { refreshBoards } from '../library/rowMenu.ts';
import { giveNotSynced, saveLib } from '../library/tree.ts';
import { chirp } from '../myra/say.ts';
import { setTab } from '../settings/colors.ts';
import { child, closestTo, esc } from '../ui/dom.ts';
import { showDialog } from '../ui/popover.ts';
import { wholeRepo } from './codeFolder.ts';
import { renderGitBar } from './gitbar.ts';
import { installCommand } from './install.ts';
import { showLinkingOff } from './linkingOff.ts';
import { type GitHubLink, type GitHubStep, type PickStep, type Repo, type Step, screen } from './linkScreens.ts';
import { adoptPrototypes, newPrototypingFolder } from './prototypes.ts';
import { activeAccount, markWarned, visibility, wasWarned } from './publicRepo.ts';
import { readIn } from './sync.ts';

const NONE: RepoSuggestion = { kind: 'none' };
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

// How many of the project's boards go in the repo once it is linked: every one outside Not synced.
function boardsGoing(p: Project) {
  const projects = appState.projects.map(x => (x.id === p.id ? { ...x, repo: { path: '/' } } : x)),
    lib = { projects, folders: appState.folders };
  return appState.boardList.filter(b => inRepoOf(lib, appState.boardList, b.id, p.id)).length;
}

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
export function linkRepo(first: Project, then?: () => unknown) {
  const title = esc(`Repo for “${first.name}”`);
  const off = Fenmyr.platform === 'windows';
  if (off && !first.repo) return showLinkingOff(title);
  const live = () => appState.projects.find(x => x.id === first.id) ?? first;
  const d = showDialog(`<div class="tdlg rl" role="dialog"><h3>${title}</h3><div class="rl-body"></div></div>`);
  const body = child(d, '.rl-body');
  let step: Step = { kind: 'start', suggested: NONE, boards: 0 },
    // what the public-repo question goes back to, and on to
    before: Step = step,
    onYes: () => Promise<unknown> = async () => undefined,
    // the folder this dialog made, and the GitHub repo it was got from, for the link to record
    made: string | null = null,
    cloned: GitHubLink | null = null;
  const show = (s: Step) => {
    step = s;
    body.innerHTML = screen(s);
    // focus inside the dialog, so Escape reaches it on screens with nothing to type
    body.querySelector<HTMLElement>('input, select, .set-btn.hot, .set-btn')?.focus();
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
    show({ kind: 'public', where: `${gh.owner}/${gh.name}`, known: seen === 'public', boards: boardsGoing(p), yes });
    return false;
  }

  const link = async (r: Repo) => {
    const p = live();
    if (p.repo?.path !== r.root) {
      p.repo = { path: r.root, ...(made === r.root ? { made: true } : {}), ...(cloned ? { github: cloned } : {}) };
      // what stays on this computer goes in Not synced, first in the project
      giveNotSynced();
      await saveLib();
      await refreshBoards();
      chirp(`Linked “${p.name}” to its repo ✦`, 3000);
      // what another computer put in the repo comes in first, its prototyping folder with it, so none is made twice
      await readIn(wholeRepo(live())).catch(() => null);
      // a linked project is ready for prototypes, so it gets somewhere to keep them
      if (!appState.folders.some(f => f.project === p.id && f.kind === 'prototyping')) await newPrototypingFolder(p);
      await adoptPrototypes(live());
    }
    show({ kind: 'linked', repo: r, github: live().repo?.github ?? null });
  };

  // a repo with a GitHub origin of its own may be public: its boards go there at the next push
  const linkAsking = async (r: Repo) => {
    const origin = r.remotes.find(x => x.name === 'origin'),
      gh = origin ? githubOf(origin.url) : null;
    if (!gh || cloned || live().repo?.path === r.root) return link(r);
    if (await publicOk(gh, await activeAccount(), null, 'Link it', () => link(r))) return link(r);
  };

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
        return linkAsking(st);
      }
      default: {
        const unhandled: never = st;
        return unhandled;
      }
    }
  };

  const openGitHub = async (repo: Repo) => {
    const gh = await Fenmyr.ghStatus();
    const ready = gh.kind === 'ready' ? gh.accounts.filter(x => x.ok) : [];
    if (!ready[0]) return show({ kind: 'noGitHub' });
    const origin = repo.remotes.find(x => x.name === 'origin'),
      saved = live().repo?.github;
    show({
      kind: 'github',
      repo,
      accounts: ready.map(x => x.login),
      account: saved?.account ?? (ready.find(x => x.active) ?? ready[0]).login,
      existing: origin ? githubOf(origin.url) : null,
      name: repoNameFor(first.name),
      isPrivate: true,
      problem: '',
    });
  };

  // the GitHub screen as the person left it
  const typedOn = (s: GitHubStep, create: boolean): GitHubStep => ({
    ...s,
    account: child(d, '#rlAcct', HTMLSelectElement).value,
    name: create ? child(d, '#rlRepoName', HTMLInputElement).value.trim() : s.name,
    isPrivate: create ? child(d, '#rlPrivate', HTMLInputElement).checked : s.isPrivate,
  });

  const saveGitHub = async (s: GitHubStep, create: boolean) => {
    const typed = typedOn(s, create),
      { account, name, isPrivate } = typed,
      go = () => putOnGitHub(typed, create);
    const asked = create
      ? isPrivate || (await publicOk({ owner: account, name }, account, true, 'Create on GitHub', go))
      : !s.existing || (await publicOk(s.existing, account, null, 'Use it', go));
    if (asked) return go();
  };

  const putOnGitHub = async (s: GitHubStep, create: boolean) => {
    let gh = s.existing;
    if (create) {
      try {
        gh = await Fenmyr.ghRepoCreate({ path: s.repo.root, account: s.account, name: s.name, private: s.isPrivate });
      } catch (e) {
        return show({ ...s, problem: words(e) });
      }
    }
    return gh ? onGitHub(s, gh) : undefined;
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

  // Use one already on GitHub: the account's repos, as Get it from GitHub lists them
  const pickRepos = async (from: GitHubStep) => {
    show({ kind: 'pickGitHub', from, repos: null, problem: '' });
    try {
      show({ kind: 'pickGitHub', from, repos: await Fenmyr.ghRepoList(from.account), problem: '' });
    } catch (e) {
      show({ kind: 'pickGitHub', from, repos: [], problem: words(e) });
    }
  };

  const useRepo = async (list: PickStep, r: GhRepo) => {
    const go = () => joinRepo(list, r);
    if (await publicOk({ owner: r.owner, name: r.name }, list.from.account, !r.private, 'Use it', go)) return go();
  };

  // the host decides what the repo allows: used as the folder's origin, or refused with the folder as it was
  const joinRepo = async (list: PickStep, r: GhRepo) => {
    const where = `${r.owner}/${r.name}`;
    show({ kind: 'getting', what: where });
    let used: GhUse;
    try {
      used = await Fenmyr.ghRepoUse({
        path: list.from.repo.root,
        owner: r.owner,
        name: r.name,
        account: list.from.account,
      });
    } catch (e) {
      return show({ ...list, problem: words(e) });
    }
    if (used.kind !== 'used') return show({ kind: 'useRefused', where, why: used, list });
    return onGitHub(list.from, { owner: used.owner, name: used.name });
  };

  // Get it from GitHub: the account's repos to choose from, or, for a project that knows its repo, that one at once
  const fromGitHub = async () => {
    const gh = await Fenmyr.ghStatus().catch(() => null),
      ready = gh?.kind === 'ready' ? gh.accounts.filter(x => x.ok) : [],
      known = live().repo?.github;
    if (!ready[0]) return show({ kind: 'noGitHub' });
    if (known && ready.some(x => x.login === known.account))
      return getRepo({ owner: known.owner, name: known.name, private: true }, known.account);
    const account = (ready.find(x => x.active) ?? ready[0]).login;
    return listRepos(
      ready.map(x => x.login),
      account,
    );
  };

  const listRepos = async (accounts: string[], account: string) => {
    show({ kind: 'fromGitHub', accounts, account, repos: null, problem: '' });
    try {
      show({ kind: 'fromGitHub', accounts, account, repos: await Fenmyr.ghRepoList(account), problem: '' });
    } catch (e) {
      show({ kind: 'fromGitHub', accounts, account, repos: [], problem: words(e) });
    }
  };

  const getRepo = async (r: GhRepo, account: string) => {
    const list = step,
      gh = { owner: r.owner, name: r.name };
    if (!(await publicOk(gh, account, !r.private, 'Get it', () => clone(r, account, list)))) return;
    return clone(r, account, list);
  };

  const clone = async (r: GhRepo, account: string, list: Step) => {
    const place = await Fenmyr.repoSuggest(r.name);
    if (place.kind === 'none')
      return show({ kind: 'error', message: 'Fenmyr can’t find a free folder for it in your home folder.' });
    show({ kind: 'getting', what: `${r.owner}/${r.name}` });
    try {
      await Fenmyr.ghRepoClone({ owner: r.owner, name: r.name, account, path: place.path });
    } catch (e) {
      return list.kind === 'fromGitHub' ? show({ ...list, problem: words(e) }) : fail(e);
    }
    made = place.path;
    cloned = { owner: r.owner, name: r.name, account };
    return check(place.path);
  };

  const act = async (a: string, at: HTMLElement | SVGElement) => {
    switch (a) {
      case 'done': {
        d.remove();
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
        if (off) return d.remove();
        if (step.kind === 'public') return show(before);
        if (step.kind === 'pickGitHub') return show(step.from);
        if (step.kind === 'useRefused') return show(step.list);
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
    if (e.target === d) return d.remove();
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
    if (e.key === 'Escape') d.remove();
  };
  const linked = live().repo;
  // a project linked on another computer: the one thing to do with its repo here is let go of it
  if (linked && off) show({ kind: 'unlink', path: linked.path, off });
  else if (linked) check(linked.path).catch(fail);
  else start().catch(fail);
}

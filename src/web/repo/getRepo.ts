// Getting a repo from GitHub, for a project that exists (link.ts's Repo… dialog) and for a new one: the account's repos
// to choose from or a repo's address, the question before a public one, and the copy on this computer. A repo a project
// here already has isn't copied again, and one whose boards are here in another project isn't linked to a second: a board
// is known by its id wherever it is, so the second project would take it out of the repo.
import { inNotSynced, inRepoOf, projectOf } from '../../shared/boardHome.ts';
import type { Project } from '../../shared/model.ts';
import type { Cloned, GhRepo } from '../../shared/ops.ts';
import { type GitHubRepo, githubOf } from '../../shared/repos.ts';
import { appState } from '../core/state.ts';
import type { Step } from './linkScreens.ts';
import { activeAccount } from './publicRepo.ts';

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
const NOT_AN_ADDRESS =
  'That isn’t the address of a repo on GitHub. It looks like https://github.com/ann/acme or git@github.com:ann/acme.git.';

/** A repo now on this computer. account: the gh account that got it, or null when plain git did. */
export type Copy = GitHubRepo & { path: string; shown: string; account: string | null };
// how a repo is reached: as a gh account, or with this computer's own git
type By = { account: string } | { ssh: boolean };

/** What these steps need of the dialog they run in. */
type Dialog = {
  show: (s: Step) => void;
  step: () => Step;
  /** The step changed without drawing it again, which would turn its buttons back on. */
  keep: (s: Step) => void;
  /** Whether the person still has the dialog open. */
  open: () => boolean;
  project: () => Project;
  publicOk: (
    gh: GitHubRepo,
    account: string,
    known: boolean | null,
    yes: string,
    go: () => unknown,
  ) => Promise<boolean>;
  /** The repo is on this computer. False when the person closed the dialog meanwhile, so nothing more is asked. */
  arrived: (copy: Copy) => boolean;
  /** Goes on to link what is in the folder. */
  check: (path: string) => unknown;
};

const same = (a: GitHubRepo, b: GitHubRepo) =>
  `${a.owner}/${a.name}`.toLowerCase() === `${b.owner}/${b.name}`.toLowerCase();

// The project here whose repo is this one on GitHub. One linked with plain git has no GitHub copy recorded, so its
// origin is read.
async function projectWith(gh: GitHubRepo, except: string) {
  const linked = appState.projects.filter(p => p.repo && p.id !== except),
    known = linked.find(p => p.repo?.github && same(p.repo.github, gh));
  if (known) return known;
  const origins = await Promise.all(
    linked.map(async p => {
      const st = p.repo && !p.repo.github ? await Fenmyr.gitStatus(p.repo.path).catch(() => null) : null,
        url = st?.kind === 'repo' ? st.remotes.find(x => x.name === 'origin')?.url : undefined;
      return url ? githubOf(url) : null;
    }),
  );
  return linked.find((_, i) => {
    const at = origins[i];
    return at ? same(at, gh) : false;
  });
}

/** Where a copy's boards and folders are already. link: one project with no repo has every folder, and can take the
 *  copy. open: one that has a repo. apart: anything else, where taking the copy would drop or hide some of them. */
export type Here =
  | { kind: 'link'; project: Project }
  | { kind: 'open'; project: Project }
  | { kind: 'apart'; projects: string[]; loose: boolean };

// What the library has of the copy already, outside the project being linked; null when nothing.
function hereAlready({ boards, folders }: Cloned, self: string): Here | null {
  const heldFolders = appState.folders.filter(f => folders.includes(f.id)),
    heldBoards = appState.boardList.filter(b => boards.includes(b.id)),
    owners = new Set([
      ...heldFolders.map(f => f.project ?? null),
      ...heldBoards.map(b => projectOf(appState, appState.boardList, b.id)),
    ]);
  if ([...owners].every(o => o === self)) return null;
  const projects = appState.projects.filter(p => owners.has(p.id)),
    [only] = projects;
  if (only && owners.size === 1) {
    if (only.repo) return { kind: 'open', project: only };
    // Once linked, what is in Not synced leaves the repo, boards that aren't here yet with their folder, and a folder that
    // isn't here is never read in, so its boards would have nowhere to be
    const linked = {
        folders: appState.folders,
        projects: appState.projects.map(p => (p === only ? { ...p, repo: { path: '/' } } : p)),
      },
      stay =
        heldBoards.every(b => inRepoOf(linked, appState.boardList, b.id, only.id)) &&
        !heldFolders.some(f => inNotSynced(linked, f.id));
    if (stay && heldFolders.length === folders.length) return { kind: 'link', project: only };
  }
  return { kind: 'apart', projects: projects.map(p => p.name), loose: projects.length < owners.size };
}

export function getSteps({ show, step, keep, open, project, publicOk, arrived, check }: Dialog) {
  // GitHub may answer while an address is being typed, so what is in the field is read as the screen is drawn again
  const typed = () => {
    const field = document.querySelector('.rl-body #rlAddr');
    return field instanceof HTMLInputElement ? field.value : '';
  };

  const listRepos = async (accounts: string[], account: string) => {
    const list = { kind: 'fromGitHub', accounts, account } as const;
    // another account may have been chosen, and its repos be on screen, by the time GitHub answers
    const waiting = () => {
      const now = step();
      return now.kind === 'fromGitHub' && now.account === account && now.repos === null;
    };
    show({ ...list, repos: null, problem: '', address: typed() });
    try {
      const repos = await Fenmyr.ghRepoList(account);
      if (waiting()) show({ ...list, repos, problem: '', address: typed() });
    } catch (e) {
      if (waiting()) show({ ...list, repos: [], problem: words(e), address: typed() });
    }
  };

  const clone = async (gh: GitHubRepo, by: By, from: Step) => {
    const where = { owner: gh.owner, name: gh.name },
      what = `${gh.owner}/${gh.name}`,
      place = await Fenmyr.repoSuggest(gh.name);
    if (place.kind === 'none')
      return show({ kind: 'error', message: 'Fenmyr can’t find a free folder for it in your home folder.' });
    // GitHub was asked about the repo meanwhile, and they may have gone back or closed the dialog
    if (!open()) return;
    show({ kind: 'getting', what });
    let holds: Cloned;
    try {
      holds =
        'account' in by
          ? await Fenmyr.ghRepoClone({ ...where, account: by.account, path: place.path })
          : await Fenmyr.gitClone({ ...where, ssh: by.ssh, path: place.path });
    } catch (e) {
      const problem = words(e);
      return show('problem' in from ? { ...from, problem } : { kind: 'error', message: problem });
    }
    const account = 'account' in by ? by.account : null;
    if (!arrived({ ...where, path: place.path, shown: place.shown, account })) return;
    const here = hereAlready(holds, project().id);
    return here ? show({ kind: 'boardsHere', what, here }) : check(place.path);
  };

  // known: whether the repo is public, or null when GitHub hasn't said
  const get = async (gh: GitHubRepo, by: By, known: boolean | null) => {
    const from = step(),
      there = await projectWith(gh, project().id);
    if (there) return show({ kind: 'linkedHere', what: `${gh.owner}/${gh.name}`, project: there, from });
    const go = () => clone(gh, by, from);
    if (await publicOk(gh, 'account' in by ? by.account : await activeAccount(), known, 'Get it', go)) await go();
  };

  const getRepo = (r: GhRepo, account: string) => get(r, { account }, !r.private);

  // A repo by its address. Over https a signed-in gh account gets it, as it does the repos in its list, since git alone
  // may not be signed in; over SSH, or with no account, this computer's own git does.
  const getAddress = async () => {
    const from = step(),
      address = typed().trim(),
      // copied from the browser's bar, it may end in ?tab=… or #readme
      gh = githubOf(address.replace(/[?#].*$/, ''));
    if (from.kind !== 'fromGitHub' && from.kind !== 'noGitHub') return;
    const typedOn = { ...from, address, problem: '' };
    if (!gh) return show({ ...typedOn, problem: NOT_AN_ADDRESS });
    keep(typedOn);
    const ssh = !address.startsWith('https:');
    return get(gh, !ssh && from.kind === 'fromGitHub' ? { account: from.account } : { ssh }, null);
  };

  // Get it from GitHub: the account's repos to choose from, or, for a project that knows its repo, that one at once
  const fromGitHub = async () => {
    const gh = await Fenmyr.ghStatus().catch(() => null),
      ready = gh?.kind === 'ready' ? gh.accounts.filter(x => x.ok) : [],
      known = project().repo?.github;
    if (!ready[0]) return show({ kind: 'noGitHub', address: '', problem: '' });
    if (known && ready.some(x => x.login === known.account))
      return getRepo({ owner: known.owner, name: known.name, private: true }, known.account);
    const account = (ready.find(x => x.active) ?? ready[0]).login;
    return listRepos(
      ready.map(x => x.login),
      account,
    );
  };

  return { fromGitHub, listRepos, getRepo, getAddress };
}

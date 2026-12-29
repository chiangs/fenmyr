// Getting a repo from GitHub in the Repo… dialog (link.ts): the account's repos to choose from, the question before a
// public one, and the copy on this computer, which the dialog then links.
import type { Project } from '../../shared/model.ts';
import type { GhRepo } from '../../shared/ops.ts';
import type { GitHubRepo } from '../../shared/repos.ts';
import type { GitHubLink, Step } from './linkScreens.ts';

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What these steps need of the dialog they run in. */
type Dialog = {
  show: (s: Step) => void;
  step: () => Step;
  project: () => Project;
  publicOk: (
    gh: GitHubRepo,
    account: string,
    known: boolean | null,
    yes: string,
    go: () => unknown,
  ) => Promise<boolean>;
  /** The repo is on this computer now, in `path`. */
  copied: (path: string, github: GitHubLink) => unknown;
};

export function getSteps({ show, step, project, publicOk, copied }: Dialog) {
  const listRepos = async (accounts: string[], account: string) => {
    show({ kind: 'fromGitHub', accounts, account, repos: null, problem: '' });
    try {
      show({ kind: 'fromGitHub', accounts, account, repos: await Fenmyr.ghRepoList(account), problem: '' });
    } catch (e) {
      show({ kind: 'fromGitHub', accounts, account, repos: [], problem: words(e) });
    }
  };

  const clone = async (r: GhRepo, account: string, list: Step) => {
    const place = await Fenmyr.repoSuggest(r.name);
    if (place.kind === 'none')
      return show({ kind: 'error', message: 'Fenmyr can’t find a free folder for it in your home folder.' });
    show({ kind: 'getting', what: `${r.owner}/${r.name}` });
    try {
      await Fenmyr.ghRepoClone({ owner: r.owner, name: r.name, account, path: place.path });
    } catch (e) {
      return show(list.kind === 'fromGitHub' ? { ...list, problem: words(e) } : { kind: 'error', message: words(e) });
    }
    return copied(place.path, { owner: r.owner, name: r.name, account });
  };

  const getRepo = async (r: GhRepo, account: string) => {
    const list = step(),
      gh = { owner: r.owner, name: r.name };
    if (!(await publicOk(gh, account, !r.private, 'Get it', () => clone(r, account, list)))) return;
    return clone(r, account, list);
  };

  // Get it from GitHub: the account's repos to choose from, or, for a project that knows its repo, that one at once
  const fromGitHub = async () => {
    const gh = await Fenmyr.ghStatus().catch(() => null),
      ready = gh?.kind === 'ready' ? gh.accounts.filter(x => x.ok) : [],
      known = project().repo?.github;
    if (!ready[0]) return show({ kind: 'noGitHub' });
    if (known && ready.some(x => x.login === known.account))
      return getRepo({ owner: known.owner, name: known.name, private: true }, known.account);
    const account = (ready.find(x => x.active) ?? ready[0]).login;
    return listRepos(
      ready.map(x => x.login),
      account,
    );
  };

  return { fromGitHub, listRepos, getRepo };
}

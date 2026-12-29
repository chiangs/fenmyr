// Putting a linked project's repo on GitHub in the Repo… dialog (link.ts): a new repo made there, the one its origin already
// is, or one of the account's that exists, each with the question before a public one.
import type { Project } from '../../shared/model.ts';
import type { GhRepo, GhUse } from '../../shared/ops.ts';
import { type GitHubRepo, githubOf, repoNameFor } from '../../shared/repos.ts';
import { child } from '../ui/dom.ts';
import type { GitHubStep, PickStep, Repo, Step } from './linkScreens.ts';

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What these steps need of the dialog they run in. */
type Dialog = {
  show: (s: Step) => void;
  body: HTMLElement;
  project: () => Project;
  publicOk: (
    gh: GitHubRepo,
    account: string,
    known: boolean | null,
    yes: string,
    go: () => unknown,
  ) => Promise<boolean>;
  /** The repo is on GitHub: the project records where. */
  onGitHub: (s: GitHubStep, gh: GitHubRepo) => unknown;
};

export function putSteps({ show, body, project, publicOk, onGitHub }: Dialog) {
  const openGitHub = async (repo: Repo) => {
    const gh = await Fenmyr.ghStatus();
    const ready = gh.kind === 'ready' ? gh.accounts.filter(x => x.ok) : [];
    if (!ready[0]) return show({ kind: 'noGitHub', address: null, problem: '' });
    const origin = repo.remotes.find(x => x.name === 'origin'),
      saved = project().repo?.github;
    show({
      kind: 'github',
      repo,
      accounts: ready.map(x => x.login),
      account: saved?.account ?? (ready.find(x => x.active) ?? ready[0]).login,
      existing: origin ? githubOf(origin.url) : null,
      name: repoNameFor(project().name),
      isPrivate: true,
      problem: '',
    });
  };

  // the GitHub screen as the person left it
  const typedOn = (s: GitHubStep, create: boolean): GitHubStep => ({
    ...s,
    account: child(body, '#rlAcct', HTMLSelectElement).value,
    name: create ? child(body, '#rlRepoName', HTMLInputElement).value.trim() : s.name,
    isPrivate: create ? child(body, '#rlPrivate', HTMLInputElement).checked : s.isPrivate,
  });

  const saveGitHub = async (s: GitHubStep, create: boolean) => {
    const typed = typedOn(s, create),
      { account, name, isPrivate } = typed,
      go = () => putOnGitHub(typed, create);
    const asked = create
      ? isPrivate || (await publicOk({ owner: account, name }, account, true, 'Create on GitHub', go))
      : !s.existing || (await publicOk(s.existing, account, null, 'Use it', go));
    if (asked) await go();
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
    if (await publicOk({ owner: r.owner, name: r.name }, list.from.account, !r.private, 'Use it', go)) await go();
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

  return { openGitHub, typedOn, saveGitHub, pickRepos, useRepo };
}

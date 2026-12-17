// What Fenmyr says before boards go to a GitHub repo that isn't known to be private: in the Repo… dialog before linking
// (link.ts), and in the commit question when boards join a repo for the first time (gitActions.ts). Said once for each
// project and repo while the app runs, wherever it was said first.
import type { Project } from '../../shared/model.ts';
import type { GitHubRepo } from '../../shared/repos.ts';

const warned = new Set<string>();
const keyOf = (p: Project, gh: GitHubRepo) => `${p.id} ${gh.owner}/${gh.name}`.toLowerCase();

export const wasWarned = (p: Project, gh: GitHubRepo) => warned.has(keyOf(p, gh));
export const markWarned = (p: Project, gh: GitHubRepo) => warned.add(keyOf(p, gh));

/** The warning, about `where` as it is to be shown. known: GitHub said it is public; else it wouldn't say. `more` goes
 *  after "what you push there", as ", including …". */
export const publicWords = (where: string, known: boolean, more = '') =>
  known
    ? `${where} is public on GitHub. Anyone can read what you push there${more}.`
    : `Fenmyr couldn’t find out whether ${where} is private. If it’s public, anyone can read what you push there${more}.`;

/** The account gh signs in as, for a repo with no account of its own yet; '' when none is signed in. */
export async function activeAccount() {
  const gh = await Fenmyr.ghStatus().catch(() => null),
    ready = gh?.kind === 'ready' ? gh.accounts.filter(x => x.ok) : [];
  return (ready.find(x => x.active) ?? ready[0])?.login ?? '';
}

/** What GitHub says of the repo's visibility, asked as `account`; unknown when there is no account to ask as. */
export async function visibility(gh: GitHubRepo, account: string) {
  if (!account) return 'unknown';
  return (await Fenmyr.ghRepoVisibility({ ...gh, account }).catch(() => null))?.kind ?? 'unknown';
}

/** The warning for the commit question, the first time it is due for this project and repo; '' when GitHub says the
 *  repo is private, or it was said already. */
export async function publicNote(p: Project, gh: GitHubRepo) {
  if (wasWarned(p, gh)) return '';
  const seen = await visibility(gh, p.repo?.github?.account ?? (await activeAccount()));
  if (seen === 'private') return '';
  markWarned(p, gh);
  return publicWords(`${gh.owner}/${gh.name}`, seen === 'public');
}

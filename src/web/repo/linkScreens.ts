// The screens of the Repo… dialog (link.ts), one for each step, drawn from what the step holds.
import type { Project } from '../../shared/model.ts';
import type { GhRepo, GhUse, GitStatus, RepoHolds, RepoSuggestion } from '../../shared/ops.ts';
import type { GitHubRepo } from '../../shared/repos.ts';
import { esc } from '../ui/dom.ts';
import { BACK, btns, button, CANCEL, CLOSE, note } from './dialogParts.ts';
import type { Here } from './getRepo.ts';
import { askingScreen, cameNote, elsewhereScreen, heldBackScreen, leavingScreen } from './linkAgainScreens.ts';
import { publicWords } from './publicRepo.ts';
import { plural } from './states.ts';
import type { ReadIn } from './sync.ts';

export type Repo = Extract<GitStatus, { kind: 'repo' }>;
export type GitHubLink = NonNullable<NonNullable<Project['repo']>['github']>;
export type GitHubStep = Extract<Step, { kind: 'github' }>;
export type PickStep = Extract<Step, { kind: 'pickGitHub' }>;
// the one screen the dialog shows
export type Step =
  // boards: how many of the project's go in the repo once it is linked
  | { kind: 'start'; suggested: RepoSuggestion; boards: number }
  // came: what the link brought in from GitHub, null when nothing did, or unread when it couldn't be read
  | { kind: 'linked'; repo: Repo; github: GitHubLink | null; came: ReadIn | 'unread' | null }
  // boards the repo holds that are in Not synced here, by name, how many more sit inside them, and how many the repo
  // never had do
  | { kind: 'leaving'; repo: Repo; holds: RepoHolds; boards: string[]; inside: number; brings: number }
  // folders in Not synced here that the repo has a board in which isn't here, by name
  | { kind: 'heldBack'; folders: string[] }
  // the folder's repo holds boards or folders that are in other projects here, by name, or in none
  | { kind: 'elsewhere'; projects: string[]; loose: boolean }
  // GitHub is asked what is new before a link
  | { kind: 'asking' }
  | { kind: 'gone'; path: string }
  | { kind: 'noGit'; dir: string; install: string | null }
  | { kind: 'notRepo'; dir: string }
  | { kind: 'clash'; other: string }
  // problem: why the last try was refused, shown above the form
  | { kind: 'identity'; root: string; name: string; email: string; problem: string }
  | { kind: 'unlink'; path: string }
  | { kind: 'error'; message: string }
  // existing: the GitHub repo its origin already points at, used instead of making one
  | {
      kind: 'github';
      repo: Repo;
      accounts: string[];
      account: string;
      existing: GitHubRepo | null;
      name: string;
      isPrivate: boolean;
      problem: string;
    }
  // address: what is typed in the field for a repo's address, or null where a repo isn't being got
  | { kind: 'noGitHub'; address: string | null; problem: string }
  // Get it from GitHub: the account's repos, null while GitHub is asked
  | {
      kind: 'fromGitHub';
      accounts: string[];
      account: string;
      repos: GhRepo[] | null;
      address: string;
      problem: string;
    }
  // the repo to get is one a project here already has; from: the screen it was chosen on
  | { kind: 'linkedHere'; what: string; project: Project; from: Step }
  // the copy holds boards or folders that are already here, in other projects or in none
  | { kind: 'boardsHere'; what: string; here: Here }
  | { kind: 'getting'; what: string }
  // Use one already on GitHub: the account's repos, null while GitHub is asked; from: the GitHub screen it came from
  | { kind: 'pickGitHub'; from: GitHubStep; repos: GhRepo[] | null; problem: string }
  // why the chosen repo wasn't joined to the folder, which is as it was
  | { kind: 'useRefused'; where: string; why: Exclude<GhUse, { kind: 'used' }>; list: PickStep }
  // before boards go to a repo anyone may read; known: GitHub said it is public, or it is about to be made so
  | { kind: 'public'; where: string; known: boolean; boards: number; yes: string };

const PICK = button('pick', 'Choose a folder…', 'hot'),
  PICK_OTHER = button('pick', 'Choose another folder…'),
  FROM_GITHUB = button('fromGitHub', 'Get it from GitHub…'),
  DONE = button('done', 'Done', 'hot');

const row = (label: string, value: string) => `<div class="rl-row"><span>${label}</span><b>${value}</b></div>`;

// the same words as the git bar's tip, with the count when there are boards to go
const boardsGo = (n: number) =>
  n
    ? `Its ${plural(n, 'board')} go in the repo too, except those you put in Not synced, which stay on this computer.`
    : 'Boards go in the repo, except those in Not synced, which stay on this computer.';

function startScreen(s: Extract<Step, { kind: 'start' }>) {
  const lead = note(
      'This project’s prototypes and boards are kept in one folder on this computer, as a git repo. Git keeps every version, so you can always go back.',
    ),
    boards = esc(boardsGo(s.boards)),
    other = `<div class="tdlg-btns rl-alt"><span>Made it on another computer?</span>${FROM_GITHUB}</div>`;
  if (s.suggested.kind === 'none') {
    const choose = note(`Choose an empty folder, or a git repo you already have. ${boards}`);
    return lead + choose + btns(CANCEL + PICK) + other;
  }
  const shown = esc(s.suggested.shown),
    where = row('Folder', `<span class="rl-path">${shown}</span>`),
    actions = btns(CANCEL + PICK_OTHER + button('useSuggested', 'Use this folder', 'hot'));
  return `${lead}<div class="rl-rows">${where}</div><p class="set-note">${boards}</p>${actions}${other}`;
}

function linkedScreen({ repo: r, github, came }: Extract<Step, { kind: 'linked' }>) {
  const n = r.changed.length,
    path = esc(r.root),
    branch = esc(r.branch ?? 'none checked out'),
    changes = n ? `${n} since the last commit` : 'None since the last commit',
    remote = r.remotes.find(x => x.name === 'origin') ?? r.remotes[0],
    online = github
      ? esc(`github.com/${github.owner}/${github.name} · as ${github.account}`)
      : remote
        ? esc(remote.url)
        : 'Only on this computer',
    rows = row('Folder', path) + row('Branch', branch) + row('Changes', changes) + row('Online copy', online),
    actions = btns(
      button('unlink', 'Unlink', 'danger') + button('github', github ? 'GitHub…' : 'Put it on GitHub…') + DONE,
    );
  const brought = came ? cameNote(came) : '';
  return `<div class="rl-rows">${rows}</div>${brought}${actions}`;
}

const accountPicker = (accounts: string[], account: string) => {
  const options = accounts
    .map(a => {
      const login = esc(a),
        chosen = a === account ? ' selected' : '';
      return `<option value="${login}"${chosen}>${login}</option>`;
    })
    .join('');
  return `<label>GitHub account<select class="dev-sel" id="rlAcct">${options}</select></label>`;
};

function githubScreen(s: Extract<Step, { kind: 'github' }>) {
  const problem = esc(s.problem),
    picker = accountPicker(s.accounts, s.account),
    who = `<p class="rl-problem">${problem}</p>${picker}`;
  if (s.existing) {
    const where = esc(`github.com/${s.existing.owner}/${s.existing.name}`),
      actions = btns(BACK + button('useGitHub', 'Use it', 'hot'));
    return `<p class="set-note">This repo already has a copy on GitHub at <b>${where}</b>.</p>${who}${actions}`;
  }
  const name = esc(s.name),
    checked = s.isPrivate ? ' checked' : '',
    actions = btns(BACK + button('createGitHub', 'Create on GitHub', 'hot')),
    useOne = button('useExisting', 'Use one already on GitHub…'),
    other = `<div class="tdlg-btns rl-alt"><span>Made one on GitHub already?</span>${useOne}</div>`;
  const lead = note(
      "GitHub keeps a copy of this repo online, so it's backed up and you can share a link. Pushing sends your commits there.",
    ),
    named = `<label>Name on GitHub<input id="rlRepoName" value="${name}"></label>`,
    hidden =
      '<label class="vg-sw"><span>Private<small>Only you and people you invite can see it.</small></span>' +
      `<input type="checkbox" class="tgl" id="rlPrivate"${checked}></label>`;
  return lead + who + named + hidden + actions + other;
}

// the account's repos as buttons that run `action`, the chosen one's place in the list in data-i
function repoList(repos: GhRepo[] | null, action: string) {
  const rows = (repos ?? []).map((r, i) => {
      const full = esc(`${r.owner}/${r.name}`),
        seen = r.private ? 'Private' : 'Public';
      const words = `<b>${full}</b><small>${seen}</small>`;
      return `<button type="button" class="rl-repo" data-a="${action}" data-i="${i}">${words}</button>`;
    }),
    empty = repos === null ? 'Asking GitHub…' : 'This account has no repos on GitHub yet.',
    list = rows.length ? rows.join('') : `<p class="rl-none">${empty}</p>`;
  return `<div class="rl-list" aria-label="Repos on GitHub">${list}</div>`;
}

// A repo by its address, which needs no gh and no list to find it in. It waits while GitHub is asked for the list, whose
// answer would draw over what came next.
function addressField(address: string, waits = false) {
  const typed = esc(address),
    off = waits ? ' disabled' : '',
    get = `<button class="set-btn" data-a="getAddress"${off}>Get it</button>`;
  const field =
    `<input id="rlAddr" value="${typed}" placeholder="https://github.com/ann/acme"` +
    ' autocomplete="off" spellcheck="false">';
  return (
    '<div class="rl-by"><label for="rlAddr">Or type its address on GitHub</label>' +
    `<span class="rl-addr">${field}${get}</span></div>`
  );
}

function fromGitHubScreen(s: Extract<Step, { kind: 'fromGitHub' }>, fresh: boolean) {
  const does = fresh ? 'makes a project from it' : 'links this project to it',
    lead = note(
      `Choose the project’s repo. Fenmyr copies it to this computer and ${does}, with its boards and prototypes.`,
    ),
    who = s.accounts.length > 1 ? accountPicker(s.accounts, s.account) : '',
    said = esc(s.problem),
    problem = `<p class="rl-problem">${said}</p>`,
    list = repoList(s.repos, 'getRepo'),
    address = addressField(s.address, s.repos === null),
    actions = btns(BACK);
  return `${lead}${who}${list}${address}${problem}${actions}`;
}

function noGitHubScreen(s: Extract<Step, { kind: 'noGitHub' }>) {
  const said = note(
      'Set up GitHub first, in Settings → Connections → Git and GitHub. It takes a few minutes, once per computer.',
    ),
    why = esc(s.problem),
    problem = `<p class="rl-problem">${why}</p>`,
    address = s.address === null ? '' : addressField(s.address) + problem,
    actions = btns(BACK + button('openHelpers', 'Open Settings', 'hot'));
  return said + address + actions;
}

function linkedHereScreen(s: Extract<Step, { kind: 'linkedHere' }>) {
  const repo = esc(s.what),
    name = esc(s.project.name),
    actions = btns(BACK + button('openHolder', `Open “${name}”`, 'hot'));
  return note(`“${name}” is already linked to <b>${repo}</b> on this computer.`) + actions;
}

// Two projects can't have one board, so the copy goes to the project that has them, when it can take it.
function boardsHereScreen(s: Extract<Step, { kind: 'boardsHere' }>) {
  const repo = esc(s.what),
    where = `<b>${repo}</b>`,
    { here } = s;
  if (here.kind === 'apart') {
    const names = new Intl.ListFormat('en-GB').format(here.projects.map(n => `“${esc(n)}”`)),
      inside = names ? `in ${names}` : '',
      places = [inside, here.loose ? 'outside any project' : ''].filter(Boolean).join(' and ');
    return (
      note(
        `Some boards or folders from ${where} are already on this computer, ${places}, and a board can’t be in two projects. To use the version on GitHub, delete them here first, then get the repo again. Anything you changed in them here is lost when you delete them.`,
      ) + btns(CLOSE)
    );
  }
  const name = esc(here.project.name),
    have = `“${name}” already has boards or folders from ${where}, and a board can’t be in two projects.`;
  return here.kind === 'open'
    ? note(have) + btns(CANCEL + button('openHolder', `Open “${name}”`, 'hot'))
    : note(`${have} Link “${name}” to the copy instead? What changed here and what changed on GitHub are merged.`) +
        btns(CANCEL + button('linkHolder', `Link “${name}”`, 'hot'));
}

function pickGitHubScreen(s: PickStep) {
  const lead = note(
      'Choose the repo to keep this one’s online copy in. If it has files, such as a README or a licence, they’re added to this folder, as long as none of them is here already.',
    ),
    who = s.from.accounts.length > 1 ? accountPicker(s.from.accounts, s.from.account) : '',
    said = esc(s.problem),
    problem = `<p class="rl-problem">${said}</p>`,
    list = repoList(s.repos, 'useRepo'),
    actions = btns(BACK);
  return `${lead}${who}${list}${problem}${actions}`;
}

// "a, b and c", or "a, b, c and 2 more files"
const listed = (files: string[], count: number) => {
  const shown = files.map(f => {
      const name = esc(f);
      return `<b>${name}</b>`;
    }),
    more = count - files.length,
    first = more > 0 ? shown : shown.slice(0, -1),
    last = more > 0 ? plural(more, 'more file') : (shown.at(-1) ?? '');
  return first.length ? [first.join(', '), last].join(' and ') : last;
};

function useRefusedScreen(s: Extract<Step, { kind: 'useRefused' }>) {
  const repo = esc(s.where),
    where = `<b>${repo}</b>`,
    actions = btns(CANCEL + button('back', 'Choose another repo', 'hot'));
  switch (s.why.kind) {
    case 'clash': {
      const files = listed(s.why.files, s.why.count);
      return (
        note(
          `${where} has files where this folder has some too: ${files}. Joining them would mix the two, so nothing here has changed. Choose another repo, or go back and create a new one.`,
        ) + actions
      );
    }
    case 'project':
      return (
        note(
          `${where} already holds a Fenmyr project. To work on that one, choose New project, then From GitHub. Nothing here has changed.`,
        ) + actions
      );
    case 'staged':
      return (
        note(
          `This folder has changes staged for a commit, and git can’t join ${where} to it until they’re committed or unstaged. Nothing here has changed.`,
        ) + actions
      );
    default: {
      const unhandled: never = s.why;
      return unhandled;
    }
  }
}

function publicScreen(s: Extract<Step, { kind: 'public' }>) {
  const repo = esc(s.where),
    where = `<b>${repo}</b>`,
    what = s.boards ? `this project’s ${plural(s.boards, 'board')}` : 'the boards you add to this project',
    said = publicWords(where, s.known, `, including ${what}`),
    actions = btns(BACK + button('publicYes', esc(s.yes), 'hot'));
  return note(`${said} Boards in Not synced stay on this computer.`) + actions;
}

/** fresh: the dialog is making a new project, not linking one that exists. */
export function screen(s: Step, fresh = false): string {
  switch (s.kind) {
    case 'start':
      return startScreen(s);
    case 'linked':
      return linkedScreen(s);
    case 'asking':
      return askingScreen();
    case 'leaving':
      return leavingScreen(s);
    case 'heldBack':
      return heldBackScreen(s);
    case 'elsewhere':
      return elsewhereScreen(s);
    case 'github':
      return githubScreen(s);
    case 'fromGitHub':
      return fromGitHubScreen(s, fresh);
    case 'pickGitHub':
      return pickGitHubScreen(s);
    case 'useRefused':
      return useRefusedScreen(s);
    case 'getting': {
      const what = esc(s.what),
        stop = fresh ? btns(CANCEL) : '';
      return `<p class="set-note">Getting <b>${what}</b> from GitHub…</p>${stop}`;
    }
    case 'public':
      return publicScreen(s);
    case 'noGitHub':
      return noGitHubScreen(s);
    case 'linkedHere':
      return linkedHereScreen(s);
    case 'boardsHere':
      return boardsHereScreen(s);
    case 'gone': {
      const path = esc(s.path),
        actions = btns(button('unlink', 'Unlink', 'danger') + FROM_GITHUB + PICK);
      const where = `<span class="rl-path">${path}</span>`,
        said = note(
          `The folder at ${where} isn't there any more. Choose where it is now, get it again from GitHub, or unlink it.`,
        );
      return said + actions;
    }
    case 'noGit': {
      const cmd = esc(s.install ?? ''),
        copy = button('copy', 'Copy'),
        how = s.install
          ? `<div class="rl-cmd"><code>${cmd}</code>${copy}</div>` + note('Run this in a terminal, then check again.')
          : note('Install git with your system’s package manager, then check again.'),
        actions = btns(CANCEL + button('recheck', 'Check again', 'hot'));
      const said = note(
        "Git isn't installed on this computer yet. Fenmyr uses it to keep every version of your prototypes.",
      );
      return said + how + actions;
    }
    case 'notRepo': {
      const path = esc(s.dir),
        actions = btns(PICK_OTHER + button('init', 'Make it a repo', 'hot'));
      return `<p class="set-note"><span class="rl-path">${path}</span> isn't a git repo yet. Making it one lets git keep every version of your prototypes. Nothing in the folder changes except a hidden <code>.git</code> folder.</p>${actions}`;
    }
    case 'clash': {
      const other = esc(s.other),
        actions = btns(CANCEL + PICK_OTHER);
      return `<p class="set-note">“${other}” already uses this repo, or one inside or around it. Two projects in one repo would commit each other's work, so choose another folder.</p>${actions}`;
    }
    case 'identity': {
      const actions = btns(CANCEL + button('identity', 'Save and link', 'hot')),
        name = esc(s.name),
        email = esc(s.email),
        problem = esc(s.problem);
      return `<p class="set-note">Git puts a name and email on every version it saves. They stay on this computer unless you send the repo to GitHub.</p><p class="rl-problem">${problem}</p><label>Name<input id="rlName" autocomplete="name" value="${name}"></label><label>Email<input id="rlEmail" type="email" autocomplete="email" value="${email}"></label><label class="vg-sw"><span>Use them for every repo on this computer</span><input type="checkbox" class="tgl" id="rlEvery"></label>${actions}`;
    }
    case 'unlink': {
      const path = esc(s.path),
        actions = btns(button('back', 'Cancel') + button('unlinkYes', 'Unlink', 'danger solid'));
      return `<p class="set-note">Unlink this project from its repo? Its boards move back to Fenmyr’s folder. The prototypes’ code stays in <span class="rl-path">${path}</span>.</p>${actions}`;
    }
    case 'error': {
      const message = esc(s.message),
        actions = btns(fresh ? CLOSE : CANCEL + PICK_OTHER);
      return `<p class="set-note">${message}</p>${actions}`;
    }
    default: {
      const unhandled: never = s;
      return unhandled;
    }
  }
}

import type { CommitScope } from '../repos.ts';
import type { None } from './common.ts';

export type Incoming =
  | { kind: 'none' }
  | {
      kind: 'read';
      // GitHub's commit, and when it was made, in ms
      commit: string;
      when: number;
      boards: { id: string; base: unknown; theirs: unknown }[];
      project: { base: unknown; theirs: unknown } | null;
    };

/** What a repo holds of a Fenmyr project, in its last commit and on GitHub as last fetched: its boards, with the folder
 *  and the board each sits in, and its folders. */
export type RepoHolds = {
  boards: { id: string; folder: string | null; parent: string | null }[];
  folders: string[];
};

// what a folder is to git, so the page can say what linking it would mean
export type GitChange = {
  path: string;
  change: 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'conflict';
};
export type GitStatus =
  | { kind: 'noGit' }
  | { kind: 'missing' }
  | { kind: 'folder' }
  // root differs from the folder asked about when that folder sits inside a repo
  | {
      kind: 'repo';
      root: string;
      // null when no branch is checked out
      branch: string | null;
      // the commit checked out; null until the repo's first commit, when there's nothing yet to push
      head: string | null;
      upstream: string | null;
      ahead: number;
      behind: number;
      changed: GitChange[];
      remotes: { name: string; url: string }[];
      identity: GitIdentity;
    };
// ok is false when a sign-in needs renewing
export type GhAccount = { host: string; login: string; active: boolean; ok: boolean };
// old: a gh too old for Fenmyr, the one found at `path`, with the version it is and the version Fenmyr needs
export type GhState =
  | { kind: 'missing' }
  | { kind: 'old'; version: string; needs: string; path: string }
  | { kind: 'ready'; accounts: GhAccount[] };
export type PackageManager = 'pacman' | 'apt' | 'dnf' | 'zypper' | 'brew' | 'winget';
export type GitIdentity = { name: string; email: string };
// ghForGit: git pushes to GitHub with gh's sign-in
export type GitSetup = { git: boolean; identity: GitIdentity; ghForGit: boolean };

// The folder offered for a project's repo, ~/fenmyr-projects/<name>, with -2 and so on after the name when that is taken.
// shown: the same with ~ for the home folder. none: no folder there would do, as when the home folder is itself in a repo
export type RepoSuggestion = { kind: 'free'; path: string; shown: string } | { kind: 'none' };
// a repo on GitHub the account can reach
export type GhRepo = { owner: string; name: string; private: boolean };
// What came of joining a repo already on GitHub to a linked folder (ghRepoUse). used: it is the folder's origin now, its
// commits, if it had any, joined to the folder's. The rest change nothing in the folder. project: it holds a Fenmyr
// project's folders already. clash: it has files where the folder has some too, the first three of `count`. staged: the
// folder has changes staged for a commit, and git joins two histories only over a clean index.
export type GhUse =
  | { kind: 'used'; owner: string; name: string }
  | { kind: 'project' }
  | { kind: 'clash'; files: string[]; count: number }
  | { kind: 'staged' };

/** A repo just copied to this computer: the ids of the boards and folders its Fenmyr files hold. The page checks them
 *  against the library before linking, since a board or a folder can't be in two projects. */
export type Cloned = { boards: string[]; folders: string[] };

export type RepoOps = {
  gitStatus: { args: { path: string }; result: GitStatus };
  // make: the folder is made first, and only when it is one the suggestion would offer (repoSuggest)
  gitInit: { args: { path: string; make?: boolean }; result: GitStatus };
  // where a project called `name` would have its repo; a repo cloned from GitHub is named after the repo
  repoSuggest: { args: { name: string }; result: RepoSuggestion };
  // everywhere: for every repo on this computer, not only this one
  gitSetIdentity: { args: { path: string; name: string; email: string; everywhere: boolean }; result: GitStatus };
  ghStatus: { args: None; result: GhState };
  repoPick: { args: None; result: string | null };
  packageManager: { args: None; result: PackageManager | null };
  gitSetup: { args: None; result: GitSetup };
  gitSetGlobalIdentity: { args: { name: string; email: string }; result: GitIdentity };
  // answers once gh shows its one-time code; the ghLogin event says when the sign-in ends
  ghLogin: { args: None; result: { code: string; url: string } };
  ghLoginCancel: { args: None; result: true };
  ghSetupGit: { args: None; result: true };
  // quiet: it runs by itself, so git may not open a window that asks for a sign-in
  gitFetch: { args: { root: string; account: string; quiet?: boolean }; result: GitStatus };
  // busy, with nothing changed, while a build runs in the repo: the pull, the commit and taking GitHub's version.
  // readFirst, with nothing changed: GitHub has boards this computer hasn't read in (repoIncoming), so the page reads
  // them in, then pulls
  gitPull: {
    args: { root: string; account: string };
    result: { kind: 'pulled' } | { kind: 'conflict'; files: string[] } | { kind: 'busy' } | { kind: 'readFirst' };
  };
  gitKeepMine: { args: { root: string; account: string; branch: string }; result: GitStatus };
  gitTakeTheirs: { args: { root: string }; result: GitStatus | { kind: 'busy' } | { kind: 'readFirst' } };
  // the kept boards whose copy on GitHub's branch, as last fetched, changed since this computer last read the repo, each
  // with the version both last had (null: none in common), and the project file's two versions when it changed. none:
  // nothing new to read in, or no GitHub copy
  repoIncoming: { args: { root: string }; result: Incoming };
  // the boards and folders the repo holds, here and on GitHub, for the question before a link that would take some out. None
  // when the folder isn't a repo or has no commit yet
  repoHolds: { args: { root: string }; result: RepoHolds };
  // the page has read the repo in up to `commit`, GitHub's commit that repoIncoming named
  repoReadIn: { args: { root: string; commit: string }; result: true };
  // scope: one prototype with what they all share, or every prototype in the project
  gitCommit: {
    args: { root: string; scope: CommitScope; message: string };
    result: GitStatus | { kind: 'busy' };
  };
  // account: the gh login that reaches this project's GitHub copy, if it has one
  gitPush: { args: { root: string; account: string }; result: GitStatus };
  // a new GitHub repo for a linked folder, made by that account and set as its origin
  ghRepoCreate: {
    args: { path: string; account: string; name: string; private: boolean };
    result: { owner: string; name: string };
  };
  // the repos the account can reach on GitHub, the most recently pushed first, at most 100; account '' is gh's active one
  ghRepoList: { args: { account: string }; result: GhRepo[] };
  // GitHub's repo cloned into `path`, which must be a folder the suggestion would offer, with origin set to its https
  // address so Push uses the gh sign-in
  ghRepoClone: { args: { owner: string; name: string; account: string; path: string }; result: Cloned };
  // the same copy made by git alone, with no gh: over ssh or https, with whatever sign-in this computer's git has. The
  // host builds the address, so the page can't send git anywhere but GitHub
  gitClone: { args: { owner: string; name: string; ssh: boolean; path: string }; result: Cloned };
  // a repo already on GitHub, reached as `account`, made the origin of the linked folder at `path`: an empty one at once,
  // one with commits fetched and joined to the folder's history when none of its files would land on the folder's
  ghRepoUse: { args: { path: string; owner: string; name: string; account: string }; result: GhUse };
  // whether a project's GitHub copy is private, asked as the account that reaches it. unknown: gh isn't installed, the
  // account isn't signed in, or GitHub didn't say; the page then takes it to be public
  // a deleted project's files that Fenmyr keeps, moved to the system's trash (projectTrash.ts): fenmyr/ in its repo, or the
  // whole folder when Fenmyr made it and nothing else is in it, and the project's boards and this computer's parts of the
  // others from Fenmyr's folder. folder: the whole repo folder went. busy, with nothing moved, while git or a build works
  // in the repo
  projectTrash: {
    args: { root: string; id: string };
    result: { kind: 'trashed'; folder: boolean } | { kind: 'busy' };
  };
  ghRepoVisibility: {
    args: { owner: string; name: string; account: string };
    result: { kind: 'private' | 'public' | 'unknown' };
  };
};

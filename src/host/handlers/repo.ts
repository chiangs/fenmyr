import { dialog, shell } from 'electron';
import { HostError } from '../../shared/hostError.ts';
import { type CommitScope, PROTO_DIR } from '../../shared/repos.ts';
import * as gh from '../gh.ts';
import { useRepo } from '../ghUse.ts';
import * as git from '../git.ts';
import { cloneWithGit } from '../gitClone.ts';
import { keepMine, refuseMidRebase } from '../gitPull.ts';
import { packageManager } from '../install.ts';
import { trashProject } from '../projectTrash.ts';
import { heldIn } from '../repoAgain.ts';
import { incoming, pullAfterRead, readOwnPush, refuseUnread, takeTheirsAfterRead } from '../repoRead.ts';
import { markRead } from '../repoReadAt.ts';
import { makeFolder, suggest } from '../repoSuggest.ts';
import { trashWith } from '../trash.ts';
import { need } from '../util.ts';
import { send, theWindow } from '../windowState.ts';
import type { Handlers } from './types.ts';

// the gh sign-in a call reaches GitHub with: none when the project has no GitHub copy yet
const signedInAs = (account: unknown) => {
  const who = need.text(account, 'account');
  return who ? gh.asAccount(who) : null;
};

// what a commit takes, refused unless it is one of the two: a wrong one must never commit more than was asked
function scopeOf(x: unknown): CommitScope {
  if (typeof x === 'object' && x !== null && 'kind' in x) {
    if (x.kind === 'project') return { kind: 'project' };
    if (x.kind === 'prototype' && 'dir' in x && typeof x.dir === 'string' && PROTO_DIR.test(x.dir))
      return { kind: 'prototype', dir: x.dir };
  }
  throw new HostError('bad-args', "That isn't something a commit can take.");
}

export const repoHandlers = {
  gitStatus: a => git.status(need.path(a.path, 'path')),
  repoSuggest: a => suggest(need.text(a.name, 'name')),
  projectTrash: a =>
    trashProject(
      need.path(a.root, 'root'),
      need.id(a.id, 'id'),
      trashWith(at => shell.trashItem(at)),
    ),
  gitSetIdentity: a =>
    git.setIdentity(
      need.path(a.path, 'path'),
      need.text(a.name, 'name'),
      need.text(a.email, 'email'),
      a.everywhere === true,
    ),
  ghStatus: () => gh.status(),
  repoPick: async () => {
    const r = await dialog.showOpenDialog(theWindow(), {
      title: "Choose the folder for this project's prototypes",
      properties: ['openDirectory', 'createDirectory'],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  },
  packageManager: () => packageManager(),
  gitSetup: () => git.setup(),
  gitSetGlobalIdentity: a => git.setGlobalIdentity(need.text(a.name, 'name'), need.text(a.email, 'email')),
  ghLogin: () => gh.startLogin(r => send('ghLogin', r)),
  ghLoginCancel: () => gh.cancelLogin(),
  ghSetupGit: () => gh.setupGit(),
  gitFetch: async a => git.fetchOrigin(need.path(a.root, 'root'), await signedInAs(a.account), a.quiet === true),
  gitPull: async a => pullAfterRead(need.path(a.root, 'root'), await signedInAs(a.account)),
  gitKeepMine: async a =>
    keepMine(need.path(a.root, 'root'), need.text(a.branch, 'branch'), await signedInAs(a.account)),
  gitTakeTheirs: a => takeTheirsAfterRead(need.path(a.root, 'root')),
  repoIncoming: a => incoming(need.path(a.root, 'root')),
  repoReadIn: a => markRead(need.path(a.root, 'root'), need.text(a.commit, 'commit')),
  gitCommit: async a => {
    const root = need.path(a.root, 'root'),
      scope = scopeOf(a.scope),
      message = need.text(a.message, 'message');
    refuseMidRebase(root);
    if (scope.kind === 'project') await refuseUnread(root);
    return git.commit(root, scope, message);
  },
  gitPush: async a => {
    const root = need.path(a.root, 'root');
    await refuseUnread(root);
    const s = await git.push(root, await signedInAs(a.account));
    await readOwnPush(root, s.kind === 'repo' ? s.head : null);
    return s;
  },
  repoHolds: a => heldIn(need.path(a.root, 'root')),
  ghRepoVisibility: a =>
    gh.visibility(need.id(a.owner, 'owner'), need.id(a.name, 'name'), need.id(a.account, 'account')),
  ghRepoList: a => gh.listRepos(need.text(a.account, 'account')),
  gitInit: a => {
    const dir = need.path(a.path, 'path');
    if (a.make === true) makeFolder(dir);
    return git.init(dir);
  },
  ghRepoClone: a =>
    gh.cloneRepo(
      need.id(a.owner, 'owner'),
      need.id(a.name, 'name'),
      need.text(a.account, 'account'),
      need.path(a.path, 'path'),
    ),
  gitClone: a =>
    cloneWithGit(need.id(a.owner, 'owner'), need.id(a.name, 'name'), a.ssh === true, need.path(a.path, 'path')),
  ghRepoUse: async a => {
    const dir = need.path(a.path, 'path'),
      owner = need.id(a.owner, 'owner'),
      name = need.id(a.name, 'name');
    return useRepo(dir, owner, name, await gh.ghAs(need.text(a.account, 'account')));
  },
  ghRepoCreate: a =>
    gh.createRepo(
      need.path(a.path, 'path'),
      need.text(a.account, 'account'),
      need.text(a.name, 'name'),
      a.private !== false,
    ),
} satisfies Partial<Handlers>;

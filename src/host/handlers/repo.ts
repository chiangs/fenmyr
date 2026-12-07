import { dialog } from 'electron';
import * as gh from '../gh.ts';
import * as git from '../git.ts';
import { packageManager } from '../install.ts';
import { need } from '../util.ts';
import { send, theWindow } from '../windowState.ts';
import type { Handlers } from './types.ts';

// the gh sign-in a call reaches GitHub with: none when the project has no GitHub copy yet
const signedInAs = (account: unknown) => {
  const who = need.text(account, 'account');
  return who ? gh.asAccount(who) : null;
};

export const repoHandlers = {
  gitStatus: a => git.status(need.path(a.path, 'path')),
  gitInit: a => git.init(need.path(a.path, 'path')),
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
  gitFetch: async a => git.fetchOrigin(need.path(a.root, 'root'), await signedInAs(a.account)),
  gitPull: async a => git.pull(need.path(a.root, 'root'), await signedInAs(a.account)),
  gitKeepMine: async a =>
    git.keepMine(need.path(a.root, 'root'), need.text(a.branch, 'branch'), await signedInAs(a.account)),
  gitTakeTheirs: a => git.takeTheirs(need.path(a.root, 'root')),
  gitCommit: a => git.commitFolder(need.path(a.root, 'root'), need.rel(a.dir, 'dir'), need.text(a.message, 'message')),
  gitPush: async a => git.push(need.path(a.root, 'root'), await signedInAs(a.account)),
  ghRepoCreate: a =>
    gh.createRepo(
      need.path(a.path, 'path'),
      need.text(a.account, 'account'),
      need.text(a.name, 'name'),
      a.private !== false,
    ),
} satisfies Partial<Handlers>;

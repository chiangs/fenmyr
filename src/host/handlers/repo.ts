import { dialog } from 'electron';
import { unlessBuilding } from '../build.ts';
import * as gh from '../gh.ts';
import * as git from '../git.ts';
import { packageManager } from '../install.ts';
import { text } from '../util.ts';
import { send, theWindow } from '../windowState.ts';
import type { Handlers } from './types.ts';

export const repoHandlers = {
  gitStatus: a => git.status(text(a.path)),
  gitInit: a => git.init(text(a.path)),
  gitSetIdentity: a => git.setIdentity(text(a.path), text(a.name), text(a.email), a.everywhere === true),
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
  gitSetGlobalIdentity: a => git.setGlobalIdentity(text(a.name), text(a.email)),
  ghLogin: () => gh.startLogin(r => send('ghLogin', r)),
  ghLoginCancel: () => gh.cancelLogin(),
  ghSetupGit: () => gh.setupGit(),
  gitFetch: async a => git.fetchOrigin(text(a.root), text(a.account) ? await gh.asAccount(text(a.account)) : null),
  gitPull: a =>
    unlessBuilding(text(a.root), async () =>
      git.pull(text(a.root), text(a.account) ? await gh.asAccount(text(a.account)) : null),
    ),
  gitKeepMine: async a =>
    git.keepMine(text(a.root), text(a.branch), text(a.account) ? await gh.asAccount(text(a.account)) : null),
  gitTakeTheirs: a => unlessBuilding(text(a.root), () => git.takeTheirs(text(a.root))),
  gitCommit: a => unlessBuilding(text(a.root), () => git.commitFolder(text(a.root), text(a.dir), text(a.message))),
  gitPush: async a => git.push(text(a.root), text(a.account) ? await gh.asAccount(text(a.account)) : null),
  ghRepoCreate: a => gh.createRepo(text(a.path), text(a.account), text(a.name), a.private !== false),
} satisfies Partial<Handlers>;

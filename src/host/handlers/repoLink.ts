import { HostError } from '../../shared/hostError.ts';
import { NO_LINKING } from '../../shared/linkOff.ts';
import * as gh from '../gh.ts';
import { useRepo } from '../ghUse.ts';
import * as git from '../git.ts';
import { makeFolder } from '../repoSuggest.ts';
import { need } from '../util.ts';
import type { Handlers } from './types.ts';

type LinkHandlers = Pick<Handlers, 'gitInit' | 'ghRepoClone' | 'ghRepoUse' | 'ghRepoCreate'>;
type PullHandlers = Pick<Handlers, 'gitPull' | 'gitTakeTheirs'>;

const handlers: LinkHandlers = {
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
};
const refuse = () => {
  throw new HostError('refused', NO_LINKING);
};

const refused: LinkHandlers & PullHandlers = {
  gitInit: refuse,
  ghRepoClone: refuse,
  ghRepoUse: refuse,
  ghRepoCreate: refuse,
  gitPull: refuse,
  gitTakeTheirs: refuse,
};

/** The operations that make or get a repo for a project. On Windows each one refuses, and so does each that brings
 *  GitHub's boards in, for a project linked on another computer. */
export const linkHandlers = (platform: NodeJS.Platform): LinkHandlers & Partial<PullHandlers> =>
  platform === 'win32' ? refused : handlers;

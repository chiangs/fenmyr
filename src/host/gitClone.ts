// A GitHub repo copied into a new folder on this computer: with plain git here, so nobody needs gh to get a project, and
// the folder checks, the clean-up and the look at what came, which gh's copy (gh.ts cloneRepo) shares.
import fs from 'node:fs';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import type { Cloned } from '../shared/ops.ts';
import { BOARD_HOME, GH_OWNER, REPO_NAME } from '../shared/repos.ts';
import { boardFilesIn, repoBoards } from './boardPlaces.ts';
import { httpsOf } from './ghUse.ts';
import { removeGitFolder, runGit } from './git.ts';
import { problemWith } from './repoSuggest.ts';
import { isRecord, type RunResult, readJSON } from './util.ts';

/** How long a clone may take: a repo with many pictures, on a slow line. */
export const CLONE_SECONDS = 600;

/** Refuses a name GitHub wouldn't have, and a folder the suggestion wouldn't offer. */
export function checkCopy(owner: string, name: string, dir: string) {
  if (!GH_OWNER.test(owner) || !REPO_NAME.test(name)) throw new Error("That isn't a repo on GitHub.");
  const why = problemWith(dir);
  if (why) throw new Error(why);
}

/** Runs a clone into a folder checkCopy let through. One that fails leaves no half folder behind, and throws `refusal`. */
export async function copyTo(dir: string, clone: () => Promise<RunResult>, refusal: (r: RunResult) => Error) {
  const there = fs.existsSync(dir);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const r = await clone();
  if (r.code === 0) return;
  if (!there) await removeGitFolder(dir);
  throw refusal(r);
}

/** The boards and folders a copy's Fenmyr files hold. A file that can't be read counts as holding none, since the copy
 *  itself worked, and it is left as it came. */
export function heldIn(dir: string): Cloned {
  const project = readJSON(path.join(dir, BOARD_HOME.project)),
    folders = isRecord(project) && Array.isArray(project.folders) ? project.folders.filter(isRecord) : [];
  return {
    boards: boardFilesIn(repoBoards(dir), false).map(f => path.basename(f, '.json')),
    folders: folders.flatMap(f => (typeof f.id === 'string' && f.kind !== 'notSynced' ? [f.id] : [])),
  };
}

// OpenSSH by its own name, quoted or not. Anything else, such as plink or a script, may not know ssh's options.
const OPENSSH =
  /^\s*(?:"(?:[^"]*[\\/])?ssh(?:\.exe)?"|'(?:[^']*[\\/])?ssh(?:\.exe)?'|(?:\S*[\\/])?ssh(?:\.exe)?)(?=\s|$)/i;
const batched = (command: string) => (OPENSSH.test(command) ? `${command} -o BatchMode=yes` : command);

// The ssh git should run, or null to leave the choice to git. GIT_SSH_COMMAND outranks every other way to name one, so
// setting it over a command the person chose would lose their key or their proxy: theirs is kept, with batch mode added.
// Settings that hold only in some folders (includeIf) can't be read before the folder is there, so git is left to them.
async function sshCommand(parent: string): Promise<string | null> {
  const own = process.env.GIT_SSH_COMMAND;
  if (own) return batched(own);
  const r = await runGit(parent, ['config', '-z', '--get-regexp', '^(core\\.sshcommand$|includeif\\.)']),
    set = r.out.toString('utf8').split('\0').filter(Boolean);
  if (set.some(s => s.startsWith('includeif.'))) return null;
  const chosen = set.at(-1)?.split('\n').slice(1).join('\n');
  if (chosen) return batched(chosen);
  return process.env.GIT_SSH ? null : batched('ssh');
}

// Nobody sees a terminal behind the app, so a question asked there would hold the clone until its time limit. Git and
// ssh are both told to fail at once instead, whichever address was asked for, since a person's own git settings may turn
// https into ssh or the other way round. LC_ALL: refusal() reads git's words, which otherwise come in the system's language.
async function askNobody(parent: string): Promise<Record<string, string>> {
  const ssh = await sshCommand(parent);
  return {
    LC_ALL: 'C',
    GIT_TERMINAL_PROMPT: '0',
    SSH_ASKPASS_REQUIRE: 'never',
    ...(ssh ? { GIT_SSH_COMMAND: ssh } : {}),
  };
}

const NO_REPO = /repository .*not found|returned error: 40[34]/i;
const NO_SSH_KEY = /permission denied \(|host key verification failed/i;
const NO_SIGN_IN = /could not read (username|password)|authentication failed|returned error: 401/i;
const NO_CONNECTION =
  /could not resolve|(failed|couldn't|could not) (to )?connect|(connection|operation) timed out|connection refused|network is unreachable|no route to host/i;
// what git adds after the line that says why
const ADVICE =
  /^(fatal: Could not read from remote repository|Please make sure you have the correct access|and the repository exists|warning: Clone succeeded|You can inspect what|and retry with)/;

// GitHub says "Repository not found" to someone signed in who may not see it, so those words name both.
function refusal(r: RunResult, owner: string, name: string) {
  if (r.code === -1) return new Error("Git couldn't start. Check that it is installed on this computer.");
  if (r.code === null)
    return new HostError('timeout', 'Git took more than 10 minutes to copy the repo, so it was stopped. Try again.');
  const said = r.err.toString('utf8');
  if (NO_REPO.test(said))
    return new Error(
      `GitHub has no repo called ${owner}/${name}, or this computer’s git has no access to it. Check the address, and that your GitHub account can open the repo.`,
    );
  if (NO_SSH_KEY.test(said))
    return new Error(
      'Git couldn’t sign in to GitHub over SSH. Check that this computer’s SSH key is on your GitHub account and that “ssh -T git@github.com” works in a terminal, or use the https address.',
    );
  if (NO_SIGN_IN.test(said))
    return new Error(
      'Git isn’t signed in to GitHub on this computer. Check the address, then sign in at Settings → Connections → Git and GitHub and try again.',
    );
  if (NO_CONNECTION.test(said))
    return new Error('This computer can’t reach GitHub. Check the internet connection, then try again.');
  const last = said
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !ADVICE.test(l))
    .pop();
  return new Error(last?.replace(/^(fatal|error):\s*/, '') || "Git couldn't copy the repo.");
}

/** Copies GitHub's `owner/name` into a new folder with git alone, and answers with what it holds. The address is built
 *  here from checked parts, so git is never given another one. */
export async function cloneWithGit(owner: string, name: string, ssh: boolean, dir: string): Promise<Cloned> {
  checkCopy(owner, name, dir);
  const url = ssh ? `git@github.com:${owner}/${name}.git` : httpsOf(owner, name),
    parent = path.dirname(dir);
  await copyTo(
    dir,
    async () => runGit(parent, ['clone', '-q', '--', url, dir], CLONE_SECONDS, await askNobody(parent)),
    r => refusal(r, owner, name),
  );
  return heldIn(dir);
}

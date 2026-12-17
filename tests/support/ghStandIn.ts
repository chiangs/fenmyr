// A stand-in for gh with one signed-in account, and GitHub as bare repos in a folder of this machine: git's https
// address for github.com is pointed at that folder for the app alone, so a clone, a fetch or a push the app makes
// reaches nothing outside it. It answers the sign-in, the account's token, the list of its repos, whether one is private, and a clone.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export type StandInRepo = { owner: string; name: string; private: boolean };

/** Writes gh into `bin`, with `github` as GitHub's folder of bare repos (`<owner>/<name>.git`). Returns what the app's
 *  environment needs: gh first on PATH, git's address for GitHub, and a name and email for every repo. */
export function ghStandIn(bin: string, github: string, login: string, repos: StandInRepo[]) {
  fs.mkdirSync(bin, { recursive: true });
  const list = JSON.stringify(repos),
    seen = repos.map(r => `  "api repos/${r.owner}/${r.name} --jq .private") echo ${r.private} ;;`).join('\n'),
    hosts = JSON.stringify({
      hosts: { 'github.com': [{ state: 'success', active: true, host: 'github.com', login }] },
    });
  fs.writeFileSync(
    path.join(bin, 'gh'),
    `#!/bin/sh
echo "$*" >> "${bin}/gh.log"
case "$*" in
  "auth status --json hosts") echo '${hosts}' ;;
  "auth token --hostname github.com --user "*) echo "tok-$6" ;;
  "api user/repos"*) echo '${list}' ;;
${seen}
  # origin as gh leaves it when its protocol is SSH, which the app then sets to https
  "repo clone "*) git clone -q "https://github.com/$3.git" "$4" && git -C "$4" remote set-url origin "git@github.com:$3.git" ;;
  *) echo "gh: this is a stand-in" >&2; exit 1 ;;
esac
`,
    { mode: 0o755 },
  );
  return {
    PATH: `${bin}:${process.env.PATH ?? ''}`,
    GIT_CONFIG_COUNT: '3',
    GIT_CONFIG_KEY_0: `url.${github}/.insteadOf`,
    GIT_CONFIG_VALUE_0: 'https://github.com/',
    GIT_CONFIG_KEY_1: 'user.name',
    GIT_CONFIG_VALUE_1: 'Ann Lee',
    GIT_CONFIG_KEY_2: 'user.email',
    GIT_CONFIG_VALUE_2: 'ann@example.com',
  };
}

/** What the stand-in was asked, a line for each call. */
export const ghAsked = (bin: string) => {
  try {
    return fs.readFileSync(path.join(bin, 'gh.log'), 'utf8').trim().split('\n');
  } catch {
    return [];
  }
};

/** A bare repo on the stand-in GitHub, with one commit when `files` are given. */
export function githubRepo(github: string, owner: string, name: string, files: Record<string, string> = {}) {
  const bare = path.join(github, owner, `${name}.git`);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  if (!Object.keys(files).length) return bare;
  const work = `${bare}-work`;
  execFileSync('git', ['clone', '-q', bare, work], { stdio: 'ignore' });
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
    fs.writeFileSync(path.join(work, file), text);
  }
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', work, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]);
  git('add', '-A');
  git('commit', '-qm', 'start');
  git('push', '-q', 'origin', 'HEAD:main');
  fs.rmSync(work, { recursive: true, force: true });
  return bare;
}

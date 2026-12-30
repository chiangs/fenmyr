// A stand-in for gh with one signed-in account, and GitHub as bare repos in a folder of this machine: git's https
// address for github.com is pointed at that folder for the app alone, so a clone, a fetch or a push the app makes
// reaches nothing outside it. It answers the sign-in, the account's token, the list of its repos, whether one is private,
// a clone, whether the account has a repo by a name, and a new repo made through GraphQL (gh repo create) or REST.
// GitHub failing is set by `githubFails`.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { standIn } from './standIn.ts';

export type StandInRepo = { owner: string; name: string; private: boolean };

/** Writes gh into `bin`, with `github` as GitHub's folder of bare repos (`<owner>/<name>.git`). Returns what the app's
 *  environment needs: gh first on PATH, git's address for GitHub, and a name and email for every repo. */
export function ghStandIn(bin: string, github: string, login: string, repos: StandInRepo[]) {
  // the script is read by a shell, which takes a backslash in a path for its own
  const here = bin.replaceAll('\\', '/'),
    there = github.replaceAll('\\', '/');
  const list = JSON.stringify(repos),
    seen = repos.map(r => `  "api repos/${r.owner}/${r.name} --jq .private") echo ${r.private} ;;`).join('\n'),
    hosts = JSON.stringify({
      hosts: { 'github.com': [{ state: 'success', active: true, host: 'github.com', login }] },
    });
  standIn(
    bin,
    'gh',
    'sh',
    `echo "$*" >> "${here}/gh.log"
case "$*" in
  "auth status --json hosts") echo '${hosts}' ;;
  "auth token --hostname github.com --user "*) echo "tok-$6" ;;
  "api user/repos"*) echo '${list}' ;;
${seen}
  # origin as gh leaves it when its protocol is SSH, which the app then sets to https
  "repo clone "*) git clone -q "https://github.com/$3.git" "$4" && git -C "$4" remote set-url origin "git@github.com:$3.git" ;;
  "api repos/"*" --jq .full_name")
    full=\${2#repos/}
    if [ -d "${there}/$full.git" ]; then echo "$full"; else echo "gh: Not Found (HTTP 404)" >&2; exit 1; fi ;;
  "repo create "*)
    bare="${there}/${login}/$3.git"
    if [ -d "$bare" ]; then echo "GraphQL: Name already exists on this account (createRepository)" >&2; exit 1; fi
    fails=$(cat "${here}/graphql" 2>/dev/null)
    case "$fails" in *made) git init -q --bare -b main "$bare" ;; esac
    if [ -n "$fails" ]; then echo "HTTP \${fails% made}: Server Error (https://api.github.com/graphql)" >&2; exit 1; fi
    git init -q --bare -b main "$bare"
    git -C "$6" remote add origin "git@github.com:${login}/$3.git"
    echo "https://github.com/${login}/$3" ;;
  "api --method POST user/repos -f name="*)
    name=\${6#name=}
    bare="${there}/${login}/$name.git"
    if [ -d "$bare" ]; then
      echo '{"message":"Repository creation failed.","errors":[{"resource":"Repository","code":"custom","field":"name","message":"name already exists on this account"}],"status":"422"}'
      echo "gh: Repository creation failed. (HTTP 422)" >&2; echo "name already exists on this account" >&2; exit 1
    fi
    fails=$(cat "${here}/rest" 2>/dev/null)
    case "$fails" in *made) git init -q --bare -b main "$bare" ;; esac
    if [ -n "$fails" ]; then echo "HTTP \${fails% made} (https://api.github.com/user/repos)" >&2; exit 1; fi
    git init -q --bare -b main "$bare"
    echo "${login}/$name" ;;
  *) echo "gh: this is a stand-in" >&2; exit 1 ;;
esac
`,
  );
  return standInEnv(bin, github);
}

/** What the app's environment needs for the stand-in in `bin` and GitHub's folder of bare repos: gh first on PATH, git's
 *  address for GitHub, and a name and email for every repo. */
export function standInEnv(bin: string, github: string) {
  return {
    PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}`,
    GIT_CONFIG_COUNT: '3',
    // a remote over SSH isn't pointed at the stand-in, so it answers nothing rather than reach GitHub
    GIT_SSH_COMMAND: 'false',
    GIT_CONFIG_KEY_0: `url.${github}/.insteadOf`,
    GIT_CONFIG_VALUE_0: 'https://github.com/',
    GIT_CONFIG_KEY_1: 'user.name',
    GIT_CONFIG_VALUE_1: 'Ann Lee',
    GIT_CONFIG_KEY_2: 'user.email',
    GIT_CONFIG_VALUE_2: 'ann@example.com',
  };
}

/** How GitHub fails the next new repo, through GraphQL (gh repo create) and through REST: an HTTP status such as "502",
 *  that status after GitHub has made the repo ("500 made"), or null to make it and answer. */
export function githubFails(bin: string, graphql: string | null, rest: string | null) {
  for (const [file, fails] of [
    ['graphql', graphql],
    ['rest', rest],
  ] as const) {
    if (fails) fs.writeFileSync(path.join(bin, file), fails);
    else fs.rmSync(path.join(bin, file), { force: true });
  }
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

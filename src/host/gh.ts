// GitHub's own command-line tool, gh, holds the sign-ins. Fenmyr never sees or stores a token.
import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import type { GhAccount, GhRepo, GhState, HostEvents } from '../shared/ops.ts';
import { GH_OWNER, type GitHubRepo, githubOf, REPO_NAME } from '../shared/repos.ts';
import { compareVersions } from '../shared/version.ts';
import { scrub } from './callLog.ts';
import { httpsOf, remoteHead, setOrigin } from './ghUse.ts';
import { status as gitStatus, runGit } from './git.ts';
import { log } from './log.ts';
import { problemWith } from './repoSuggest.ts';
import { env, isRecord, pathDirs, type RunResult, run, spawnTracked, stopGroup, text, which } from './util.ts';

// Looked up on every call: it's a few file checks, and installing gh while Fenmyr is open then just works.
const ghPath = () => which('gh', pathDirs());

// `gh auth status --json` came in gh 2.81.0. An older gh refuses the flag and lists nothing.
const GH_NEEDS = '2.81.0';

export async function status(): Promise<GhState> {
  const gh = ghPath();
  if (!gh) return { kind: 'missing' };
  // with --json it lists every account and never prints a token
  const r = await run(gh, ['auth', 'status', '--json', 'hosts'], 30);
  const hosts = hostsIn(r.out);
  if (!hosts) return notListed(gh, r);
  const accounts: GhAccount[] = Object.values(hosts)
    .flatMap(list => (Array.isArray(list) ? list : []))
    .filter(isRecord)
    .map(a => ({ host: text(a.host), login: text(a.login), active: a.active === true, ok: a.state === 'success' }))
    .filter(a => a.host && a.login);
  return { kind: 'ready', accounts };
}

function hostsIn(out: Buffer) {
  try {
    const said: unknown = JSON.parse(out.toString('utf8'));
    return isRecord(said) && isRecord(said.hosts) ? said.hosts : null;
  } catch {
    return null;
  }
}

// Why gh listed no sign-ins: it's older than the list, it was stopped or never started, or it said why itself.
async function notListed(gh: string, r: RunResult): Promise<GhState> {
  if (r.code === null)
    throw new HostError('timeout', 'gh took more than 30 seconds to check your GitHub sign-ins. Try again.');
  if (r.code === -1) throw new Error(`Fenmyr couldn't start gh at ${gh}: ${lastLine(r.err)}`);
  const version = await versionOf(gh);
  if (version && compareVersions(version, GH_NEEDS) < 0) return { kind: 'old', version, needs: GH_NEEDS, path: gh };
  const said = lastLine(r.err);
  throw new Error(said ? `gh couldn't check your GitHub sign-ins: ${said}` : "gh couldn't check your GitHub sign-ins.");
}

// "gh version 2.45.0 (2024-01-04)": only the numbers, as a build from source adds more after them
async function versionOf(gh: string) {
  const r = await run(gh, ['--version'], 30);
  return r.out.toString('utf8').match(/^gh version (\d+\.\d+\.\d+)/)?.[1] ?? null;
}

const DEVICE_PAGE = 'https://github.com/login/device';
let login: ChildProcess | null = null;

// With no terminal, gh prints GitHub's one-time code and address, then waits until the person approves in their
// browser. The code goes back to the page at once; `done` hears how the sign-in ended.
export function startLogin(done: (r: HostEvents['ghLogin']) => void): Promise<{ code: string; url: string }> {
  const gh = ghPath();
  if (!gh) return Promise.reject(new Error("gh isn't installed yet."));
  if (login) stopGroup(login);
  const p = spawnTracked(gh, ['auth', 'login', '--web', '--hostname', 'github.com', '--git-protocol', 'https'], {
    env: env(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  login = p;
  let said = '';
  return new Promise((res, rej) => {
    const late = setTimeout(() => {
      stopGroup(p);
      rej(new Error("gh didn't start the sign-in. Try again."));
    }, 20000);
    const hear = (d: Buffer) => {
      said += d.toString('utf8');
      const code = said.match(/one-time code\W*([A-Z0-9]{4}-[A-Z0-9]{4})/i)?.[1];
      // only GitHub's own page is ever opened
      const url = said.match(/https:\/\/github\.com\/\S+/)?.[0] ?? DEVICE_PAGE;
      if (!code) return;
      clearTimeout(late);
      res({ code, url });
    };
    p.stdout.on('data', hear);
    p.stderr.on('data', hear);
    p.on('error', e => {
      clearTimeout(late);
      rej(e);
    });
    p.on('close', status => {
      clearTimeout(late);
      if (login === p) login = null;
      const last = said.trim().split('\n').pop() ?? '';
      rej(new Error(last || "gh didn't start the sign-in."));
      done({ ok: status === 0, message: status === 0 ? '' : last || 'The sign-in stopped before GitHub approved it.' });
    });
  });
}

export function cancelLogin() {
  if (login) stopGroup(login);
  login = null;
  return true as const;
}

// Makes git push to GitHub with gh's sign-in. It changes git's settings for this person, so it only runs when asked.
export async function setupGit() {
  const gh = ghPath();
  if (!gh) throw new Error("gh isn't installed yet.");
  const r = await run(gh, ['auth', 'setup-git', '--hostname', 'github.com'], 30);
  if (r.code !== 0) throw new Error(r.err.toString('utf8').trim() || "gh couldn't set up git.");
  return true as const;
}

const lastLine = (b: Buffer) => b.toString('utf8').trim().split('\n').pop() ?? '';

// gh acts as its active account. For another one, that account's token goes to gh through its environment and never
// leaves this process.
export async function asAccount(account: string) {
  const gh = ghPath();
  if (!gh) throw new Error("gh isn't installed yet.");
  const r = await run(gh, ['auth', 'token', '--hostname', 'github.com', '--user', account], 30);
  const token = r.out.toString('utf8').trim();
  if (r.code !== 0 || !token)
    throw new Error(`Sign in to GitHub as ${account} again in Settings → Connections → Git and GitHub.`);
  return { gh, env: { GH_TOKEN: token } };
}

// GitHub's own trouble, not a refusal: worth trying another way
const SERVER_TROUBLE = /\b50[0234]\b|bad gateway|service unavailable|gateway time|timed? ?out|something went wrong/i;
// GraphQL's "Name already exists on this account", and REST's 422 "name already exists on this account"
const TAKEN = /name already exists/i;
const NOT_ANSWERING = 'GitHub isn’t answering right now. Try again in a minute.';
const fullName = (b: Buffer) => githubOf(`https://github.com/${b.toString('utf8').trim()}`);
const saidBy = (r: RunResult) => `${r.err.toString('utf8')}\n${r.out.toString('utf8')}`.trim();
// a gh that was stopped at its time limit has no words of its own
const troubled = (r: RunResult) => r.code === null || SERVER_TROUBLE.test(saidBy(r));
const pause = (ms: number) => new Promise(res => setTimeout(res, ms));

// GitHub's own words go to the log, and the person reads these
function refusal(r: RunResult, account: string) {
  const said = saidBy(r);
  log('github-create-failed', { said: scrub(said) });
  if (troubled(r)) return new Error(NOT_ANSWERING);
  if (/\b40[13]\b|bad credentials/i.test(said))
    return new Error(
      `GitHub didn’t accept the sign-in for ${account}. Sign in again in Settings → Connections → Git and GitHub.`,
    );
  return new Error('GitHub didn’t make the repo. Try again, or choose another name.');
}

type Gh = { gh: string; env: Record<string, string> };
type Found = { kind: 'none' } | { kind: 'empty'; repo: GitHubRepo } | { kind: 'full' };

// The account's repo by this name, and whether it is empty: one GitHub made for an earlier try that failed to answer.
async function lookFor(as: Gh, account: string, name: string): Promise<Found> {
  const seen = await run(as.gh, ['api', `repos/${account}/${name}`, '--jq', '.full_name'], 30, as.env),
    there = seen.code === 0 ? fullName(seen.out) : null;
  if (!there || there.owner.toLowerCase() !== account.toLowerCase()) return { kind: 'none' };
  const head = await remoteHead(httpsOf(there.owner, there.name), as);
  if (head.kind === 'empty') return { kind: 'empty', repo: there };
  return head.kind === 'branch' ? { kind: 'full' } : { kind: 'none' };
}

const taken = (name: string) =>
  new Error(`You already have a repo called ${name} on GitHub. Choose another name, such as ${name}-2.`);

// GitHub says the name is taken: an empty repo of this account's by it is used, as one an earlier try made may be.
async function takenOrEmpty(as: Gh, account: string, name: string) {
  const found = await lookFor(as, account, name);
  if (found.kind === 'empty') return found.repo;
  throw taken(name);
}

// about five seconds in all, more apart as they go
const LOOK_AGAIN_MS = [1000, 1500, 2500];

// When GraphQL fails on GitHub's side: GitHub may have made the repo before it failed to answer, so look first, then
// make it through the REST API as the same account. When that fails on GitHub's side too, look again for a few seconds.
async function createByRest(as: Gh, account: string, name: string, isPrivate: boolean) {
  const first = await lookFor(as, account, name);
  if (first.kind === 'empty') return first.repo;
  if (first.kind === 'full') throw taken(name);
  const r = await run(
    as.gh,
    ['api', '--method', 'POST', 'user/repos', '-f', `name=${name}`, '-F', `private=${isPrivate}`, '--jq', '.full_name'],
    60,
    as.env,
  );
  const made = r.code === 0 ? fullName(r.out) : null;
  if (made) return made;
  if (TAKEN.test(saidBy(r))) return takenOrEmpty(as, account, name);
  if (r.code === 0 || !troubled(r)) throw refusal(r, account);
  log('github-create-failed', { said: scrub(saidBy(r)) });
  for (const wait of LOOK_AGAIN_MS) {
    await pause(wait);
    const found = await lookFor(as, account, name);
    if (found.kind === 'empty') return found.repo;
    if (found.kind === 'full') throw taken(name);
  }
  throw new Error(NOT_ANSWERING);
}

/** Whether a repo on GitHub is private, as the account that reaches it sees it. */
export async function visibility(owner: string, name: string, account: string) {
  let as: Awaited<ReturnType<typeof asAccount>>;
  try {
    as = await asAccount(account);
  } catch {
    return { kind: 'unknown' } as const;
  }
  const r = await run(as.gh, ['api', `repos/${owner}/${name}`, '--jq', '.private'], 30, as.env),
    said = r.out.toString('utf8').trim();
  if (r.code !== 0 || (said !== 'true' && said !== 'false')) return { kind: 'unknown' } as const;
  return { kind: said === 'true' ? 'private' : 'public' } as const;
}

export async function createRepo(dir: string, account: string, name: string, isPrivate: boolean) {
  if (!path.isAbsolute(dir)) throw new Error('Choose the folder by its full path.');
  if (!REPO_NAME.test(name)) throw new Error('A repo name can use letters, numbers, dots, dashes and underscores.');
  const as = await asAccount(account);
  const visibility = isPrivate ? '--private' : '--public';
  const r = await run(as.gh, ['repo', 'create', name, visibility, '--source', dir, '--remote', 'origin'], 60, as.env);
  let made = r.code === 0 ? githubOf(lastLine(r.out)) : null;
  if (!made && TAKEN.test(saidBy(r))) made = await takenOrEmpty(as, account, name);
  else if (!made) {
    if (r.code !== 0 && !troubled(r)) throw refusal(r, account);
    made = await createByRest(as, account, name, isPrivate);
  }
  // HTTPS, whatever protocol gh would pick, so Push can use this gh sign-in whatever the person's SSH setup is
  await setOrigin(dir, httpsOf(made.owner, made.name));
  return made;
}

// gh as the given account, or as its active one when none is given
export async function ghAs(account: string) {
  if (account) return asAccount(account);
  const gh = ghPath();
  if (!gh) throw new Error("gh isn't installed yet.");
  return { gh, env: {} };
}

/** The repos the account can reach, its own and its organisations', the most recently pushed first. */
export async function listRepos(account: string): Promise<GhRepo[]> {
  const as = await ghAs(account);
  const r = await run(
    as.gh,
    [
      'api',
      'user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member',
      '--jq',
      '[.[] | {owner: .owner.login, name: .name, private: .private}]',
    ],
    30,
    as.env,
  );
  if (r.code !== 0)
    throw new Error(SERVER_TROUBLE.test(lastLine(r.err)) ? NOT_ANSWERING : "GitHub didn't list the repos.");
  let said: unknown;
  try {
    said = JSON.parse(r.out.toString('utf8'));
  } catch {
    throw new Error("GitHub didn't list the repos.");
  }
  return (Array.isArray(said) ? said : [])
    .filter(isRecord)
    .flatMap(x =>
      typeof x.owner === 'string' && GH_OWNER.test(x.owner) && typeof x.name === 'string' && REPO_NAME.test(x.name)
        ? [{ owner: x.owner, name: x.name, private: x.private !== false }]
        : [],
    );
}

/** Clones a GitHub repo into a new folder, one the suggestion would offer, with origin at its https address so Push can
 *  use the gh sign-in whatever the person's SSH setup is. A clone that fails leaves no half folder behind. */
export async function cloneRepo(owner: string, name: string, account: string, dir: string) {
  if (!GH_OWNER.test(owner) || !REPO_NAME.test(name)) throw new Error("That isn't a repo on GitHub.");
  const why = problemWith(dir);
  if (why) throw new Error(why);
  const as = await ghAs(account),
    there = fs.existsSync(dir);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const r = await run(as.gh, ['repo', 'clone', `${owner}/${name}`, dir], 600, { ...as.env, GIT_TERMINAL_PROMPT: '0' });
  if (r.code !== 0) {
    if (!there) fs.rmSync(dir, { recursive: true, force: true });
    throw new Error(
      SERVER_TROUBLE.test(lastLine(r.err)) ? NOT_ANSWERING : lastLine(r.err) || "GitHub didn't send the repo.",
    );
  }
  await runGit(dir, ['remote', 'set-url', 'origin', `https://github.com/${owner}/${name}.git`]);
  return gitStatus(dir);
}

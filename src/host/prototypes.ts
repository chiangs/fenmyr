// A prototype's own folder of code, under prototypes/ in its project's repo.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import { COMMIT, PROTO_DIR, PROTOTYPES, type Proto, protoDir, protoSlug, SHARED } from '../shared/repos.ts';
import { runGit, topLevel, unanswered } from './git.ts';
import { isInside, realFolder } from './inside.ts';
import { keepEndings } from './lineEndings.ts';
import { SHARED_FILES, STARTERS } from './protoStarter.ts';

function write(root: string, files: Record<string, string>, overwrite: boolean) {
  for (const [rel, body] of Object.entries(files)) {
    const f = path.join(root, rel);
    if (!overwrite && fs.existsSync(f)) continue;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
  }
}

// the project's repo, still the top of a repo, by its real path; it runs on every file read, so one git call
export async function repoRoot(root: string) {
  const top = fs.existsSync(root) ? await topLevel(root) : null;
  if (!top || realFolder(top) !== realFolder(root)) throw new Error("This project's repo isn't there any more.");
  return top;
}

// prototypes/<slug>, numbered when the name is taken
function freeDir(root: string, base: string) {
  let slug = base;
  for (let n = 2; fs.existsSync(path.join(root, protoDir(slug))); n++) slug = `${base}-${n}`;
  return protoDir(slug);
}

// The starter's files, and for a process the kit's over them, by path inside the prototype's folder.
// The name lands in HTML and JSX text, where these characters mean something.
const startFiles = (stack: Proto['stack'], name: string, kit: Record<string, string> | null) => ({
  ...STARTERS[stack](name.replace(/[<>&{}]/g, '')),
  ...kit,
});

// Makes the prototype's folder, and the files every prototype shares in prototypes/ where the repo lacks them. `kit` is
// the process kit's files for a process prototype, and null for screens.
export async function create(
  root: string,
  name: string,
  stack: Proto['stack'],
  kit: Record<string, string> | null = null,
): Promise<Proto> {
  const repo = await repoRoot(root);
  const dir = freeDir(repo, protoSlug(name));
  const { '.gitattributes': _, ...shared } = SHARED_FILES(
    path
      .basename(repo)
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-'),
  );
  write(path.join(repo, PROTOTYPES), shared, false);
  keepEndings(repo);
  write(path.join(repo, dir), startFiles(stack, name, kit), true);
  return { dir, stack, ...(kit ? { kind: 'process' as const } : {}) };
}

// A copied prototype board's code, put in another project's repo under a free name. Nothing is committed: the
// person decides that in the repo it lands in.
export async function copy(fromRoot: string, dir: string, toRoot: string) {
  if (!PROTO_DIR.test(dir)) throw new HostError('bad-args', "That isn't a prototype's folder.");
  const [from, to] = await Promise.all([repoRoot(fromRoot), repoRoot(toRoot)]);
  const src = path.join(from, dir);
  if (!fs.existsSync(src)) throw new Error(`The code for this prototype isn't in ${dir} any more.`);
  keepEndings(to);
  const made = freeDir(to, path.basename(dir));
  let files = 0;
  fs.cpSync(src, path.join(to, made), {
    recursive: true,
    filter: f => {
      if (['node_modules', '.git'].includes(path.basename(f))) return false;
      if (fs.statSync(f).isFile()) files++;
      return true;
    },
  });
  return { dir: made, files };
}

// The prototypes a repo already holds, for a project newly linked to it: each folder under prototypes/ with a page,
// named by that page's title.
export async function find(root: string) {
  const base = path.join(await repoRoot(root), PROTOTYPES);
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, { withFileTypes: true }).flatMap(e => {
    const dir = protoDir(e.name),
      page = path.join(base, e.name, 'index.html');
    if (!e.isDirectory() || !PROTO_DIR.test(dir) || !fs.existsSync(page)) return [];
    const title = fs
      .readFileSync(page, 'utf8')
      .match(/<title>([^<]{1,100})<\/title>/)?.[1]
      ?.trim();
    const stack: Proto['stack'] = fs.existsSync(path.join(base, e.name, 'src', 'main.tsx')) ? 'react' : 'html';
    // a process is React with a flow.json to run
    const flows = stack === 'react' && fs.existsSync(path.join(base, e.name, 'src', 'flow.json'));
    return [{ dir, stack, ...(flows ? { kind: 'process' as const } : {}), name: title || e.name }];
  });
}

export const inRepo = async (root: string, dir: string) => {
  if (!PROTO_DIR.test(dir)) throw new HostError('bad-args', "That isn't a prototype's folder.");
  return repoRoot(root);
};

export async function exists(root: string, dir: string) {
  return fs.existsSync(path.join(await inRepo(root, dir), dir));
}

// Its folder renamed to match the board's new name. git mv keeps the history with it; a folder git doesn't track yet
// is simply renamed.
export async function rename(root: string, dir: string, name: string) {
  const repo = await inRepo(root, dir),
    to = freeDir(repo, protoSlug(name));
  const r = await runGit(repo, ['mv', dir, to]);
  if (r.code !== 0) fs.renameSync(path.join(repo, dir), path.join(repo, to));
  return { dir: to };
}

// The newest commit that holds the folder: the last one, or the one before the folder was taken out. null when git
// never had it.
async function lastWith(repo: string, dir: string) {
  const here = await runGit(repo, ['rev-parse', '--verify', '-q', `HEAD:${dir}`]);
  if (here.code === 0) return 'HEAD';
  const last = await runGit(repo, ['log', '-1', '--format=%H', '--', dir]);
  // never committed is only on git's word: a starter would otherwise go where the real files should
  if (unanswered(here) || unanswered(last))
    throw new Error('Git couldn’t look for this folder. Try again in a minute.');
  const removed = last.out.toString('utf8').trim();
  return removed ? `${removed}^` : null;
}

// A missing folder back as it was at the last commit that had it, or fresh starter files when it was never committed.
export async function restore(
  root: string,
  dir: string,
  name: string,
  stack: Proto['stack'],
  kit: Record<string, string> | null = null,
) {
  const repo = await inRepo(root, dir);
  keepEndings(repo);
  const commit = await lastWith(repo, dir);
  if (commit) {
    const r = await runGit(repo, ['checkout', commit, '--', dir]);
    if (r.code !== 0) throw new Error(r.err.toString('utf8').trim() || 'Git couldn’t bring the folder back.');
    return 'restored' as const;
  }
  write(path.join(repo, dir), startFiles(stack, name, kit), true);
  return 'fresh' as const;
}

const SKIP = new Set(['node_modules', '.git', 'dist']);

const MAX_AT_COMMIT = 8_000_000;

// A prototype's files at a commit, read from git: the folder on disk is never touched. `only` reads just those, by path
// inside the folder.
export async function atCommit(root: string, dir: string, commit: string, only?: readonly string[]) {
  const repo = await inRepo(root, dir);
  if (!COMMIT.test(commit)) throw new HostError('bad-args', "That isn't a commit.");
  const ls = await runGit(repo, ['ls-tree', '-r', '-z', '--name-only', commit, '--', dir]);
  if (ls.code !== 0) throw new Error('That version isn’t in this repo any more.');
  const out: Record<string, string> = {};
  let total = 0;
  for (const p of ls.out.toString('utf8').split('\0').filter(Boolean)) {
    if (p.split('/').some(part => SKIP.has(part)) || (only && !only.includes(p.slice(dir.length + 1)))) continue;
    const r = await runGit(repo, ['show', `${commit}:${p}`]);
    // stopped, or never started: the file is there, and leaving it out would read as one the version lacks
    if (unanswered(r)) throw new Error('Git couldn’t read that version. Try again in a minute.');
    total += r.out.length;
    if (r.code !== 0 || total > MAX_AT_COMMIT) break;
    out[p.slice(dir.length + 1)] = r.out.toString('utf8');
  }
  return out;
}

// The prototype's files for the code pane, by path inside its folder.
export async function files(root: string, dir: string) {
  const base = path.join(await inRepo(root, dir), dir),
    out: string[] = [];
  const walk = (rel: string) => {
    for (const e of fs.readdirSync(path.join(base, rel), { withFileTypes: true })) {
      if (SKIP.has(e.name) || out.length >= 500) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(r);
      else if (e.isFile()) out.push(r);
    }
  };
  if (fs.existsSync(base)) walk('');
  return out.sort();
}

// One file's text, only from inside the prototype's folder.
export async function read(root: string, dir: string, file: string) {
  const base = path.join(await inRepo(root, dir), dir),
    f = path.resolve(base, file);
  if (!isInside(base, f)) throw new HostError('bad-args', "That file isn't part of this prototype.");
  const buf = fs.readFileSync(f);
  if (buf.length > 300_000) return `This file is ${Math.round(buf.length / 1000)} KB, too big to show here.`;
  return buf.includes(0) ? 'This file isn’t text, so it isn’t shown here.' : buf.toString('utf8');
}

// A built preview as a file the browser can open, in a folder of its own under the system's temporary folder.
export function previewFile(html: string, name: string) {
  const dir = path.join(os.tmpdir(), 'fenmyr-preview');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${protoSlug(name)}.html`);
  fs.writeFileSync(f, html);
  return f;
}

// A file of an installed package, for the preview's bundler: only from prototypes/node_modules, and null when it
// isn't there, since the bundler tries several names.
export async function moduleFile(root: string, file: string) {
  const base = path.join(await repoRoot(root), PROTOTYPES, 'node_modules'),
    f = path.resolve(base, file);
  if (!isInside(base, f)) throw new HostError('bad-args', "That isn't part of an installed package.");
  try {
    return fs.statSync(f).isFile() && fs.statSync(f).size < 4_000_000 ? fs.readFileSync(f, 'utf8') : null;
  } catch {
    return null;
  }
}

// the packages prototypes/package.json lists, for the builder to know what it may import
export function installed(repo: string) {
  try {
    const j: unknown = JSON.parse(fs.readFileSync(path.join(repo, SHARED.packages), 'utf8'));
    const deps = typeof j === 'object' && j !== null && 'dependencies' in j ? j.dependencies : null;
    return typeof deps === 'object' && deps !== null ? Object.keys(deps) : [];
  } catch {
    return [];
  }
}

// The values Keep these values saves: only the prototype's src/tweaks.json, and only as JSON.
export async function writeTweaks(root: string, dir: string, json: string) {
  const repo = await inRepo(root, dir);
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new HostError('bad-args', "Those controls aren't valid.");
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw new HostError('bad-args', "Those controls aren't valid.");
  fs.writeFileSync(path.join(repo, dir, 'src', 'tweaks.json'), `${JSON.stringify(parsed, null, 2)}\n`);
  return true as const;
}

// For the prototyping folder's home: the branch, and the last commit that touched this prototype's folder.
export async function lastChange(root: string, dir: string) {
  const repo = await inRepo(root, dir);
  const [log, head] = await Promise.all([
    runGit(repo, ['log', '-1', '--format=%ct%x09%s', '--', dir]),
    runGit(repo, ['branch', '--show-current']),
  ]);
  const [when = '', subject = ''] = log.out.toString('utf8').trim().split('\t');
  return { branch: head.out.toString('utf8').trim(), when: Number(when) || 0, subject: subject.slice(0, 120) };
}

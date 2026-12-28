// A prototype's own folder of code, under prototypes/ in its project's repo.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FileDiff } from '../shared/build.ts';
import { HostError } from '../shared/hostError.ts';
import { COMMIT, PROTO_DIR, PROTOTYPES, type Proto, protoDir, protoSlug, SHARED } from '../shared/repos.ts';
import { thrownFields } from './callLog.ts';
import { runGit, topLevel } from './git.ts';
import { isInside, realFolder } from './inside.ts';
import { log } from './log.ts';
import { ATTRIBUTES, SHARED_FILES, STARTERS } from './protoStarter.ts';

function write(root: string, files: Record<string, string>, overwrite: boolean) {
  for (const [rel, body] of Object.entries(files)) {
    const f = path.join(root, rel);
    if (!overwrite && fs.existsSync(f)) continue;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
  }
}

// Whether the person's own .gitattributes at the top of the repo says how some files' lines end. Ours in prototypes/ would
// win over it there, so theirs is left to decide alone. `* text=auto`, which GitHub offers, and
// what Git LFS writes for the files it keeps ask for nothing ours undoes.
function ownEndings(repo: string) {
  const file = path.join(repo, '.gitattributes');
  if (!fs.existsSync(file)) return false;
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .map(line => line.trim())
    .some(
      line =>
        !/^(#|\*\s+text=auto(\s+eol=lf)?$)|\sfilter=lfs\b/.test(line) && /\s[-!]?(text|eol|binary|crlf)\b/.test(line),
    );
}

// prototypes/.gitattributes where the repo has none, and none of the other shared files: a repo whose prototypes were made
// before the file came, or by someone else, would otherwise have git change their line endings when it puts a file back.
// A person's own is never written over. One that can't be written is logged, and the work goes on without it.
function keepEndings(repo: string) {
  try {
    if (!ownEndings(repo)) write(repo, { [SHARED.attributes]: ATTRIBUTES }, false);
  } catch (e) {
    log('attributes-not-written', thrownFields(e));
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
  if ((await runGit(repo, ['rev-parse', '--verify', '-q', `HEAD:${dir}`])).code === 0) return 'HEAD';
  const removed = (await runGit(repo, ['log', '-1', '--format=%H', '--', dir])).out.toString('utf8').trim();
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
    if (r.code === null || r.code === -1) throw new Error('Git couldn’t read that version. Try again in a minute.');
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

async function git(repo: string, args: string[], extraEnv: Record<string, string> = {}, input?: string) {
  const as = ['-c', 'user.name=Fenmyr', '-c', 'user.email=fenmyr@localhost'];
  const r = await runGit(repo, [...as, ...args], 30, extraEnv, input);
  if (r.code !== 0) throw new Error(r.err.toString('utf8').trim() || 'Git couldn’t save a snapshot.');
  return r.out.toString('utf8');
}

// The files a snapshot holds, from the repo's top. A git that fails or is stopped says nothing about them, and taking that
// for an empty snapshot would delete every file the prototype has.
async function heldBy(repo: string, commit: string, dir: string) {
  const r = await runGit(repo, ['ls-tree', '-r', '-z', '--name-only', commit, '--', dir]);
  if (r.code !== 0) throw new Error(r.err.toString('utf8').trim() || 'Git couldn’t read the snapshot.');
  return new Set(r.out.toString('utf8').split('\0').filter(Boolean));
}

// git changes no line ending of its own accord, whatever the person's settings say
const AS_THEY_ARE = ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false'];

// The folder as it is now, as a git tree. It goes through an index of its own, so nothing the person has staged is
// touched. `add` says which files count, and gives some of them other line endings, as the repo's attributes ask; each is
// then stored again byte for byte, so what is put back is what was there.
async function stage(repo: string, dir: string) {
  const own = { GIT_INDEX_FILE: path.join(os.tmpdir(), `fenmyr-index-${randomUUID()}`) };
  try {
    await git(repo, [...AS_THEY_ARE, 'add', '-A', '--', dir], own);
    const files = (await git(repo, ['ls-files', '-s', '-z'], own)).split('\0').flatMap(line => {
      const m = /^(100\d{3}) [0-9a-f]+ 0\t([^\n]+)$/.exec(line);
      return m?.[1] && m[2] ? [{ mode: m[1], file: m[2] }] : [];
    });
    if (files.length) {
      const names = files.map(f => `${f.file}\n`).join(''),
        ids = (await git(repo, ['hash-object', '-w', '--no-filters', '--stdin-paths'], {}, names)).trim().split('\n'),
        entries = files.map((f, i) => `${f.mode} ${ids[i]} 0\t${f.file}\0`).join('');
      await git(repo, ['update-index', '-z', '--index-info'], own, entries);
    }
    return (await git(repo, ['write-tree'], own)).trim();
  } finally {
    fs.rmSync(own.GIT_INDEX_FILE, { force: true });
  }
}

// Before every change Myra makes, the prototype's folder is saved on a hidden git ref, so the change can be undone.
export async function snapshot(root: string, dir: string) {
  const repo = await inRepo(root, dir);
  keepEndings(repo);
  const tree = await stage(repo, dir);
  const head = await runGit(repo, ['rev-parse', '--verify', '-q', 'HEAD']);
  const parent = head.code === 0 ? ['-p', head.out.toString('utf8').trim()] : [];
  const commit = (await git(repo, ['commit-tree', tree, ...parent, '-m', `Before Myra's change to ${dir}`])).trim();
  await git(repo, ['update-ref', `refs/fenmyr/snapshots/${path.basename(dir)}/${Date.now()}`, commit]);
  return commit;
}

// Every file in the folder that differs from a snapshot, with the lines it gained and lost. Without rename detection a
// renamed file is one removed and one added.
export async function filesSince(root: string, dir: string, commit: string): Promise<FileDiff[]> {
  const repo = await inRepo(root, dir),
    tree = await stage(repo, dir);
  const counted = async (...flags: string[]) => {
    const how = ['diff-tree', '-r', '--numstat', '--no-renames', ...flags, '-z', commit, tree, '--', dir];
    return (await git(repo, how)).split('\0').flatMap((entry): FileDiff[] => {
      const m = entry.match(/^(\d+|-)\t(\d+|-)\t([\s\S]+)$/);
      if (!m?.[1] || !m[2] || !m[3]?.startsWith(`${dir}/`)) return [];
      const file = m[3].slice(dir.length + 1);
      // git prints - for the counts of a file it takes for binary
      return m[1] === '-'
        ? [{ kind: 'binary', path: file }]
        : [{ kind: 'text', path: file, added: +m[1], removed: +m[2] }];
    });
  };
  // Without the lines whose only change is their ending, so one edit in a file with CRLF doesn't read as the whole file.
  // A file where nothing else changed isn't in that count, so it keeps the full one.
  const words = new Map((await counted('--ignore-cr-at-eol')).map(f => [f.path, f]));
  return (await counted()).map(f => words.get(f.path) ?? f);
}

const SNAPSHOT = /^[0-9a-f]{40,64}$/;

// The folder as a snapshot had it: files added since are removed, and the index is left alone. Only the files a
// snapshot would save now go back, so a file git ignores, such as a .env, is never touched, even one committed anyway.
export async function undo(root: string, dir: string, commit: string) {
  if (!SNAPSHOT.test(commit)) throw new HostError('bad-args', "That isn't a snapshot.");
  const repo = await inRepo(root, dir);
  const kept = await heldBy(repo, commit, dir);
  const seen = await git(repo, ['ls-tree', '-r', '-z', '--name-only', await stage(repo, dir), '--', dir]);
  for (const f of seen.split('\0').filter(Boolean)) if (!kept.has(f)) fs.rmSync(path.join(repo, f), { force: true });
  if (kept.size) {
    // overlay, because without it restore removes a file the index tracks and the snapshot lacks
    const r = await runGit(repo, [
      ...AS_THEY_ARE,
      'restore',
      `--source=${commit}`,
      '--worktree',
      '--overlay',
      '--',
      dir,
    ]);
    if (r.code !== 0) throw new Error(r.err.toString('utf8').trim() || 'Git couldn’t put the snapshot back.');
  }
  return true as const;
}

// Every file changed since a snapshot, except those in `keep`, put back as the snapshot had it: a file added since is
// removed, with the folders it leaves empty. Answers their paths inside the folder. One that can't go back fails the
// call and is named, so a change meant to be kept out never goes unsaid.
export async function putBackExcept(root: string, dir: string, commit: string, keep: readonly string[]) {
  if (!SNAPSHOT.test(commit)) throw new HostError('bad-args', "That isn't a snapshot.");
  const repo = await inRepo(root, dir),
    base = path.join(repo, dir),
    others = (await filesSince(root, dir, commit)).map(f => f.path).filter(p => !keep.includes(p));
  if (!others.length) return [];
  const had = await heldBy(repo, commit, dir);
  const cannot = (p: string) => new HostError('failed', `${p} couldn’t be put back.`);
  // the added files first, so one that stands where the snapshot had a folder is gone before what the folder held returns
  for (const p of others.filter(p => !had.has(`${dir}/${p}`))) {
    try {
      fs.rmSync(path.join(base, p), { force: true });
      for (let up = path.dirname(path.join(base, p)); up !== base && !fs.readdirSync(up).length; up = path.dirname(up))
        fs.rmdirSync(up);
    } catch {
      throw cannot(p);
    }
  }
  const back = others.filter(p => had.has(`${dir}/${p}`));
  if (back.length) {
    // literal, so a file named with * or [ is that file
    const r = await runGit(repo, [
      ...AS_THEY_ARE,
      '--literal-pathspecs',
      'restore',
      `--source=${commit}`,
      '--worktree',
      '--',
      ...back.map(p => `${dir}/${p}`),
    ]);
    if (r.code !== 0) throw cannot(back.join(', '));
  }
  return others;
}

// The files in `names` that a snapshot holds, as it had them, over what stands in their place now: a build's own version
// of its files, brought back after Fenmyr put parts of them back.
export async function keepBuild(root: string, dir: string, commit: string, names: readonly string[]) {
  if (!SNAPSHOT.test(commit)) throw new HostError('bad-args', "That isn't a snapshot.");
  const repo = await inRepo(root, dir);
  const had = await heldBy(repo, commit, dir);
  const back = names.map(n => `${dir}/${n}`).filter(p => had.has(p));
  if (!back.length) throw new Error('That version isn’t in this repo any more.');
  const r = await runGit(repo, [
    ...AS_THEY_ARE,
    '--literal-pathspecs',
    'restore',
    `--source=${commit}`,
    '--worktree',
    '--',
    ...back,
  ]);
  if (r.code !== 0) throw new Error(r.err.toString('utf8').trim() || 'Git couldn’t put the build back.');
  return true as const;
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

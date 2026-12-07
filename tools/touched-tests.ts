// Lists, and can run, every test that names a CSS class or id a change touches. A markup or CSS edit can break a test that
// never mentions the edit when the test finds an element by name: #665 moved the Settings tab strip's scrolling, and #690
// hid a row that tests/settingsFrame.ts measures as the first `.set-row`. So the names on the changed lines of web/*.html,
// web/*.css and src/web/**/*.ts (added and removed alike) are matched against the string literals in tests/. A name a
// tests/ helper mentions counts for every test that imports it. It is a name match, so `on` or `settings` list many
// tests; each line says which names matched, so you can see why. It can't see a class built from parts (`card ${type}`,
// a name on another line than its assignment) or a selector a test assembles from variables.
//   node tools/touched-tests.ts [ref]                          the tests naming a touched name since the merge base with ref
//                                                              (origin/main), uncommitted and new files included
//   node tools/touched-tests.ts --range a..b                   the same for the changes in a range of commits
//   node tools/touched-tests.ts --list                         bare test files, one per line, for scripts
//   node tools/touched-tests.ts --run [--lag ms] [--repeat n]  hand them to tools/run-tests.ts
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SOURCES = ['web', 'src/web'];

type Kind = 'css' | 'html' | 'ts';
type Comment = { open: boolean };
export type Hit = { names: string[]; via: Map<string, string[]> };

// web/themes.css is written by tools/themes-css.ts from a table, so a colour change shows in the table's file instead
function kindOf(file: string): Kind | null {
  if (/^web\/[^/]+\.html$/.test(file)) return 'html';
  if (/^web\/[^/]+\.css$/.test(file) && file !== 'web/themes.css') return 'css';
  if (/^src\/web\/.+\.ts$/.test(file)) return 'ts';
  return null;
}

// An interpolation hides what it holds, and a name next to one (`.tab-${n}`) is only part of a name, so it is dropped
const HOLE = '{}';
const hideInterpolations = (text: string) => text.replace(/\$\{[^}]*\}/g, HOLE);

function selectorNames(selector: string): string[] {
  const bare = hideInterpolations(selector).replace(/\[[^\]]*\]/g, ' ');
  return [...bare.matchAll(/[.#]([A-Za-z_][\w-]*)(?![\w-]|\{\})/g)].map(m => m[1] ?? '');
}

function attributes(text: string): { classes: string[]; ids: string[] } {
  const classes: string[] = [];
  const ids: string[] = [];
  for (const m of hideInterpolations(text).matchAll(/(?<![\w-])(class|id)\s*=\s*\\?(["'])(.*?)\\?\2/g))
    for (const token of (m[3] ?? '').split(/\s+/))
      if (/^[A-Za-z_][\w-]*$/.test(token)) (m[1] === 'id' ? ids : classes).push(token);
  return { classes, ids };
}

function attributeNames(text: string): string[] {
  const { classes, ids } = attributes(text);
  return [...classes, ...ids];
}

// The classes and ids that sit on one element, read from the tags in the markup lines given. A rule for `.set-tabs`
// reaches the element a test calls `#setTabs`, so a test that names the id is as touched as one that names the class.
export function partners(markup: readonly string[]): Map<string, Set<string>> {
  const linked = new Map<string, Set<string>>();
  const link = (a: string, b: string) => linked.set(a, (linked.get(a) ?? new Set<string>()).add(b));
  for (const line of markup)
    for (const [tag] of hideInterpolations(line).matchAll(/<[A-Za-z][^<>]*>/g)) {
      const { classes, ids } = attributes(tag);
      for (const c of classes)
        for (const id of ids) {
          link(c, id);
          link(id, c);
        }
    }
  return linked;
}

// The names only found on an element a changed name sits on, with the changed names that lead to each
export function sharedElement(
  changed: ReadonlySet<string>,
  onSameElement: ReadonlyMap<string, ReadonlySet<string>>,
): Map<string, string[]> {
  const reached = new Map<string, string[]>();
  for (const name of changed)
    for (const other of onSameElement.get(name) ?? [])
      if (!changed.has(other)) reached.set(other, [...(reached.get(other) ?? []), name]);
  return reached;
}

// Comment text names classes without touching any, so it is dropped. `open` carries a block comment over lines.
function withoutComments(line: string, kind: Kind, state: Comment): string {
  const [begin, end] = kind === 'html' ? ['<!--', '-->'] : ['/*', '*/'];
  const opener = kind === 'html' ? /<!--/ : /(?:^|[\s;{}()])\/\*/;
  let out = '';
  let rest = line;
  while (rest) {
    if (state.open) {
      const close = rest.indexOf(end);
      if (close < 0) return out;
      state.open = false;
      rest = rest.slice(close + end.length);
      continue;
    }
    const block = opener.exec(rest);
    const lineComment = kind === 'ts' ? /(?:^|\s)\/\//.exec(rest) : null;
    if (lineComment && (!block || lineComment.index < block.index)) return out + rest.slice(0, lineComment.index);
    if (!block) return out + rest;
    out += rest.slice(0, block.index);
    state.open = true;
    rest = rest.slice(block.index + block[0].lastIndexOf(begin) + begin.length);
  }
  return out;
}

function cssNames(code: string): string[] {
  let rest = code;
  if (/^\s*@/.test(rest)) {
    const brace = rest.indexOf('{');
    if (brace < 0) return [];
    rest = rest.slice(brace + 1);
  }
  const selectors = [...rest.matchAll(/([^{};]*)\{/g)].map(m => m[1] ?? '');
  // a selector list runs over lines that end in a comma; a value over lines does too, but starts with `property:`
  if (!/[;{}]/.test(rest) && /,\s*$/.test(rest) && !/^\s*[-\w]+\s*:\s/.test(rest)) selectors.push(rest);
  return selectors.flatMap(selectorNames);
}

function tsNames(code: string): string[] {
  const text = hideInterpolations(code);
  const out = attributeNames(text);
  const quoted = (re: RegExp, group: number) => [...text.matchAll(re)].map(m => m[group] ?? '');
  for (const args of quoted(/classList\s*\.\s*(?:add|remove|toggle|contains|replace)\s*\(([^)]*)\)/g, 1))
    for (const m of args.matchAll(/(["'`])([A-Za-z_][\w-]*)\1/g)) out.push(m[2] ?? '');
  out.push(...quoted(/(?<![\w$.])\$\(\s*(["'`])([\w-]+)\1\s*\)/g, 2));
  out.push(...quoted(/getElementById\s*\(\s*(["'`])([\w-]+)\1/g, 2));
  out.push(...quoted(/\w\.id\s*=\s*(["'`])([\w-]+)\1/g, 2));
  for (const classes of quoted(/className\s*[=:]\s*(["'`])([^"'`]*)\1/g, 2)) out.push(...classes.split(/\s+/));
  for (const selector of quoted(
    /(?:querySelectorAll|querySelector|closest|matches)\s*(?:<[^>()]*>)?\s*\(\s*(["'`])(.*?)\1/g,
    2,
  ))
    out.push(...selectorNames(selector));
  return out.filter(n => /^[A-Za-z_][\w-]*$/.test(n));
}

const namesOf = (code: string, kind: Kind) =>
  kind === 'css' ? cssNames(code) : kind === 'html' ? attributeNames(code) : tsNames(code);

// The class and id names on the changed lines of a unified diff, from the files that draw the app. The lines around a
// change are read too, only to know whether a changed line sits inside a comment.
export function namesIn(diff: string): Set<string> {
  const found = new Set<string>();
  let kind: Kind | null = null;
  let file = '';
  let before = 0;
  let after = 0;
  let oldSide: Comment = { open: false };
  let newSide: Comment = { open: false };
  for (const line of diff.split('\n')) {
    if (before > 0 || after > 0) {
      const sign = line[0];
      if (sign === '\\') continue;
      const removed = sign === '-';
      const added = sign === '+';
      if (!added) before--;
      if (!removed) after--;
      if (!kind) continue;
      const text = line.slice(1);
      const was = added ? '' : withoutComments(text, kind, oldSide);
      const now = removed ? '' : withoutComments(text, kind, newSide);
      if (removed) for (const n of namesOf(was, kind)) found.add(n);
      if (added) for (const n of namesOf(now, kind)) found.add(n);
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      before = Number(hunk[1] ?? 1);
      after = Number(hunk[2] ?? 1);
      oldSide = { open: false };
      newSide = { open: false };
    } else if (line.startsWith('--- ')) file = line.slice(4).replace(/^a\//, '');
    else if (line.startsWith('+++ ')) {
      const to = line.slice(4).replace(/^b\//, '');
      kind = kindOf(to === '/dev/null' ? file : to);
    }
  }
  return found;
}

const STRING = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;

// What a test names, in its string literals only: a string that is the name, a `.name` or `#name` in a selector, or the
// name in a class or id attribute. Code like `page.on(` is no selector, and a comment doesn't count.
function namedIn(source: string): Set<string> {
  const code = source.replace(/^\s*\/\*[\s\S]*?\*\//gm, ' ').replace(/(^|[^:\\'"`])\/\/.*$/gm, '$1');
  const found = new Set<string>();
  const read = (text: string, depth: number) => {
    for (const m of text.matchAll(STRING)) {
      const content = m[0].slice(1, -1);
      if (/^[A-Za-z_][\w-]*$/.test(content)) found.add(content);
      for (const n of [...selectorNames(content), ...attributeNames(content)]) found.add(n);
      if (depth < 2) read(content, depth + 1);
    }
  };
  read(code, 0);
  return found;
}

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.{1,2}\/[^"']+)\1/g;

function importedBy(file: string, files: Readonly<Record<string, string>>): string[] {
  const dir = path.posix.dirname(file);
  const wanted = [...(files[file] ?? '').matchAll(IMPORT)].map(m => path.posix.join(dir, m[2] ?? ''));
  return wanted.filter(f => f in files);
}

// Every file `test` imports, through the ones those import
function dependencies(test: string, files: Readonly<Record<string, string>>): string[] {
  const seen = new Set<string>([test]);
  const queue = [test];
  for (let file = queue.shift(); file !== undefined; file = queue.shift())
    for (const dep of importedBy(file, files))
      if (!seen.has(dep)) {
        seen.add(dep);
        queue.push(dep);
      }
  seen.delete(test);
  return [...seen].sort();
}

// `files` maps a repo-relative path under tests/ to its source. Only a file straight in tests/ is a test; the ones below it
// (support/, smoke/) count for each test that imports them, and say so in `via`.
export function testsNaming(names: ReadonlySet<string>, files: Readonly<Record<string, string>>): Map<string, Hit> {
  const named = new Map<string, string[]>();
  for (const [file, source] of Object.entries(files))
    named.set(file, [...namedIn(source)].filter(n => names.has(n)).sort());
  const hits = new Map<string, Hit>();
  for (const test of Object.keys(files).sort()) {
    if (!/^tests\/[^/]+\.ts$/.test(test)) continue;
    const via = new Map<string, string[]>();
    for (const dep of dependencies(test, files)) {
      const theirs = named.get(dep) ?? [];
      if (theirs.length) via.set(dep, theirs);
    }
    const own = named.get(test) ?? [];
    if (own.length || via.size) hits.set(test, { names: own, via });
  }
  return hits;
}

type Options = {
  ref: string;
  range: string | null;
  list: boolean;
  run: boolean;
  forward: string[];
};

function parseArgs(args: string[]): Options {
  const opts: Options = { ref: 'origin/main', range: null, list: false, run: false, forward: [] };
  const rest = [...args];
  let refGiven = false;
  const value = (flag: string) => {
    const v = rest.shift();
    if (v === undefined || v.startsWith('--')) throw new Error(`${flag} takes a value`);
    return v;
  };
  for (let arg = rest.shift(); arg !== undefined; arg = rest.shift()) {
    if (arg === '--list') opts.list = true;
    else if (arg === '--run') opts.run = true;
    else if (arg === '--range') opts.range = value(arg);
    else if (arg === '--lag' || arg === '--repeat') opts.forward.push(arg, value(arg));
    else if (arg.startsWith('--')) throw new Error(`unknown option ${arg}`);
    else if (refGiven) throw new Error(`one ref only, not ${arg} as well`);
    else {
      opts.ref = arg;
      refGiven = true;
    }
  }
  if (opts.list && opts.run) throw new Error('--list and --run are two ways to end; pick one');
  if (opts.forward.length && !opts.run) throw new Error('--lag and --repeat only go with --run');
  if (opts.range !== null && refGiven) throw new Error('--range names its own commits, so no ref as well');
  return opts;
}

function git(args: string[], okStatus: number[] = [0]): string {
  const r = spawnSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  if (r.error || !okStatus.includes(r.status ?? -1))
    throw new Error(`git ${args.join(' ')} failed: ${r.stderr.trim() || r.error?.message}`);
  return r.stdout;
}

const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/'];

// Against the merge base, `git diff` reads the working tree, so uncommitted edits count; a file git doesn't track yet is read as all added
function diffFor({ ref, range }: Options): string {
  if (range !== null) return git([...DIFF, range, '--', ...SOURCES]);
  const base = git(['merge-base', ref, 'HEAD']).trim();
  const fresh = git(['ls-files', '--others', '--exclude-standard', '--', ...SOURCES])
    .split('\n')
    .filter(f => kindOf(f));
  return [
    git([...DIFF, base, '--', ...SOURCES]),
    ...fresh.map(f => git([...DIFF, '--no-index', '--', '/dev/null', f], [1])),
  ].join('\n');
}

export function readTests(root = ROOT): Record<string, string> {
  const files: Record<string, string> = {};
  for (const rel of fs.readdirSync(path.join(root, 'tests'), { recursive: true, encoding: 'utf8' }))
    if (rel.endsWith('.ts'))
      files[`tests/${rel.split(path.sep).join('/')}`] = fs.readFileSync(path.join(root, 'tests', rel), 'utf8');
  return files;
}

// What run-tests.ts would run, so perf.ts and voice.ts, which it skips, are not listed
function runnable(): Set<string> {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'run-tests.ts'), '--list'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error(`run-tests.ts --list failed: ${r.stderr.trim()}`);
  return new Set(r.stdout.split('\n').filter(Boolean));
}

// The tags that carry a class, from the tree a range ends at, or from the working tree with files git doesn't track yet
function markupLines({ range }: Options): string[] {
  const end = range === null ? null : (range.split(/\.{2,3}/)[1] ?? '') || 'HEAD';
  const where = end === null ? ['--untracked'] : [end];
  return git(['grep', '-h', '-I', '-e', 'class=', ...where, '--', 'web/index.html', 'src/web'], [0, 1]).split('\n');
}

const plural = (n: number) => `${n} test${n === 1 ? '' : 's'} name${n === 1 ? 's' : ''}`;

function main(opts: Options) {
  const changed = namesIn(diffFor(opts));
  const reached = sharedElement(changed, partners(markupLines(opts)));
  const found = (n: string) => (reached.has(n) ? `${n} (same element as ${reached.get(n)?.join(', ')})` : n);
  const why = ({ names, via }: Hit) =>
    [names.map(found).join(', '), ...[...via].map(([file, ns]) => `via ${file}: ${ns.map(found).join(', ')}`)]
      .filter(Boolean)
      .join('; ');
  const can = runnable();
  const hits = [...testsNaming(new Set([...changed, ...reached.keys()]), readTests())].filter(([test]) =>
    can.has(test),
  );
  const tests = hits.map(([test]) => test);
  if (opts.list) {
    for (const t of tests) console.log(t);
    return;
  }
  if (!changed.size) console.log('No class or id name changed in web/ or src/web/.');
  else {
    for (const [test, hit] of hits) console.log(`${test}: ${why(hit)}`);
    console.log(
      `${plural(tests.length)} one of the ${changed.size} changed class and id names, or one on the same element.`,
    );
  }
  if (!opts.run || !tests.length) return;
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'run-tests.ts'), ...opts.forward, ...tests], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  process.exitCode = r.status ?? 1;
}

if (import.meta.main) main(parseArgs(process.argv.slice(2)));

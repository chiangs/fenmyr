// Picks the test files a branch's changes can break, so a pull request into a feature branch runs those and not all of
// them: run-tests.ts --affected <ref>. A test is picked when
//   - the file is the test itself, or something in its runtime import closure (the code map's graph, type-only imports
//     left out) changed. For a plain Node test the closure reaches src/ and tools/. An Electron test drives the built
//     app, so its closure counts only the tests/ files it reaches (helpers, fixtures) and the files it imports itself,
//     and not what a fixture happens to import on the way: the model and the board format sit in every fixture;
//   - it names a class or id on a line that changed in web/ or src/web/ (what tools/touched-tests.ts finds);
//   - one of its string literals, or one in a tests/ helper it imports, names a changed file by repo path or by a file
//     name no other file shares: a test that spawns a tool, reads a document or a stylesheet, or loads a fixture;
//   - a changed .ts file under src/ or tools/ is named after what the test is about: every word of its name is a word of the
//     test's file name or of its line in tools/code-map/descriptions.json (src/web/cards/kanban.ts picks tests/kanbanDrag.ts);
//   - a file under src/kit/process/ changed and it is an Electron test that makes a process prototype, which takes a copy
//     of the kit (src/host/protoKit.ts), so the test reaches the kit through the built app and no import shows it. Its
//     source or a tests/ helper it imports says so: `kind: 'process'`, the new prototype dialog's `data-v="process"`, or
//     `kit/process`, a helper reading the kit's own code for what the page should show. A `flow.json` alone says
//     nothing, since tests/support/prototype.ts, which screens prototypes use too, writes one for a process build.
// A change to a file in EVERYTHING picks every test instead. It can miss a test whose link to a change is none of these:
// a renderer or host edit that moves no class or id, sits in a file no test or description is named after, and is
// imported by no test (the pick says so in `unmatched`); an Electron test that relies on a module only through the
// built app, the process kit aside; a test that builds the path it reads from parts; and a change that reaches another through a name the
// graph doesn't hold, such as a window hook or a bridge operation. The branch's final pull request runs everything.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseDescriptions } from './code-map/descriptions.ts';
import { type RawGraph, readGraph } from './code-map/graph.ts';
import { namesIn, partners, readTests, sharedElement, testsNaming } from './touched-tests.ts';

// A change here can break any Electron test, so the whole suite runs, and says why.
export const EVERYTHING: Readonly<Record<string, string>> = {
  'tests/support/launch.ts': 'every Electron test starts the app through it',
  'src/web/main.ts': 'it starts every renderer module, in a fixed order',
  'src/host/main.ts': 'the host starts here and joins every bridge operation',
  'src/host/preload.ts': 'it gives every page its bridge',
  'src/web/bridge.ts': 'every call from the renderer to the host goes through it',
  'src/shared/ops.ts': 'it is the bridge contract',
  'web/index.html': 'every test loads this page',
  'web/style.css': 'it styles every card, bar and panel',
  'package.json': 'its scripts and dependencies build and run the app',
  'package-lock.json': 'the dependencies every test runs on',
  'tools/build.ts': 'it makes the bundles every Electron test runs',
};

// File names that say nothing about what a file is for
const GENERIC = new Set(
  'index main types type util utils state model models paths style app core ui kit data shared handlers bridge ops globals constants helpers testhooks hostops hostcall'.split(
    ' ',
  ),
);

// What a process prototype runs, copied into each one as it is made
const PROCESS_KIT = 'src/kit/process/';
// A test, or a tests/ helper it imports, that makes a process prototype or reads the kit for what its page should show
const MAKES_PROCESS = /\bkind: ?['"]process['"]|data-v="process"|\bkit\/process\//;

// Words nearly every test description uses, so a file name made of them says nothing: run-tests, idle-check
const COMMON = new Set(['test', 'tests', 'run', 'runs', 'check', 'checks']);

export type Picks =
  | { kind: 'all'; file: string; why: string }
  | {
      kind: 'some';
      /** each picked test with what linked it to the change, in order of test name */
      reasons: Map<string, string[]>;
      /** changed files no test is linked to by any rule, so a change there runs nothing for them */
      unmatched: string[];
    };

export type Facts = {
  /** the runnable test files, such as tests/kanban.ts */
  tests: readonly string[];
  graph: Pick<RawGraph, 'edges' | 'external'>;
  /** the text of every file under tests/, by repo path */
  sources: Readonly<Record<string, string>>;
  /** every tracked file, to tell a file name only one file has */
  tracked: readonly string[];
  /** what each file is for, by repo path */
  descriptions: Readonly<Record<string, string>>;
  /** the unified diff of web/ and src/web/ since the merge base */
  diff: string;
  /** the lines of web/index.html and src/web/ that hold a class= attribute */
  markup: readonly string[];
  /** add every test that starts no Electron window, as a branch's quick check wants them all */
  withNode: boolean;
};

const STRING = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
const stringsIn = (source: string) => [...source.matchAll(STRING)].map(m => m[0].slice(1, -1)).join('\n');

const baseName = (file: string) => file.slice(file.lastIndexOf('/') + 1);
const stemOf = (file: string) => baseName(file).replace(/\.[^.]+$/, '');
// `selectionBars` and `selection-bar` both read selection bar; a plural reads as its singular
const wordsOf = (text: string) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(w => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w));

// What a test imports at run time, through the files those import
function closureOf(test: string, out: ReadonlyMap<string, readonly string[]>): Set<string> {
  const seen = new Set([test]);
  const queue = [test];
  for (let file = queue.shift(); file !== undefined; file = queue.shift())
    for (const dep of out.get(file) ?? [])
      if (!seen.has(dep)) {
        seen.add(dep);
        queue.push(dep);
      }
  return seen;
}

export function pick(changedAll: readonly string[], facts: Facts): Picks {
  const everything = changedAll.find(f => f in EVERYTHING);
  if (everything !== undefined) return { kind: 'all', file: everything, why: EVERYTHING[everything] ?? '' };
  const changed = [...changedAll];
  const reasons = new Map<string, string[]>();
  const linked = new Set<string>();
  const add = (test: string, reason: string, file?: string) => {
    const list = reasons.get(test) ?? [];
    if (!list.includes(reason)) reasons.set(test, [...list, reason]);
    if (file !== undefined) linked.add(file);
  };

  const out = new Map<string, string[]>();
  for (const e of facts.graph.edges) if (!e.typeOnly) out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  const windowFiles = facts.graph.external.get('playwright') ?? new Set<string>();
  const closures = new Map(facts.tests.map(t => [t, closureOf(t, out)]));
  const kit = changed.filter(f => f.startsWith(PROCESS_KIT));

  for (const [test, closure] of closures) {
    const opensWindow = [...closure].some(f => windowFiles.has(f));
    const imported = new Set(out.get(test));
    for (const file of changed) {
      if (file === test) add(test, 'the test changed', file);
      else if (closure.has(file) && (!opensWindow || file.startsWith('tests/') || imported.has(file)))
        add(test, `imports ${file}`, file);
    }
    if (opensWindow && kit.length && [...closure].some(f => MAKES_PROCESS.test(facts.sources[f] ?? '')))
      for (const file of kit) add(test, 'runs a process prototype, whose kit changed', file);
    if (facts.withNode && !opensWindow) add(test, 'starts no window');
  }

  // the class and id names on each changed line, file by file so a name can say where it came from
  const byFile = new Map<string, Set<string>>();
  for (const section of facts.diff.split(/^(?=diff --git )/m)) {
    const file = /^diff --git a\/(\S+)/.exec(section)?.[1];
    if (file) byFile.set(file, namesIn(section));
  }
  const names = new Set([...byFile.values()].flatMap(n => [...n]));
  const reached = sharedElement(names, partners(facts.markup));
  const hits = testsNaming(new Set([...names, ...reached.keys()]), facts.sources);
  for (const test of facts.tests) {
    const hit = hits.get(test);
    if (!hit) continue;
    const matched = new Set([...hit.names, ...[...hit.via.values()].flat()]);
    for (const [file, fileNames] of byFile) {
      const mine = [...matched].filter(n => fileNames.has(n) || (reached.get(n) ?? []).some(c => fileNames.has(c)));
      if (mine.length) add(test, `names ${mine.slice(0, 3).join(', ')} (changed in ${file})`, file);
    }
  }

  // a name a test spells out, in its own strings or in a helper it imports
  const stringsOfFile = new Map(Object.entries(facts.sources).map(([f, s]) => [f, stringsIn(s)]));
  const spelled = new Map(
    facts.tests.map(t => [
      t,
      [...(closures.get(t) ?? [])].map(f => (f.startsWith('tests/') ? (stringsOfFile.get(f) ?? '') : '')).join('\n'),
    ]),
  );
  const shared = new Map<string, number>();
  for (const f of facts.tracked) shared.set(baseName(f), (shared.get(baseName(f)) ?? 0) + 1);
  for (const file of changed) {
    const needles = [file, ...(shared.get(baseName(file)) === 1 ? [baseName(file)] : [])];
    for (const test of facts.tests)
      if (test !== file && needles.some(n => spelled.get(test)?.includes(n))) add(test, `names ${file}`, file);
  }

  // a changed file under src/ or tools/ named after what a test is about
  const bag = new Map(
    facts.tests.map(t => [
      t,
      { name: new Set(wordsOf(stemOf(t))), text: new Set(wordsOf(facts.descriptions[t] ?? '')) },
    ]),
  );
  for (const file of changed.filter(f => /^(src|tools)\/.*\.ts$/.test(f) && !GENERIC.has(stemOf(f).toLowerCase()))) {
    const stem = wordsOf(stemOf(file)).filter(w => !COMMON.has(w));
    if (!stem.length) continue;
    // a short name, like git, is too common a word to look for in prose
    const prose = stemOf(file).length >= 4;
    for (const [test, { name, text }] of bag)
      if (stem.every(w => name.has(w) || (prose && text.has(w)))) add(test, `is about ${stemOf(file)} (${file})`, file);
  }

  const sorted = new Map([...reasons].sort(([a], [b]) => a.localeCompare(b)));
  return { kind: 'some', reasons: sorted, unmatched: changed.filter(f => !linked.has(f)).sort() };
}

function git(root: string, args: string[], ok: number[] = [0], failure = `git ${args.join(' ')} failed`): string {
  const r = spawnSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  if (r.error || !ok.includes(r.status ?? -1)) throw new Error(`${failure}: ${r.stderr.trim() || r.error?.message}`);
  return r.stdout;
}

const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/'];

const NOTHING: Omit<Facts, 'tests' | 'withNode'> = {
  graph: { edges: [], external: new Map() },
  sources: {},
  tracked: [],
  descriptions: {},
  diff: '',
  markup: [],
};

const lines = (text: string) => text.split('\n').filter(Boolean);

// Three dots, as --changed reads them: what this branch changed since it left `ref`, renamed and copied files included.
// A deleted file has nothing left to run, and whatever imported it changed too.
export function affectedSince(root: string, ref: string, tests: readonly string[], withNode: boolean): Picks {
  const range = `${ref}...HEAD`;
  const changed = lines(
    git(root, ['diff', '--name-only', '--diff-filter=AMRC', range, '--'], [0], `git diff against ${ref} failed`),
  );
  const everything = changed.find(f => f in EVERYTHING);
  if (everything !== undefined) return pick(changed, { ...NOTHING, tests, withNode });
  if (!changed.length && !withNode) return { kind: 'some', reasons: new Map(), unmatched: [] };
  const described = path.join(root, 'tools/code-map/descriptions.json');
  return pick(changed, {
    tests,
    graph: readGraph(root),
    sources: readTests(root),
    tracked: lines(git(root, ['ls-files'])),
    descriptions: fs.existsSync(described)
      ? parseDescriptions(JSON.parse(fs.readFileSync(described, 'utf8'))).files
      : {},
    diff: git(root, [...DIFF, range, '--', 'web', 'src/web']),
    markup: lines(git(root, ['grep', '-h', '-I', '-e', 'class=', 'HEAD', '--', 'web/index.html', 'src/web'], [0, 1])),
    withNode,
  });
}

// "A tooltip is `data-tip`" (CLAUDE.md). A `title` attribute, an SVG `<title>`, `setAttribute('title', …)` and an
// element's `title` property all draw the browser's own tooltip after a long wait, so none belongs in web/index.html
// or src/web. tools/tip-allowed.json counts the places still to move in each file: a file with more than its count
// fails, naming each hit, and one with fewer is stale, so a count only falls. An iframe's title is its name and stays.
//   node tools/tip-check.ts                 checks the tree against the counts
//   node tools/tip-check.ts --write         lowers the counts to what is there (never raises one or adds a file)
//   node tools/tip-check.ts --list <prefix> prints every hit under a path, as file:line  what

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { domTitleHits, type FileHit, textHits } from './tipScan.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const ALLOWED = 'tools/tip-allowed.json';
const PAGE = 'web/index.html';
const WEB_CONFIG = path.join(ROOT, 'src/web/tsconfig.json');

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// tools/tip-allowed.json, parsed where it enters: { "<file>": <count> }
function readAllowed(): Map<string, number> {
  if (!fs.existsSync(path.join(ROOT, ALLOWED))) return new Map();
  const raw: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, ALLOWED), 'utf8'));
  if (!isRecord(raw)) throw new Error(`${ALLOWED} holds { "<file>": <count> }`);
  return new Map(
    Object.entries(raw).map(([file, n]) => {
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 1)
        throw new Error(`${ALLOWED}: ${file} needs a whole count above 0 (a file with none is left out)`);
      return [file, n];
    }),
  );
}

function webScripts(): string[] {
  return execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src/web'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(f => f.endsWith('.ts') && fs.existsSync(path.join(ROOT, f)));
}

function webProgram(): ts.Program {
  const config = ts.readConfigFile(WEB_CONFIG, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, path.dirname(WEB_CONFIG));
  return ts.createProgram({ rootNames: parsed.fileNames, options: { ...parsed.options, noEmit: true } });
}

function findHits(): FileHit[] {
  const scripts = webScripts();
  const texts = [PAGE, ...scripts].flatMap(file =>
    textHits(file, fs.readFileSync(path.join(ROOT, file), 'utf8')).map(h => ({ file, ...h })),
  );
  const absolute = scripts.map(f => path.join(ROOT, f));
  const dom = domTitleHits(webProgram(), absolute).map(h => ({ ...h, file: path.relative(ROOT, h.file) }));
  return [...texts, ...dom].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

const show = (h: FileHit) => `${h.file}:${h.line}  ${h.what}`;
const args = process.argv.slice(2);
const listAt = args.indexOf('--list');

if (listAt >= 0) {
  const prefix = args[listAt + 1];
  if (prefix === undefined) throw new Error('--list needs a path prefix, such as src/web/cards');
  for (const h of findHits().filter(x => x.file.startsWith(prefix))) console.log(show(h));
  process.exit(0);
}

const hits = findHits();
const counts = new Map<string, number>();
for (const h of hits) counts.set(h.file, (counts.get(h.file) ?? 0) + 1);
const allowed = readAllowed();
const files = [...new Set([...counts.keys(), ...allowed.keys()])].sort();

if (args.includes('--write')) {
  const first = !fs.existsSync(path.join(ROOT, ALLOWED));
  const raised = first ? [] : files.filter(f => (counts.get(f) ?? 0) > (allowed.get(f) ?? 0));
  if (raised.length) {
    for (const f of raised)
      console.error(
        `${f}: ${counts.get(f)} title tooltips, above the ${allowed.get(f) ?? 0} in ${ALLOWED}. ` +
          'Use data-tip, or run --list to see them; --write never raises a count or adds a file.',
      );
    process.exit(1);
  }
  const next = Object.fromEntries(files.filter(f => counts.has(f)).map(f => [f, counts.get(f)]));
  fs.writeFileSync(path.join(ROOT, ALLOWED), `${JSON.stringify(next, null, 2)}\n`);
  console.log(`tip check: wrote ${Object.keys(next).length} files, ${hits.length} title tooltips left to move`);
  process.exit(0);
}

const lines: string[] = [];
for (const file of files) {
  const found = counts.get(file) ?? 0;
  const limit = allowed.get(file) ?? 0;
  if (found > limit) {
    lines.push(
      `${file}: ${found} title tooltips, ${limit} allowed. A tooltip is data-tip, never a title, an SVG <title> or .title:`,
      ...hits.filter(h => h.file === file).map(h => `  ${show(h)}`),
    );
  } else if (found < limit) {
    lines.push(
      found === 0
        ? `stale: remove ${file} from ${ALLOWED}, it has no title tooltips left`
        : `stale: lower ${file} to ${found} in ${ALLOWED} (node tools/tip-check.ts --write)`,
    );
  }
}

if (lines.length) {
  console.error(lines.join('\n'));
  console.error('\nA tooltip is data-tip (CLAUDE.md). An iframe title is its name and stays.');
  process.exit(1);
}
console.log(`tip check: ${hits.length} title tooltips left to move, in ${counts.size} files, none beyond ${ALLOWED}`);

// "A tooltip is `data-tip`" (CLAUDE.md). A `title` attribute, an SVG `<title>`, `setAttribute('title', …)` and an
// element's `title` property all draw the browser's own tooltip after a long wait, so none belongs in web/index.html
// or src/web, and each one found fails with its file and line. An iframe's title is its name and stays.
//   node tools/tip-check.ts                 checks the tree
//   node tools/tip-check.ts --list <prefix> prints every hit under a path, as file:line  what

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { domTitleHits, type FileHit, textHits } from './tipScan.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const PAGE = 'web/index.html';
const WEB_CONFIG = path.join(ROOT, 'src/web/tsconfig.json');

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
if (hits.length) {
  console.error(
    `${hits.length} title tooltips. A tooltip is data-tip, never a title, an SVG <title> or .title (CLAUDE.md):`,
  );
  for (const h of hits) console.error(`  ${show(h)}`);
  console.error('An iframe title is its name and stays.');
  process.exit(1);
}
console.log('tip check: no title tooltips');

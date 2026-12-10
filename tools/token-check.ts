// "Colours come from variables" (CLAUDE.md, DESIGN.md's Colour roles). Fails on a custom property that web/themes.css or
// web/style.css defines and nothing reads, and on a `var(--name)` of a name nothing defines, unless the `var()` has a
// fallback or the name is set from script. Each failure names the file and line. What it finds is in tools/token-sources.ts.
// A token read only through a name built at run time, or kept on purpose, is in ALLOWED with the reason, and a name in it
// that nothing defines fails too, so the list stays true.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PASTELS } from '../src/web/settings/cardFills.ts';
import { type Allowed, judgeTokens, type Source } from './token-sources.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

const SHAPE_FILLS = ['gray', 'pink', 'butter', 'mint', 'sky', 'lilac', 'peach', 'ink'];
const CARD_KEYS = Object.keys(PASTELS);

const ALLOWED: Allowed[] = [
  {
    prefix: '--card-',
    names: CARD_KEYS.map(k => `--card-${k}`),
    reason:
      'a card colour is painted as var(--card-<key>) by canvas/render.ts and selbar/colours.ts, for the key the board stores',
  },
  {
    prefix: '--k-',
    names: CARD_KEYS.filter(k => k !== 'white').map(k => `--k-${k}`),
    reason:
      "a kanban column's dot and a board's tint are var(--k-<key>) in library/tree.ts, for the key the board stores",
  },
  {
    prefix: '--sh-',
    names: SHAPE_FILLS.map(k => `--sh-${k}`),
    reason: 'a shape is filled with var(--sh-<fill>) by cards/shapes.ts and selbar/fill.ts, for each key of SHAPE_FILL',
  },
  {
    names: ['--border-strong', '--warn', '--on-status'],
    reason:
      'core tokens every theme sets and src/web/settings/themeChecks.ts measures, which no rule reads yet; #632 R5 left them for a decision, because deleting one means changing the theme tables, the tests and DESIGN.md',
  },
];

// the tables web/themes.css is written from: their keys are tokens, and what they read is in the file they write
const TABLES = ['src/web/settings/derived.ts', 'src/web/settings/derivedModes.ts', 'src/web/settings/themeVars.ts'];

const tracked = (...paths: string[]) =>
  execFileSync('git', ['ls-files', '-co', '--exclude-standard', ...paths], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(f => f && fs.existsSync(path.join(ROOT, f)));
const read = (file: string): Source => ({ file, text: fs.readFileSync(path.join(ROOT, file), 'utf8') });

const styles = tracked('web').filter(f => /^web\/[^/]+\.css$/.test(f));
const scripts = tracked('src').filter(f => f.endsWith('.ts') && !TABLES.includes(f));
const verdict = judgeTokens(
  { styles: styles.map(read), pages: [read('web/index.html')], scripts: scripts.map(read), tables: TABLES.map(read) },
  ALLOWED,
);

if (verdict.problems.length) {
  console.error(verdict.problems.map(p => `${p.file}${p.line ? `:${p.line}` : ''}: ${p.what}`).join('\n'));
  console.error(
    '\nEvery colour token is read by something (CLAUDE.md, "Colours come from variables"). Delete a token nothing reads, ' +
      'define one a var() needs, or give the var() a fallback.',
  );
  process.exit(1);
}
console.log(`token check: ${verdict.defined} tokens defined, ${verdict.read} read, none dead or undefined`);

// Counts what the codebase is paying down and fails when any count goes up:
// files that skip type checking, `any`, `as` casts, files over the line limit, logic inside markup templates,
// raw colours in the stylesheet that should come from a variable, `body.dark` rules, which a theme's token set
// should make unnecessary: a token that is one colour in light and another in dark replaces the pair of rules, and
// sliders made by hand: every slider is one sliderHtml() from src/web/ui/slider.ts, and every segmented choice one
// segHtml() from src/web/ui/seg.ts. Tests are
// also counted for fixed sleeps (tools/sleeps.ts), which should wait on the page's state instead, for a marker that
// excuses a sleep without saying why, and for an async predicate given to waitForFunction (tools/asyncWaits.ts), which
// Playwright doesn't await, so the wait ends at once. Motion in the renderer is counted too (tools/jsMotion.ts): CSS is
// the default, and a loop in script says why on the line above it. So are the errors that src/ swallows
// (tools/silentCatches.ts): an empty catch or a promise handler that does nothing says why on the line above it.
// Lines over 120 characters in src/ and tools/ are counted (tools/longLines.ts), so a file meets the line limit by
// being split, not squeezed.
// Import cycles are counted as the source files that sit in one (tools/code-map: a group of files that reach each other
// through runtime imports, `import type` left out). A file in a cycle can't be imported, tested or moved on its own.
// Lower the budget after paying some down: node tools/budget.ts --write
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { findAsyncWaits } from './asyncWaits.ts';
import { readGraph } from './code-map/graph.ts';
import { cyclesOf } from './code-map/model.ts';
import { findJsMotion, MARKER as MOTION_MARKER } from './jsMotion.ts';
import { findLongLines, LINE_WIDTH } from './longLines.ts';
import { MARKER as CATCH_MARKER, findSilentCatches } from './silentCatches.ts';
import { findSleeps, MARKER } from './sleeps.ts';

const KINDS = [
  'uncheckedFiles',
  'anys',
  'casts',
  'longFiles',
  'longLines',
  'markupLogic',
  'rawColours',
  'darkRules',
  'sliders',
  'segs',
  'fixedSleeps',
  'unexplainedSleeps',
  'asyncWaits',
  'jsMotion',
  'silentCatches',
  'unexplainedCatches',
  'importCycles',
] as const;
type Kind = (typeof KINDS)[number];
type Counts = Record<Kind, number>;
type Finding = { file: string; line: number; kind: Kind };

const ROOT = path.resolve(import.meta.dirname, '..');
const BUDGET = path.join(ROOT, 'tools', 'budget.json');
const MAX_LINES = 400;
// a test is read from top to bottom, so it can be longer than a module and still be followed
const MAX_TEST_LINES = 500;
// Myra's prompts are text for a model; their <angle> words are not markup
const NOT_MARKUP = new Set(['src/host/prompts.ts', 'src/host/buildPrompt.ts', 'src/host/processPrompt.ts']);
const MARKUP = /<\/?[a-zA-Z][\w-]*[\s>/]|<!doctype/i;
// A slider is made with sliderHtml(), and the React prototypes' copy is written by protoSlider.ts. Any other place that
// writes type="range" or role="slider" (quoted either way, or bare) is a second slider. A match inside square brackets
// is a CSS attribute selector (:not([type=range])) that reads sliders, so it is not counted. Only strings and templates
// are looked at, so a comment that names the attribute is free.
const SLIDER_HOMES = new Set(['src/web/ui/slider.ts', 'src/host/protoSlider.ts']);
const SLIDER_ATTR = /(?<!\[[^\]\n]*)\b(?:type|role)\s*=\s*(["']?)(?:range|slider)\1(?![\w-])/g;
// A segmented control is made with segHtml(), and the React prototypes' copy is written by protoSeg.ts. Any other string
// or template in src/ that gives an element the class `seg`, or names the old doc menu's `dp-seg`, is a second one. A
// class such as `seg-ink` or `set-tabs` is not the token `seg`.
const SEG_HOMES = new Set(['src/web/ui/seg.ts', 'src/host/protoSeg.ts']);
const SEG_ATTR = /\bclass\s*=\s*["']?[^"'>]*?(?<![\w-])seg(?![\w-])|(?<![\w-])dp-seg(?![\w-])/g;
const PAGES = ['web/index.html'];

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src', 'tests', 'tools'], {
  cwd: ROOT,
  encoding: 'utf8',
})
  .split('\n')
  .filter(f => f.endsWith('.ts') && !f.startsWith('tools/editor/') && fs.existsSync(path.join(ROOT, f)));

// a plain value: a name, or a chain of property reads off one
const isPlainValue = (e: ts.Expression): boolean =>
  ts.isIdentifier(e) || (ts.isPropertyAccessExpression(e) && isPlainValue(e.expression));

function inspect(file: string): Finding[] {
  const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const found: Finding[] = [];
  const sliderScope = file.startsWith('src/') && !SLIDER_HOMES.has(file),
    segScope = file.startsWith('src/') && !SEG_HOMES.has(file);
  const add = (node: ts.Node, kind: Kind) =>
    found.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, kind });
  if (/^\s*\/\/\s*@ts-nocheck/m.test(source)) found.push({ file, line: 1, kind: 'uncheckedFiles' });
  const lines = source.split('\n').length;
  const most = file.startsWith('tests/') ? MAX_TEST_LINES : MAX_LINES;
  if (lines > most) found.push({ file, line: lines, kind: 'longFiles' });
  if (file.startsWith('src/') || file.startsWith('tools/'))
    for (const line of findLongLines(sf, NOT_MARKUP.has(file))) found.push({ file, line, kind: 'longLines' });
  const visit = (node: ts.Node) => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) add(node, 'anys');
    if ((ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) && !ts.isConstTypeReference(node.type))
      add(node, 'casts');
    if (ts.isTemplateExpression(node)) {
      const text = [node.head.text, ...node.templateSpans.map(s => s.literal.text)].join('');
      if (!NOT_MARKUP.has(file) && MARKUP.test(text))
        for (const span of node.templateSpans) if (!isPlainValue(span.expression)) add(span.expression, 'markupLogic');
    }
    if (
      sliderScope &&
      (ts.isStringLiteralLike(node) || ts.isTemplateMiddleOrTemplateTail(node) || ts.isTemplateHead(node))
    )
      for (const m of node.text.matchAll(SLIDER_ATTR)) {
        const inside = node.text.slice(0, m.index).split('\n').length - 1;
        found.push({
          file,
          line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 + inside,
          kind: 'sliders',
        });
      }
    if (
      segScope &&
      (ts.isStringLiteralLike(node) || ts.isTemplateMiddleOrTemplateTail(node) || ts.isTemplateHead(node))
    )
      for (const m of node.text.matchAll(SEG_ATTR)) {
        const inside = node.text.slice(0, m.index).split('\n').length - 1;
        found.push({
          file,
          line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 + inside,
          kind: 'segs',
        });
      }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (file.startsWith('tests/')) {
    const { sleeps, bareMarkers } = findSleeps(sf);
    for (const s of sleeps) found.push({ file, line: s.line, kind: 'fixedSleeps' });
    for (const line of bareMarkers) found.push({ file, line, kind: 'unexplainedSleeps' });
    for (const line of findAsyncWaits(sf)) found.push({ file, line, kind: 'asyncWaits' });
  }
  if (file.startsWith('src/web/'))
    for (const line of findJsMotion(source)) found.push({ file, line, kind: 'jsMotion' });
  if (file.startsWith('src/')) {
    const { silent, bareMarkers } = findSilentCatches(sf);
    for (const line of silent) found.push({ file, line, kind: 'silentCatches' });
    for (const line of bareMarkers) found.push({ file, line, kind: 'unexplainedCatches' });
  }
  return found;
}

// A colour is defined once, as a custom property (--ink: #3b342d), and used through var(). A hex, rgb() or hsl() value
// written straight into any other property is raw. Comments are blanked first, keeping their newlines for line numbers.
const STYLESHEETS = ['web/style.css'];
const RAW_COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|hsl)a?\(\s*[\d.]/g;
function rawColours(file: string): Finding[] {
  const css = fs
    .readFileSync(path.join(ROOT, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' '));
  const found: Finding[] = [];
  // only inside a rule's braces: a selector like [style*="color: #302c26"] matches a literal in the page, and has to stay
  for (const block of css.matchAll(/\{([^{}]*)\}/g))
    for (const d of (block[1] ?? '').matchAll(/([^;:]+):([^;]*)/g)) {
      if (d[1]?.trim().startsWith('--')) continue;
      const line = css.slice(0, (block.index ?? 0) + 1 + (d.index ?? 0)).split('\n').length,
        n = (d[2] ?? '').match(RAW_COLOUR)?.length ?? 0;
      found.push(...Array.from({ length: n }, () => ({ file, line, kind: 'rawColours' as const })));
    }
  return found;
}

// a selector that starts from `body.dark`: it is a second rule for something the light rule already styles
function darkRules(file: string): Finding[] {
  const css = fs
    .readFileSync(path.join(ROOT, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' '))
    .replace(/\{[^{}]*\}/g, m => `{${m.replace(/[^\n]/g, '')}}`);
  return Array.from(css.matchAll(/body\.dark(?![\w-])/g), m => ({
    file,
    line: css.slice(0, m.index).split('\n').length,
    kind: 'darkRules' as const,
  }));
}

// the page's own markup, with its comments blanked and their newlines kept
function pageSliders(file: string): Finding[] {
  const html = fs
    .readFileSync(path.join(ROOT, file), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, c => c.replace(/[^\n]/g, ' '));
  return Array.from(html.matchAll(SLIDER_ATTR), m => ({
    file,
    line: html.slice(0, m.index).split('\n').length,
    kind: 'sliders' as const,
  }));
}

// Each file in a cycle is one finding, at the cycle's place in the list (1 is the largest), so the over-budget report
// can show which cycle grew.
const graph = readGraph(ROOT);
const cycles = cyclesOf(
  graph.files.map(f => f.path),
  graph.edges,
);
const cycleFindings: Finding[] = cycles.flatMap((group, i) =>
  group.map(file => ({ file, line: i + 1, kind: 'importCycles' as const })),
);

const findings = [
  ...files.flatMap(inspect),
  ...cycleFindings,
  ...STYLESHEETS.flatMap(rawColours),
  ...STYLESHEETS.flatMap(darkRules),
  ...PAGES.flatMap(pageSliders),
];
const counts: Counts = {
  uncheckedFiles: 0,
  anys: 0,
  casts: 0,
  longFiles: 0,
  longLines: 0,
  markupLogic: 0,
  rawColours: 0,
  darkRules: 0,
  sliders: 0,
  segs: 0,
  fixedSleeps: 0,
  unexplainedSleeps: 0,
  asyncWaits: 0,
  jsMotion: 0,
  silentCatches: 0,
  unexplainedCatches: 0,
  importCycles: 0,
};
for (const f of findings) counts[f.kind]++;
const raw: unknown = fs.existsSync(BUDGET) ? JSON.parse(fs.readFileSync(BUDGET, 'utf8')) : {};
const saved = (k: Kind) => {
  const v = typeof raw === 'object' && raw !== null && k in raw ? Reflect.get(raw, k) : undefined;
  return typeof v === 'number' ? v : counts[k];
};
const budget: Counts = {
  uncheckedFiles: saved('uncheckedFiles'),
  anys: saved('anys'),
  casts: saved('casts'),
  longFiles: saved('longFiles'),
  longLines: saved('longLines'),
  markupLogic: saved('markupLogic'),
  rawColours: saved('rawColours'),
  darkRules: saved('darkRules'),
  sliders: saved('sliders'),
  segs: saved('segs'),
  fixedSleeps: saved('fixedSleeps'),
  unexplainedSleeps: saved('unexplainedSleeps'),
  asyncWaits: saved('asyncWaits'),
  jsMotion: saved('jsMotion'),
  silentCatches: saved('silentCatches'),
  unexplainedCatches: saved('unexplainedCatches'),
  importCycles: saved('importCycles'),
};
const keys = KINDS;

if (process.argv.includes('--write')) {
  const lowered = Object.fromEntries(keys.map(k => [k, Math.min(counts[k], budget[k])]));
  fs.writeFileSync(BUDGET, `${JSON.stringify(lowered, null, 2)}\n`);
  console.log('budget written', lowered);
  process.exit(0);
}
const over = keys.filter(k => counts[k] > budget[k]);
const under = keys.filter(k => counts[k] < budget[k]);
for (const k of keys) console.log(`${k.padEnd(19)} ${String(counts[k]).padStart(5)} / ${budget[k]}`);
// a new sleep or long line is one among hundreds of old ones, so list the ones in the files this branch touches
function touchedFiles(): Set<string> {
  const git = (...args: string[]) => {
    try {
      return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(
        '\n',
      );
    } catch {
      return [];
    }
  };
  return new Set([
    ...git('diff', '--name-only', 'HEAD'),
    ...git('ls-files', '-o', '--exclude-standard'),
    ...git('diff', '--name-only', 'origin/main...HEAD'),
  ]);
}
const MANY: Kind[] = ['fixedSleeps', 'longLines'];
const touched = over.some(k => MANY.includes(k) || k === 'importCycles') ? touchedFiles() : new Set<string>();
for (const k of over) {
  if (k === 'importCycles') {
    // a cycle of hundreds is listed by the files this branch changed in it, which is where a new import closed it
    for (const [i, group] of cycles.slice(0, 5).entries()) {
      const mine = group.filter(f => touched.has(f));
      const shown = (mine.length ? mine : group).slice(0, 12);
      const more = group.length > shown.length ? ` and ${group.length - shown.length} more` : '';
      const which = mine.length ? 'changed here' : 'among them';
      console.log(`  importCycles: cycle ${i + 1}, ${group.length} files; ${which}: ${shown.join(', ')}${more}`);
    }
    continue;
  }
  const all = findings.filter(x => x.kind === k);
  const mine = MANY.includes(k) ? all.filter(x => touched.has(x.file)) : [];
  for (const f of mine.length ? mine : all) console.log(`  ${k}: ${f.file}:${f.line}`);
}
if (under.length) console.log(`Paid down ${under.join(', ')}: run node tools/budget.ts --write to lower the budget.`);
if (over.length) {
  console.log(`OVER BUDGET: ${over.join(', ')}`);
  if (over.includes('fixedSleeps'))
    console.log(
      `A new fixed sleep: wait on the page instead (still() and rect() in tests/support/settled.ts, or waitForFunction). ` +
        `A sleep that is the point of the test takes "// ${MARKER}: <why>" on the line above it.`,
    );
  if (over.includes('longLines'))
    console.log(
      `A line of code or markup over ${LINE_WIDTH} characters: break it, and split a file near the line limit ` +
        'rather than joining its lines. Comments and the words of a string that is not markup are not counted.',
    );
  if (over.includes('unexplainedSleeps')) console.log(`A "// ${MARKER}" comment needs its reason after the colon.`);
  if (over.includes('asyncWaits'))
    console.log(
      "waitForFunction doesn't await its predicate, so an async one ends the wait at once: " +
        'poll a sync predicate that keeps the answer on the page.',
    );
  if (over.includes('jsMotion'))
    console.log(
      `Motion is CSS by default (DESIGN.md). A loop or .animate() call that has to be script takes "// ${MOTION_MARKER}: <why>" ` +
        'on the line above it, with the reason after the colon.',
    );
  if (over.includes('silentCatches'))
    console.log(
      'An empty catch, or a .catch() or .then() handler that does nothing, hides a failure. Handle the error: log it, ' +
        `show it or return a fallback. When ignoring it is right, "// ${CATCH_MARKER}: <why>" goes on the line above it.`,
    );
  if (over.includes('unexplainedCatches'))
    console.log(`A "// ${CATCH_MARKER}" comment needs its reason after the colon.`);
  if (over.includes('importCycles'))
    console.log(
      'A new import joined files into a cycle. Import the other way round, move what both need into a module that ' +
        'imports neither, or let the lower module offer a callback that the higher one sets from its init function. ' +
        '`node tools/code-map/query.ts <file>` shows what a file imports and what imports it.',
    );
  process.exit(1);
}

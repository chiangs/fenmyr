// What tools/sleep-migrate.ts changes in a test file, as text in and text out: which sleeps it may swap, what each becomes
// and the import that goes with it. A sleep has two waits to become, the lighter first: `waitForTimeout(ms)` becomes
// `quiet(page, { motion: false })` and then `quiet(page)`, and `settle(page, ms)` becomes `settle(page, { motion: false })`
// and then `settle(page)`. The lighter waits for the app's timers and writes but not for animations to end, so a test that
// slept 300 ms is not made to wait out the 1.8 s pop of a new card.
import path from 'node:path';
import ts from 'typescript';
import { findSleeps, type Sleep } from './sleeps.ts';

export type { Sleep };

const SETTLED = 'tests/support/settled.ts';
const SWAPPED: Sleep['style'][] = ['waitForTimeout', 'settle'];
// a sleep just above an assertion whose message says something did not happen or did not change
const NOTHING =
  /\b(not|no|never|nothing|none|stays?|unchanged|without|(?:doesn|didn|isn|aren|can|won|hasn)['’]?t|still)\b/i;
const LOOK_AHEAD = 6;

const parse = (file: string, text: string) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);

const STRING = /(['"`])((?:\\.|(?!\1).)*)\1/g;
const SLEEPS_AGAIN = /\b(waitForTimeout|settle|quiet)\(/;

// does an assertion within a few lines below the sleep say in its words that something did not happen or change
function holdsForReview(lines: string[], sleep: Sleep): boolean {
  const after = lines.slice(sleep.line, sleep.line + LOOK_AHEAD);
  const next = after.findIndex(l => SLEEPS_AGAIN.test(l));
  const near = (next < 0 ? after : after.slice(0, next)).join('\n');
  const words = [...near.matchAll(STRING)].map(m => m[2]).join(' ');
  return /\bassert\b/.test(near) && NOTHING.test(words);
}

export function swappable(file: string, text: string): { all: Sleep[]; held: Sleep[] } {
  const lines = text.split('\n');
  const found = findSleeps(parse(file, text)).sleeps.filter(s => SWAPPED.includes(s.style) && s.page !== null);
  const held = found.filter(s => holdsForReview(lines, s));
  return { all: found.filter(s => !held.includes(s)), held };
}

// the import of quiet, added to the one from settled.ts if the file has it, or after the last import. Biome puts the
// imports in order afterwards.
function importQuiet(file: string, text: string): string {
  const spec = path.relative(path.dirname(file), SETTLED).replace(/^(?!\.)/, './');
  const sf = parse(file, text);
  const imports = sf.statements.filter(ts.isImportDeclaration);
  const own = imports.find(d => ts.isStringLiteral(d.moduleSpecifier) && d.moduleSpecifier.text === spec);
  const named = own?.importClause?.namedBindings;
  if (own && !(named && ts.isNamedImports(named) && !own.importClause?.isTypeOnly))
    throw new Error(`${file} imports ${spec} in a way this tool does not extend`);
  if (named && ts.isNamedImports(named)) {
    if (named.elements.some(e => e.name.text === 'quiet')) return text;
    const at = named.getStart(sf) + 1;
    return `${text.slice(0, at)} quiet,${text.slice(at)}`;
  }
  const at = imports.at(-1)?.getEnd() ?? 0;
  return `${text.slice(0, at)}\nimport { quiet } from '${spec}';${text.slice(at)}`;
}

// a sleep and the wait it becomes: 0 is the lighter one, 1 the one that also waits for motion
export type Swap = { sleep: Sleep; level: 0 | 1 };

function swapFor({ sleep, level }: Swap): string {
  const call = sleep.style === 'settle' ? 'settle' : 'quiet';
  return level === 0 ? `${call}(${sleep.page}, { motion: false })` : `${call}(${sleep.page})`;
}

export function render(file: string, original: string, picked: Swap[]): string {
  let text = original;
  for (const w of [...picked].sort((a, b) => b.sleep.start - a.sleep.start))
    text = `${text.slice(0, w.sleep.start)}${swapFor(w)}${text.slice(w.sleep.end)}`;
  return picked.some(w => w.sleep.style === 'waitForTimeout') ? importQuiet(file, text) : text;
}

// a declaration of the file's own called quiet, which the import would clash with
export function declaresQuiet(file: string, text: string): boolean {
  let found = false;
  const visit = (n: ts.Node) => {
    const named = (ts.isVariableDeclaration(n) || ts.isFunctionDeclaration(n) || ts.isParameter(n)) && n.name;
    if (named && ts.isIdentifier(named) && named.text === 'quiet') found = true;
    ts.forEachChild(n, visit);
  };
  visit(parse(file, text));
  return found;
}

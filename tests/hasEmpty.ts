// Chromium rechecks a `:has()` rule on every text change in the page when its argument looks at `:empty`, and one such rule
// cost about 18 ms a key while typing on a big board (#596). This reads every stylesheet in web/ (not vendor/ or dist/), finds
// each `:has(` with its balanced argument, and fails on one that holds `:empty`. Toggle a class where the state changes instead.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';

const dir = path.resolve(import.meta.dirname, '../web');

// comments go blank, not away, so every offset and line number still points at the file
const blankComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' '));

// the argument of each `:has(`, found by matching its brackets, with the line it starts on
function hasArguments(text: string) {
  const found: { line: number; arg: string }[] = [];
  for (const m of text.matchAll(/:has\(/g)) {
    const from = (m.index ?? 0) + m[0].length;
    let depth = 1,
      i = from;
    for (; i < text.length && depth > 0; i++) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')') depth--;
    }
    found.push({ line: text.slice(0, m.index).split('\n').length, arg: text.slice(from, i - 1) });
  }
  return found;
}

// the same finder, on a string it is known to flag
const sample = '.a:has(.b:not(.c:empty)) .d { x: y }\n.e:has(.f) { x: y }';
assert.deepStrictEqual(
  hasArguments(sample).map(h => [h.line, h.arg]),
  [
    [1, '.b:not(.c:empty)'],
    [2, '.f'],
  ],
  'the finder takes the whole argument, brackets inside it too',
);

const files = fs.readdirSync(dir).filter(f => f.endsWith('.css'));
assert(files.includes('style.css'), 'the check found the stylesheets it is meant to look at');

const c = checks();
for (const file of files)
  await c.check(file, () => {
    const text = blankComments(fs.readFileSync(path.join(dir, file), 'utf8')),
      lines = text.split('\n'),
      bad = hasArguments(text)
        .filter(h => /:empty\b/.test(h.arg))
        .map(h => `web/${file}:${h.line}: ${(lines[h.line - 1] ?? '').trim()}`);
    assert.deepStrictEqual(
      bad,
      [],
      'a :has() that looks at :empty is rechecked on every text change; toggle a class where the state changes',
    );
  });
c.done();
console.log('HAS EMPTY OK');

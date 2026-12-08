import assert from 'node:assert';
import ts from 'typescript';
import { findAsyncWaits } from '../tools/asyncWaits.ts';
import { findLongLines, LINE_WIDTH } from '../tools/longLines.ts';
import { findSleeps, MARKER, type SleepStyle } from '../tools/sleeps.ts';

const find = (...lines: string[]) =>
  findSleeps(ts.createSourceFile('x.ts', lines.join('\n'), ts.ScriptTarget.Latest, true));
const styles = (...lines: string[]): SleepStyle[] =>
  find(...lines)
    .sleeps.map(s => s.style)
    .sort();

assert.deepStrictEqual(styles('await page.waitForTimeout(300);', 'await l.page.waitForTimeout(ms);'), [
  'waitForTimeout',
  'waitForTimeout',
]);
assert.deepStrictEqual(styles('const T = window.__t;', 'await T.wait(400);', 'await other.wait(400);'), ['T.wait']);
assert.deepStrictEqual(styles('await new Promise(r => setTimeout(r, 700));'), ['promise']);
assert.deepStrictEqual(styles('await new Promise<void>(res => setTimeout(() => res(), 700));'), ['promise']);
assert.deepStrictEqual(styles('await new Promise(function (r) { setTimeout(r, 7); });'), ['promise']);
assert.deepStrictEqual(
  styles(
    'await settle(page, 400);',
    'await settle(page);',
    'await settle(page, { motion: false });',
    'await r.settle(0, "ok");',
  ),
  ['settle'],
);

assert.deepStrictEqual(styles('const png = await new Promise(res => setTimeout(() => res(late), 1500));'), []);
assert.deepStrictEqual(styles('new Promise(r => requestAnimationFrame(r));', 'setTimeout(() => go(), 5);'), []);

assert.deepStrictEqual(
  styles(
    'const wait = (ms: number) => new Promise(res => setTimeout(res, ms));',
    'await wait(50);',
    'await wait(800);',
  ),
  ['promise', 'promise'],
);
assert.deepStrictEqual(
  styles('function nap(ms) { return new Promise(r => setTimeout(r, ms)); }', 'await nap(1);', 'await nap(2);'),
  ['promise', 'promise'],
);
assert.deepStrictEqual(styles('const wait = (ms: number) => new Promise(res => setTimeout(res, ms));'), []);

const why = `// ${MARKER}: the debounce under test is 250 ms`;
assert.deepStrictEqual(styles(why, 'await page.waitForTimeout(300);'), []);
assert.deepStrictEqual(styles(why, 'await page.waitForTimeout(300);', 'await page.waitForTimeout(300);'), [
  'waitForTimeout',
]);
assert.deepStrictEqual(styles(why, '', 'await page.waitForTimeout(300);'), ['waitForTimeout']);
assert.deepStrictEqual(find(why, 'await page.waitForTimeout(300);').bareMarkers, []);

for (const bare of [`// ${MARKER}`, `// ${MARKER}:`, `  //${MARKER}:   `]) {
  const found = find(bare, 'await page.waitForTimeout(300);');
  assert.deepStrictEqual(found.bareMarkers, [1], `a marker with no reason: "${bare}"`);
  assert.strictEqual(found.sleeps.length, 1, `and it excuses nothing: "${bare}"`);
}

const asyncWaits = (...lines: string[]) =>
  findAsyncWaits(ts.createSourceFile('x.ts', lines.join('\n'), ts.ScriptTarget.Latest, true));
assert.deepStrictEqual(
  asyncWaits(
    'await page.waitForFunction(async () => (await read()) === 1);',
    'await l.page.waitForFunction(async function () { return true; }, undefined, { polling: 100 });',
    'await page.waitForFunction(',
    '  async id => !!(await read(id)),',
    '  pasted,',
    ');',
  ),
  [1, 2, 3],
  'an async predicate is counted at its call, however it is written',
);
assert.deepStrictEqual(
  asyncWaits(
    'await page.waitForFunction(() => window.ready);',
    'await page.waitForFunction(id => !!document.getElementById(id), pasted);',
    'await page.waitForFunction(function () { return true; });',
    'await page.evaluate(async () => await read());',
    'await page.waitForFunction(() => { void (async () => { await read(); })(); return Reflect.get(window, "ok"); }, undefined, { polling: 100 });',
  ),
  [],
  'a sync predicate is not counted, nor an async call that is not waitForFunction, nor an async function inside a sync predicate',
);

const longLines = (lines: string[], prose = false) =>
  findLongLines(ts.createSourceFile('x.ts', lines.join('\n'), ts.ScriptTarget.Latest, true), prose);
// a line of `head`, as many `fill`s as fit and `tail`, `n` characters long when `fill` is one character
const pad = (n: number, head: string, tail: string, fill = 'a') =>
  head + fill.repeat(Math.floor((n - head.length - tail.length) / fill.length)) + tail;
const W = LINE_WIDTH;
// a template's ${ written inside a test's strings
const D = '$';
assert.strictEqual(W, 120, "the width is Biome's lineWidth in biome.json");
assert.deepStrictEqual(
  longLines([pad(W, 'const ', ' = 1;'), pad(W + 1, 'const ', ' = 1;'), pad(130, 'f(a, ', ');')]),
  [2, 3],
  'a line of code over the width is counted, and one at it is not',
);
assert.deepStrictEqual(
  longLines([
    pad(200, '// ', '.', ' word'),
    '/**',
    pad(200, ' *  ', '.', ' word'),
    ' */',
    pad(200, 'x(); // ', '.', ' word'),
    pad(200, "  '", "',", ' word'),
    pad(200, "throw new Error('", "');", ' word'),
    pad(200, 'const said = `', '`;', ` ${D}{who} said`),
    pad(200, "const url = 'https://example.com/", "';"),
    pad(200, 'const re = /', '/;', '(a|b)'),
    pad(200, "const ask = 'Reply as <why>: ", "';", ' <file>'),
  ]),
  [],
  'a comment, a regular expression, and the words of a string or template that is not markup are not counted',
);
assert.deepStrictEqual(
  longLines([
    pad(200, 'const svg = \'<svg viewBox="0 0 24 24">', "</svg>';", '<i></i>'),
    pad(200, `return \`<div class="${D}{cls}">`, '</div>`;', `<b>${D}{x}</b>`),
    pad(200, 'const s = `${', '}`;', 'a.b().c(d) + '),
    pad(200, '`<<<task ${', '}`', 'k.map(c => c.t).join(x) + '),
  ]),
  [1, 2, 3, 4],
  'markup is counted with its code, and so is code inside a template',
);
assert.deepStrictEqual(
  longLines([pad(200, 'const said = `', '`;', ` <b class="x">${D}{who}</b>`)], true),
  [],
  'in a file of prompts, markup in a literal is words',
);
const faces = '😀'.repeat(W - 20);
assert.deepStrictEqual(
  longLines([`const s = '<b>${faces}</b>';`]),
  [],
  'the width is counted in characters, not UTF-16 units',
);

console.log('budgetSleeps: ok');

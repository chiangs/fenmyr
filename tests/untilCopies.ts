// No test keeps a loop of its own that reads the page until a deadline with quiet(), still(), settle() or rect() between
// the reads. Each of those throws after its own 5 s, so such a loop ends there however long it says it waits (#1385).
// untilOn() in tests/support/until.ts gives it the time that is left.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { checks } from './support/checks.ts';

const dir = import.meta.dirname;
// the one that gives the wait its time
const SHARED = 'support/until.ts';
const WAITS = new Set(['quiet', 'still', 'settle', 'rect']);

const some = (node: ts.Node, is: (n: ts.Node) => boolean): boolean =>
  is(node) || ts.forEachChild(node, child => some(child, is)) === true;
const readsClock = (n: ts.Node) =>
  (ts.isCallExpression(n) && /^(Date|performance)\.now$/.test(n.expression.getText())) ||
  (ts.isNewExpression(n) && n.expression.getText() === 'Date' && !n.arguments?.length);
const waits = (n: ts.Node) => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && WAITS.has(n.expression.text);

// The lines of the loops that read the clock and wait for the page. The clock may be anywhere in the loop, since one may
// end by its condition, by a break or by a time left that it counts down.
function copies(file: string, text: string) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true),
    lines: number[] = [];
  const visit = (n: ts.Node) => {
    const loop = ts.isWhileStatement(n) || ts.isDoStatement(n) || ts.isForStatement(n);
    if (loop && some(n, readsClock) && some(n, waits))
      lines.push(source.getLineAndCharacterOfPosition(n.getStart()).line + 1);
    ts.forEachChild(n, visit);
  };
  visit(source);
  return lines;
}

const c = checks();
await c.check('the finder sees each shape of the loop, and leaves other loops alone', () => {
  const found = (text: string) => copies('sample.ts', text);
  assert.deepStrictEqual(
    found('x();\nwhile (Date.now() < end) {\n  if (await ok()) return;\n  await quiet(page);\n}'),
    [2],
  );
  assert.deepStrictEqual(found('while (Date.now() < end && !ok()) await quiet(page, { motion: false });'), [1]);
  assert.deepStrictEqual(found('for (let end = 1; Date.now() < end; await quiet(page)) if (await ok()) break;'), [1]);
  assert.deepStrictEqual(found('do await still(page); while (performance.now() < end);'), [1]);
  assert.deepStrictEqual(
    found('for (;;) { if (await ok()) return; if (Date.now() > end) throw e; await quiet(page); }'),
    [1],
  );
  assert.deepStrictEqual(found('while (left > 0) { await still(page); left = end - Date.now(); }'), [1]);
  assert.deepStrictEqual(found('while (+new Date() < end) await rect(page, "#a");'), [1]);
  assert.deepStrictEqual(found('for (const id of ids) await quiet(page);'), [], 'a loop over a list');
  assert.deepStrictEqual(found('while (Date.now() < end) await page.waitForTimeout(100);'), [], 'a pause never throws');
});

const files = fs
  .readdirSync(dir, { recursive: true, encoding: 'utf8' })
  .filter(f => f.endsWith('.ts'))
  .map(f => f.split(path.sep).join('/'))
  .filter(f => f !== SHARED);
await c.check('no test has a loop of its own', () => {
  assert.ok(files.includes('support/settled.ts'), 'the files were found');
  const own = files.flatMap(f =>
    copies(f, fs.readFileSync(path.join(dir, f), 'utf8')).map(line => `tests/${f}:${line}`),
  );
  assert.deepStrictEqual(own, [], 'use untilOn() from tests/support/until.ts');
});
c.done();
console.log('UNTIL COPIES OK');

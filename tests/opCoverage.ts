// Every bridge operation is called by a test. The operations are the keys of the area types that `Ops` joins in
// src/shared/ops.ts (tests/support/opsContract.ts reads them); a test calls one as `Fenmyr.name(...)` (or any alias of
// it), `op('name', ...)` or in a raw message with `op: 'name'`. One that no test calls goes in tests/opCoverage.json with
// the reason a test can't, and the test fails when that entry is stale. A name shared with another method (`remove`) is
// found by any call of that name, so this guards the operations a change adds, not the old ones with common names.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { readOps } from './support/opsContract.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const ALLOWED = path.join(import.meta.dirname, 'opCoverage.json');
const rel = (file: string) => path.relative(ROOT, file);
// fewer than this means the reader of the contract broke, not that the app lost operations
const FEWEST_OPS = 80;

const parse = (file: string, text = fs.readFileSync(file, 'utf8')) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);

// the names a test source calls: `x.name(...)` and `op('name', ...)`, and `op: 'name'` in a raw message. A name in a comment
// or a string, a card type that shares it, and a stand-in's assignment (`Fenmyr.name = ...`) are not calls.
function called(file: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  const add = (name: string | undefined) => name && names.add(name);
  const word = (node: ts.Node | undefined) => (node && ts.isStringLiteralLike(node) ? node.text : undefined);
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      if (ts.isPropertyAccessExpression(n.expression)) add(n.expression.name.text);
      else if (ts.isIdentifier(n.expression) && n.expression.text === 'op') add(word(n.arguments[0]));
    } else if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && n.name.text === 'op') add(word(n.initializer));
    ts.forEachChild(n, visit);
  };
  visit(file);
  return names;
}

const calls = (source: string) => [...called(parse('x.ts', source))].sort();
assert.deepStrictEqual(
  calls(
    "await Fenmyr.vaultScan(id); window.Fenmyr?.keptAside(); F.gitInit(p); op('mediaEnd', {}); post({ id: 1, op: 'nope' });",
  ),
  ['gitInit', 'keptAside', 'mediaEnd', 'nope', 'vaultScan'],
  'a call of a method, an op() helper and a raw message are found',
);
assert.deepStrictEqual(
  calls(
    "// Fenmyr.vaultSearch(id)\nconst s = 'Fenmyr.vaultNote(x)'; Fenmyr.reveal = async () => true; if (c.type === 'vaultNote') go(); ask('vaultTasks'); const op = 'x';",
  ),
  [],
  'a comment, a string, a card type, a stand-in and another function are not calls',
);

const ops = readOps();
assert(
  ops.size >= FEWEST_OPS,
  `read ${ops.size} operations from src/shared/ops.ts; there are more, so the reader broke`,
);

const testFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const file = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'fixtures' || e.name === 'sample-vault' ? [] : testFiles(file);
    return e.name.endsWith('.ts') && file !== import.meta.filename ? [file] : [];
  });
const files = testFiles(import.meta.dirname);
assert(files.length > 300, `read ${files.length} test files; the folder has changed`);
const by = new Map<string, string>();
for (const file of files) for (const name of called(parse(file))) if (!by.has(name)) by.set(name, rel(file));

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const listed: unknown = JSON.parse(fs.readFileSync(ALLOWED, 'utf8'));
assert(isRecord(listed), 'tests/opCoverage.json is not an object');
const allowed = new Map(Object.entries(listed));

const wrong: string[] = [];
const unnamed = [...ops.keys()].filter(name => !by.has(name) && !allowed.has(name));
if (unnamed.length)
  wrong.push(
    `${unnamed.length} bridge operations no test calls. Call each in a smoke check (tests/smoke/bridge.ts, repoOps.ts or library.ts, by area) and assert what it did, or give it an entry in tests/opCoverage.json with the reason a test can't:\n` +
      unnamed.map(name => `  ${name} (${ops.get(name)?.file})`).join('\n'),
  );
for (const [name, why] of allowed) {
  const entry = `tests/opCoverage.json: "${name}"`;
  if (!ops.has(name)) wrong.push(`${entry} is not a bridge operation (any more): remove it`);
  else if (typeof why !== 'string' || !why.trim()) wrong.push(`${entry} has no reason`);
  else if (by.has(name)) wrong.push(`${entry} is called by ${by.get(name)}: remove the entry`);
}
assert.strictEqual(wrong.length, 0, wrong.join('\n\n'));
console.log(
  `OP COVERAGE OK: ${ops.size} operations, ${allowed.size} allowed without a call, ${files.length} test files`,
);

// What Default's context window is: the host keeps the window Claude Code reports for each answer on Default, and
// `windowOf` gives it to a choice that names no model. A stand-in Claude Code answers each call with a window of the
// test's choosing, so this also proves that both of the host's calls, Myra's and a code run's, pass the model on.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UNKNOWN_WINDOW, windowOf } from '../src/shared/contextFit.ts';
import type { ModelChoice, ProviderModels } from '../src/shared/models.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-default-window-')));
// read as the host modules load: the stand-in is found at ~/.local/bin/claude, and the window is kept under XDG_DATA_HOME
process.env.HOME = work;
process.env.XDG_DATA_HOME = work;
fs.mkdirSync(path.join(work, 'fenmyr'));
fs.mkdirSync(path.join(work, '.local/bin'), { recursive: true });
const reply = path.join(work, 'reply.json');
// one result line answers both `--output-format json` and `stream-json`
fs.writeFileSync(
  path.join(work, '.local/bin/claude'),
  `#!${process.execPath}
const fs = require('node:fs');
fs.readFileSync(0);
const modelUsage = JSON.parse(fs.readFileSync(${JSON.stringify(reply)}, 'utf8'));
console.log(JSON.stringify({ type: 'result', is_error: false, result: 'ok', modelUsage }));
`,
  { mode: 0o755 },
);
const { listModels, noteDefaultWindow, reportedWindow } = await import('../src/host/models.ts');
const { default: P } = await import('../src/host/paths.ts');
const claude = await import('../src/host/claude.ts');
const { claudeCode } = await import('../src/host/claudeCode.ts');

// the answer's modelUsage: one model per window
const usage = (...windows: unknown[]) =>
  Object.fromEntries(windows.map((contextWindow, i) => [`claude-model-${i}`, { inputTokens: 2, contextWindow }]));
const result = (...windows: unknown[]) => ({ type: 'result', result: 'ok', modelUsage: usage(...windows) });

assert.strictEqual(reportedWindow(result(1_000_000)), 1_000_000, 'one model gives its window');
assert.strictEqual(reportedWindow(result(1_000_000, 200_000)), 200_000, 'two give the smaller');
assert.strictEqual(reportedWindow(result(200_000, 1_000_000)), 200_000, 'whichever comes first');
const ignored: [string, unknown][] = [
  ['zero', 0],
  ['a negative number', -200_000],
  ['a fraction', 1000.5],
  ['a string', '1000000'],
  ['null', null],
  ['a missing window', undefined],
];
for (const [what, window] of ignored) {
  assert.strictEqual(reportedWindow(result(window)), undefined, `${what} is no window`);
  assert.strictEqual(reportedWindow(result(window, 1_000_000)), 1_000_000, `and ${what} beside a window leaves it`);
}
assert.strictEqual(reportedWindow({ type: 'result' }), undefined, 'no modelUsage is no window');
assert.strictEqual(reportedWindow({ modelUsage: 'claude-opus-5-5' }), undefined, 'a modelUsage that is not a record');
assert.strictEqual(reportedWindow({ modelUsage: { 'claude-opus-5-5': 1_000_000 } }), undefined, 'nor a model that is');
assert.strictEqual(reportedWindow({ modelUsage: {} }), undefined, 'no model is no window');

const lists = (defaultContext?: number): ProviderModels[] => [
  {
    provider: 'claude-code',
    name: 'Claude Code',
    models: [{ id: 'claude-opus-5-5', name: 'Opus 5.5', efforts: ['low'], context: 500_000 }],
    ...(defaultContext ? { defaultContext } : {}),
  },
];
const effortOnly: ModelChoice = { provider: 'claude-code', effort: 'high' },
  named: ModelChoice = { provider: 'claude-code', id: 'claude-opus-5-5', effort: 'high' };
for (const [what, choice] of [
  ['an effort alone', effortOnly],
  ['no choice at all', undefined],
] as const) {
  assert.strictEqual(windowOf(lists(1_000_000), choice), 1_000_000, `${what} gets the window Default ran with`);
  assert.strictEqual(windowOf(lists(), choice), UNKNOWN_WINDOW, `and the guess until it has one, with ${what}`);
}
assert.strictEqual(windowOf(lists(1_000_000), named), 500_000, 'a named model keeps its own window');
assert.strictEqual(windowOf(lists(1_000_000), { ...named, id: 'claude-gone-1' }), UNKNOWN_WINDOW, 'or the guess');
assert.strictEqual(windowOf([], effortOnly), UNKNOWN_WINDOW, 'a Default with no providers is the guess too');

const defaultContext = async () => (await listModels())[0]?.defaultContext;
assert.strictEqual(await defaultContext(), undefined, 'no window before an answer on Default');
noteDefaultWindow(result(1_000_000), undefined);
assert.strictEqual(await defaultContext(), 1_000_000, 'an answer on Default gives the list its window');
assert.strictEqual(windowOf(await listModels(), undefined), 1_000_000, 'and so Default gets it from windowOf');
noteDefaultWindow(result(200_000), named);
noteDefaultWindow(result(200_000), { provider: 'claude-code', id: 'claude-opus-5-5' });
assert.strictEqual(await defaultContext(), 1_000_000, 'an answer from a named model says nothing of Default');
noteDefaultWindow({ type: 'result' }, undefined);
noteDefaultWindow(result(0), undefined);
assert.strictEqual(await defaultContext(), 1_000_000, 'nor does an answer that reports none');
noteDefaultWindow(result(200_000), effortOnly);
assert.strictEqual(await defaultContext(), 200_000, 'the next answer on Default replaces it, with an effort alone too');
noteDefaultWindow(result(1_000_000), undefined);
assert.strictEqual(await defaultContext(), 1_000_000, 'and so does one after that');

for (const damaged of ['', '{', '"1000000"', '1000.5', '-1', '0', 'null', '{"contextWindow":1000000}']) {
  fs.writeFileSync(P.defaultWindowFile, damaged);
  assert.strictEqual(await defaultContext(), undefined, `${JSON.stringify(damaged)} in the file is no window`);
}
fs.rmSync(P.defaultWindowFile);
assert.strictEqual(await defaultContext(), undefined, 'a missing file is none');

// the calls Fenmyr makes, answered by the stand-in
const answer = (...windows: number[]) => fs.writeFileSync(reply, JSON.stringify(usage(...windows)));
const folder = path.join(work, 'folder');
fs.mkdirSync(folder);
const job = { cwd: folder, prompt: 'Build it', readable: [], access: 'read' as const };
const myra = (myraModel?: unknown) => claude.rewrite({ text: 'Hi', myraModel });
const calls: [string, (m?: ModelChoice) => Promise<unknown>][] = [
  ['Myra', m => myra(m)],
  ['a code run', m => claudeCode({ ...job, model: m }, () => {})],
];
for (const [who, call] of calls) {
  fs.rmSync(P.defaultWindowFile, { force: true });
  answer(1_000_000);
  await call(named);
  assert.strictEqual(await defaultContext(), undefined, `${who} on a named model learns no window`);
  await call();
  assert.strictEqual(await defaultContext(), 1_000_000, `${who} on Default learns the window it ran with`);
  answer(250_000);
  await call(effortOnly);
  assert.strictEqual(await defaultContext(), 250_000, `${who} on Default with an effort alone learns it too`);
  await call(named);
  assert.strictEqual(await defaultContext(), 250_000, `${who} on a named model leaves it`);
}

fs.rmSync(work, { recursive: true, force: true });
console.log('DEFAULT WINDOW OK');

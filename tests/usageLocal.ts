// The usage tally counts a local model's answers apart: Claude's own figures don't move, rows from before there were
// local models still count as Claude's, and a day, a week and a reset hold for both. Plain Node, with no window.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-usage-local-')));
process.env.HOME = work;
process.env.USERPROFILE = work;
process.env.LOCALAPPDATA = work;
process.env.XDG_DATA_HOME = work;
const { default: P } = await import('../src/host/paths.ts');
const { noteLocal, noteUsage, resetUsage, usageSummary } = await import('../src/host/usage.ts');
assert.ok(P.usageFile.startsWith(work), P.usageFile);
fs.mkdirSync(path.dirname(P.usageFile), { recursive: true });

const now = Date.now() / 1000,
  DAY = 86_400;
const none = { calls: 0, read: 0, wrote: 0 };
const claude = { usage: { input_tokens: 100, cache_read_input_tokens: 20, output_tokens: 30 }, total_cost_usd: 0.5 };
const local = (read: number, wrote: number) =>
  noteLocal({ provider: 'ollama', model: 'small:4b', read, wrote, ms: { load: 0, first: 1, total: 2 } });
const c = checks();

await c.check('rows from before local models are Claude’s', () => {
  fs.writeFileSync(P.usageFile, JSON.stringify([[now - 30 * DAY, 1_000, 200, 1.5]]));
  const { all, week } = usageSummary();
  assert.deepStrictEqual(all, { asks: 1, tokensIn: 1_000, tokensOut: 200, cost: 1.5, local: none });
  assert.deepStrictEqual(week, { asks: 0, tokensIn: 0, tokensOut: 0, cost: 0, local: none });
});

await c.check('a local answer is counted apart, and Claude’s figures don’t move', () => {
  noteUsage(claude);
  const before = usageSummary().all;
  local(400, 50);
  local(600, 70);
  const after = usageSummary();
  assert.deepStrictEqual(after.all, { ...before, local: { calls: 2, read: 1_000, wrote: 120 } });
  assert.deepStrictEqual(after.today, {
    asks: 1,
    tokensIn: 120,
    tokensOut: 30,
    cost: 0.5,
    local: { calls: 2, read: 1_000, wrote: 120 },
  });
});

await c.check('an old local answer leaves the week, as one of Claude’s does', () => {
  fs.writeFileSync(P.usageFile, JSON.stringify([[now - 30 * DAY, 5, 6, 0, 'ollama']]));
  local(7, 8);
  const { all, week } = usageSummary();
  assert.deepStrictEqual(all.local, { calls: 2, read: 12, wrote: 14 });
  assert.deepStrictEqual(week.local, { calls: 1, read: 7, wrote: 8 });
});

await c.check('a full tally of one kind never costs the other a row', () => {
  const many = (row: (number | string)[]) => Array.from({ length: 5_000 }, () => row);
  fs.writeFileSync(P.usageFile, JSON.stringify(many([now, 100, 10, 0.25])));
  const full = usageSummary().all;
  local(1, 1);
  local(1, 1);
  assert.deepStrictEqual(usageSummary().all, { ...full, local: { calls: 2, read: 2, wrote: 2 } });
  // the oldest of its own kind goes
  noteUsage(claude);
  const { asks, tokensIn, local: kept } = usageSummary().all;
  assert.deepStrictEqual(
    { asks, tokensIn, kept },
    { asks: 5_000, tokensIn: 500_020, kept: { calls: 2, read: 2, wrote: 2 } },
  );
  fs.writeFileSync(P.usageFile, JSON.stringify([[now, 9, 9, 1], ...many([now, 1, 1, 0, 'ollama'])]));
  local(3, 3);
  const after = usageSummary().all;
  assert.deepStrictEqual([after.asks, after.local.calls, after.local.read], [1, 5_000, 5_002]);
});

await c.check('a damaged provider leaves a row with Claude', () => {
  fs.writeFileSync(P.usageFile, JSON.stringify([null, 0, '', {}].map(odd => [now, 1, 2, 3, odd])));
  const { asks, local: counted } = usageSummary().all;
  assert.deepStrictEqual([asks, counted], [4, none]);
});

await c.check('a reset clears both', () => {
  noteUsage(claude);
  resetUsage();
  assert.deepStrictEqual(usageSummary().all, { asks: 0, tokensIn: 0, tokensOut: 0, cost: 0, local: none });
});

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('USAGE LOCAL OK');

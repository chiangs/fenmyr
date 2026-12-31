// Myra's models are Claude's families, each run as the newest version Claude Code has. A choice of a version from before is
// read as its family wherever a choice is read, and an answer keeps which version a family ran as and its window, on this
// computer, for the list the page draws from. A stand-in Claude Code answers the host's two kinds of call, Myra's and a
// code run's.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type ClaudeChoice, readModelChoice, versionName } from '../src/shared/models.ts';
import { checks } from './support/checks.ts';
import { claudeStandIn } from './support/claudeStandIn.ts';
import { FABLE, HAIKU, MODELS, OPUS, RETIRED, SONNET, versionOf } from './support/modelNames.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-model-families-')));
fs.mkdirSync(path.join(work, 'fenmyr'));
const answer = path.join(work, 'usage.json');
claudeStandIn(
  work,
  `const fs = require('node:fs');
fs.readFileSync(0);
const modelUsage = JSON.parse(fs.readFileSync(${JSON.stringify(answer)}, 'utf8'));
console.log(JSON.stringify({ type: 'result', is_error: false, result: 'ok', modelUsage }));
`,
);
const { listModels, modelArgs, noteRan, parseChoice } = await import('../src/host/models.ts');
const { default: P } = await import('../src/host/paths.ts');
const claude = await import('../src/host/claude.ts');
const { claudeCode } = await import('../src/host/claudeCode.ts');

const provider = 'claude-code';
const usage = (...ran: [string, number?][]) =>
  Object.fromEntries(ran.map(([id, contextWindow]) => [id, { inputTokens: 2, contextWindow }]));
const result = (...ran: [string, number?][]) => ({ type: 'result', result: 'ok', modelUsage: usage(...ran) });
const pick = (m: { id: string }): ClaudeChoice => ({ provider, id: m.id });
const listed = async (m: { id: string }) => {
  const entry = (await listModels())[0]?.models.find(e => e.id === m.id) ?? assert.fail(`${m.id} is not listed`);
  return { ran: entry.ran, context: entry.context };
};
const NEW = { ran: undefined, context: 1_000_000 };
const forget = () => fs.rmSync(P.modelsRanFile, { force: true });
const newest = versionOf(OPUS).id;

const c = checks();

await c.check('a version the menu once listed is read as its family, with its effort', () => {
  assert.deepStrictEqual(new Set(RETIRED.map(r => r.now)), new Set(MODELS), 'each family had one');
  for (const { id, now } of RETIRED) {
    assert.deepStrictEqual(readModelChoice({ provider, id, effort: 'xhigh' }), {
      provider,
      id: now.id,
      effort: 'xhigh',
    });
    assert.deepStrictEqual(readModelChoice({ provider, id }), { provider, id: now.id }, 'and with none');
  }
});

await c.check('any other id is left as it is, so a model that has gone is still one', () => {
  for (const id of ['claude-gone-1', newest, 'claude-sonnet-4', 'constructor', ...MODELS.map(m => m.id)])
    assert.deepStrictEqual(readModelChoice({ provider, id }), { provider, id });
});

await c.check('the host sends a saved version as its family', async () => {
  for (const { id, now } of RETIRED) {
    const choice = await parseChoice({ provider, id, effort: 'high' }, 'ask');
    assert.deepStrictEqual(modelArgs(choice), ['--model', now.id, '--effort', 'high']);
  }
  assert.strictEqual(
    await parseChoice({ provider, id: newest }, 'ask'),
    undefined,
    'and a version it never listed not at all',
  );
});

await c.check('a version is called by its family and number', () => {
  const named: [string, string | undefined][] = [
    ['claude-opus-5-6', 'Opus 5.6'],
    ['claude-opus-5-6-20261001', 'Opus 5.6'],
    ['claude-opus-5-6[1m]', 'Opus 5.6'],
    ['claude-sonnet-10-12', 'Sonnet 10.12'],
    ['claude-opus-6', 'Opus 6'],
    ['claude-opus-6-20270301', 'Opus 6'],
    ['claude-3-5-sonnet-20241022', undefined],
    ['claude-opus-latest', undefined],
    ['opus', undefined],
    ['us.anthropic.claude-opus-5-6', undefined],
  ];
  for (const [id, name] of named) assert.strictEqual(versionName(id), name, id);
});

await c.check('an answer keeps the version its family ran as, and the window', async () => {
  forget();
  assert.deepStrictEqual(await listed(OPUS), NEW, 'nothing before one');
  noteRan(result([newest, 500_000]), pick(OPUS));
  assert.deepStrictEqual(await listed(OPUS), { ran: newest, context: 500_000 });
  for (const m of [FABLE, SONNET, HAIKU]) assert.deepStrictEqual(await listed(m), NEW, `${m.name} has not answered`);
  noteRan(result([versionOf(SONNET).id]), pick(SONNET));
  assert.deepStrictEqual(
    await listed(SONNET),
    { ran: versionOf(SONNET).id, context: 1_000_000 },
    'with no window said',
  );
  noteRan(result([versionOf(OPUS, 6, 0).id, 2_000_000]), pick(OPUS));
  assert.deepStrictEqual(
    await listed(OPUS),
    { ran: versionOf(OPUS, 6, 0).id, context: 2_000_000 },
    'the next one stands',
  );
  assert.deepStrictEqual((await listed(SONNET)).ran, versionOf(SONNET).id, 'and leaves the others');
});

await c.check('an answer that says no window leaves the one the same version said', async () => {
  forget();
  noteRan(result([newest, 200_000]), pick(OPUS));
  for (const said of [undefined, 0]) {
    noteRan(result([newest, said]), pick(OPUS));
    assert.deepStrictEqual(await listed(OPUS), { ran: newest, context: 200_000 }, String(said));
  }
  const next = versionOf(OPUS, 6, 0).id;
  noteRan(result([next]), pick(OPUS));
  assert.deepStrictEqual(await listed(OPUS), { ran: next, context: 1_000_000 }, 'and a new version starts afresh');
});

await c.check('of two versions, or beside another model, it is the family’s with the smaller window', async () => {
  const [small, large] = [versionOf(OPUS, 5, 5).id, newest];
  const answers: [string, number?][][] = [
    [
      [large, 1_000_000],
      [small, 200_000],
    ],
    [
      [small, 200_000],
      [large, 1_000_000],
    ],
    [[large], [versionOf(HAIKU).id, 100_000], [small, 200_000]],
  ];
  for (const ran of answers) {
    forget();
    noteRan(result(...ran), pick(OPUS));
    assert.deepStrictEqual(await listed(OPUS), { ran: small, context: 200_000 });
    assert.deepStrictEqual(await listed(HAIKU), NEW, 'and a helper’s model is no answer from its family');
  }
});

await c.check('an answer that doesn’t name the family changes nothing', async () => {
  forget();
  noteRan(result([newest, 500_000]), undefined);
  noteRan(result([newest, 500_000]), { provider, effort: 'high' });
  noteRan(result([versionOf(SONNET).id, 500_000]), pick(OPUS));
  noteRan(result([newest, 500_000]), { provider, id: 'claude-gone-1' });
  noteRan({ type: 'result' }, pick(OPUS));
  noteRan({ modelUsage: newest }, pick(OPUS));
  for (const m of MODELS) assert.deepStrictEqual(await listed(m), NEW, m.name);
  assert(!fs.existsSync(P.modelsRanFile), 'and nothing is written');
});

await c.check('what is damaged in the file is left out, and the next answer still lands', async () => {
  const other = JSON.stringify({
    [OPUS.id]: { id: versionOf(SONNET).id, context: 5 },
    [HAIKU.id]: 'x',
    [FABLE.id]: { id: 7 },
  });
  for (const damaged of ['', '{', 'null', '[]', '"opus"', other]) {
    fs.writeFileSync(P.modelsRanFile, damaged);
    for (const m of MODELS) assert.deepStrictEqual(await listed(m), NEW, `${m.name} with ${damaged}`);
    noteRan(result([newest, 500_000]), pick(OPUS));
    assert.deepStrictEqual(await listed(OPUS), { ran: newest, context: 500_000 }, `after ${damaged}`);
  }
  fs.writeFileSync(P.modelsRanFile, JSON.stringify({ [OPUS.id]: { id: newest, context: -1 } }));
  assert.deepStrictEqual(
    await listed(OPUS),
    { ran: newest, context: 1_000_000 },
    'a window that is none is left out alone',
  );
});

await c.check('Myra’s calls and a code run both keep it', async () => {
  const folder = path.join(work, 'folder');
  fs.mkdirSync(folder);
  const job = { cwd: folder, prompt: 'Build it', readable: [], access: 'read' as const };
  const calls: [string, () => Promise<unknown>][] = [
    ['Myra', () => claude.rewrite({ text: 'Hi', myraModel: pick(OPUS) })],
    ['a code run', () => claudeCode({ ...job, model: pick(OPUS) }, () => {})],
  ];
  fs.writeFileSync(answer, JSON.stringify(usage([newest, 500_000])));
  for (const [who, call] of calls) {
    forget();
    await call();
    assert.deepStrictEqual(await listed(OPUS), { ran: newest, context: 500_000 }, who);
  }
});

fs.rmSync(work, { recursive: true, force: true });
c.done();

// What the host lists of the local server's models, and which choice it lets run on one. Against a stand-in Ollama,
// with no window. The calls that fail come first, since only an answered list is kept.
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { type ErrorCode, HostError } from '../src/shared/hostError.ts';
import { LOCAL_FIGURES } from '../src/shared/localFigures.ts';
import { LOCAL_JOBS, type MyraJob } from '../src/shared/localJobs.ts';
import type { ModelEntry } from '../src/shared/models.ts';
import { checks } from './support/checks.ts';
import { claudeStandIn } from './support/claudeStandIn.ts';
import { eventually } from './support/eventually.ts';
import { ollamaStandIn, type StandInModel } from './support/ollamaStandIn.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-local-run-')));
claudeStandIn(work, "console.log('ok');\n");
const server = await ollamaStandIn();
fs.mkdirSync(path.join(work, 'fenmyr'), { recursive: true });
fs.writeFileSync(path.join(work, 'fenmyr', 'local-server.json'), JSON.stringify({ address: server.address }));

type LocalModels = typeof import('../src/host/localModels.ts');
const main = await import('../src/host/localModels.ts');
const { listLocal, localRun, serverState, serverAddress } = main;
const { parseChoice, listModels } = await import('../src/host/models.ts');
assert.strictEqual(serverAddress().host, new URL(server.address).host, 'the stand-in, never a real server');
// a copy of the module that has kept no list, for a case that needs another one
let copies = 0;
const unused = (): Promise<LocalModels> => import(`../src/host/localModels.ts?copy=${++copies}`);

const GB = 1e9;
const small = LOCAL_FIGURES.classes['12gb'].window,
  large = LOCAL_FIGURES.classes['24gb'].window;
const models: StandInModel[] = [
  {
    tag: 'qwen:27b',
    bytes: 17 * GB,
    params: '27.3B',
    quant: 'Q4_K_M',
    window: 128_000,
    can: ['completion', 'vision', 'thinking'],
  },
  { tag: 'tiny:135m', bytes: 5 * GB, params: '137M', quant: 'F16', window: 3_999 },
  { tag: 'least:1b', bytes: GB, window: 4_000 },
  { tag: 'edge:10g', bytes: 10 * GB, window: 128_000 },
  { tag: 'short:30g', bytes: 30 * GB, window: 6_000 },
  { tag: 'mute:1b', bytes: GB },
  { tag: 'embed:1b', can: ['embedding'] },
  { tag: 'gpt-oss:120b-cloud', cloud: true },
  { tag: 'remote:7b', cloud: true },
];
const contexts = {
  'edge:10g': small,
  'least:1b': 4_000,
  'mute:1b': small,
  'qwen:27b': large,
  'short:30g': 6_000,
  'tiny:135m': 3_999,
};
const byId = (list: ModelEntry[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));
const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
const asked = (at: string) => server.sent().filter(one => one.path === at).length;
const chosen = (id: unknown) => ({ provider: 'ollama', id });
const refused = (code: ErrorCode) => (e: unknown) => {
  assert.ok(e instanceof HostError, String(e));
  assert.strictEqual(e.code, code, e.message);
  return true;
};
const jobs = Object.keys(LOCAL_JOBS).filter((job): job is MyraJob => Object.hasOwn(LOCAL_JOBS, job));
const claudes = jobs.filter(job => LOCAL_JOBS[job] === 'claude');
const opus = { provider: 'claude-code', id: 'opus' };
const damaged: [string, unknown][] = [
  ['no id', { provider: 'ollama' }],
  ['a number for an id', chosen(5)],
  ['an effort', { ...chosen('qwen:27b'), effort: 'high' }],
  ['a later provider', { provider: 'llamacpp', id: 'qwen:27b' }],
  ['a damaged provider', { provider: ['ollama'], id: 'qwen:27b' }],
];

const c = checks({
  before: async () => {
    await server.mode('ok');
    server.models(models);
  },
  after: () => server.letGo(),
});

await c.check('a server that is off lists nothing, and Claude Code’s models are still listed', async () => {
  await server.mode('off');
  assert.deepStrictEqual(await listLocal(), []);
  const all = await listModels();
  assert.strictEqual(all.length, 2);
  assert.strictEqual(all[0]?.provider, 'claude-code');
  assert.ok(all[0].models.length > 0);
  assert.deepStrictEqual(all[1], { provider: 'ollama', name: 'Ollama', models: [] });
});
for (const mode of ['hang', 'slow', 'huge'] as const)
  await c.check(`a server that is ${mode} lists nothing within 2.5 seconds`, async () => {
    await server.mode(mode);
    const from = Date.now();
    assert.deepStrictEqual(await listLocal(), []);
    const took = Date.now() - from;
    assert.ok(took < 2_500, `${took} ms`);
  });
await c.check('a server that doesn’t answer is no-server', async () => {
  for (const mode of ['off', 'hang'] as const) {
    await server.mode(mode);
    await assert.rejects(localRun(chosen('qwen:27b'), 'rewrite'), refused('no-server'), mode);
  }
});
await c.check('no choice and Claude’s are no local run, and the server is not asked', async () => {
  const from = server.sent().length;
  for (const job of jobs) {
    assert.strictEqual(await localRun(undefined, job), undefined);
    assert.strictEqual(await localRun(opus, job), undefined);
  }
  assert.strictEqual(server.sent().length, from);
});
await c.check('a job that is Claude’s is not-local before the server is asked', async () => {
  const from = server.sent().length;
  for (const job of claudes)
    for (const choice of [chosen('qwen:27b'), { provider: 'llamacpp', id: 'm' }])
      await assert.rejects(localRun(choice, job), refused('not-local'), job);
  assert.strictEqual(server.sent().length, from);
});
await c.check('a server that didn’t answer is asked again, and two calls at once ask it once', async () => {
  const fresh = await unused();
  await server.mode('off');
  assert.deepStrictEqual(await fresh.listLocal(), []);
  await server.mode('ok');
  const from = asked('/api/tags');
  const [one, two] = await Promise.all([fresh.listLocal(), fresh.listLocal()]);
  assert.strictEqual(one.length, 6);
  assert.deepStrictEqual(two, one);
  assert.deepStrictEqual(await fresh.listLocal(), one);
  assert.strictEqual(asked('/api/tags'), from + 1);
});
await c.check('the list leaves out embedding models and the cloud’s, and holds each window', async () => {
  const list = byId(await listLocal());
  assert.deepStrictEqual(Object.fromEntries(list.map(m => [m.id, m.context])), contexts);
});
await c.check('an entry says what the model is', async () => {
  const list = await listLocal();
  const entry = (id: string) => plain(list.find(m => m.id === id));
  assert.deepStrictEqual(entry('qwen:27b'), {
    id: 'qwen:27b',
    name: 'qwen:27b',
    efforts: [],
    context: large,
    sees: true,
    thinks: true,
    bytes: 17 * GB,
    quant: 'Q4_K_M',
    params: 27.3,
  });
  assert.deepStrictEqual(entry('tiny:135m'), {
    id: 'tiny:135m',
    name: 'tiny:135m',
    efforts: [],
    context: 3_999,
    bytes: 5 * GB,
    quant: 'F16',
    params: 0.137,
  });
});
await c.check('Ollama is listed after Claude Code, with its models', async () => {
  const all = await listModels();
  assert.strictEqual(all[0]?.provider, 'claude-code');
  assert.deepStrictEqual(all[1], { provider: 'ollama', name: 'Ollama', models: await listLocal() });
});
await c.check('a damaged choice and a model the server doesn’t list are no-model', async () => {
  for (const [what, choice] of damaged) await assert.rejects(localRun(choice, 'rewrite'), refused('no-model'), what);
  for (const id of ['gone:1b', 'embed:1b', 'gpt-oss:120b-cloud', 'remote:7b', 'opus'])
    await assert.rejects(localRun(chosen(id), 'rewrite'), refused('no-model'), id);
});
await c.check('a server that lists no model is no-model', async () => {
  server.models([]);
  await assert.rejects((await unused()).localRun(chosen('qwen:27b'), 'rewrite'), refused('no-model'));
});
await c.check('a model that may take the job is given back', async () => {
  const list = await listLocal();
  for (const id of ['qwen:27b', 'least:1b', 'mute:1b'])
    assert.deepStrictEqual(
      await localRun(chosen(id), 'rewrite'),
      list.find(m => m.id === id),
      id,
    );
});
await c.check('a model that may not is not-local', async () => {
  await assert.rejects(localRun(chosen('tiny:135m'), 'rewrite'), refused('not-local'));
  for (const id of Object.keys(contexts)) await assert.rejects(localRun(chosen(id), 'ask'), refused('not-local'), id);
});
await c.check('the server’s state is asked every time', async () => {
  const from = asked('/api/tags');
  const state = await serverState();
  assert.strictEqual(new URL(state.address).host, new URL(server.address).host);
  assert.deepStrictEqual({ answers: state.answers, models: state.models }, { answers: true, models: 6 });
  server.models([{ tag: 'one:1b' }]);
  assert.strictEqual((await serverState()).models, 1);
  assert.strictEqual(asked('/api/tags'), from + 2);
  await server.mode('off');
  const off = await serverState();
  assert.deepStrictEqual({ answers: off.answers, models: off.models }, { answers: false, models: 0 });
});
await c.check('parseChoice gives Claude’s choice and throws for any other', async () => {
  for (const job of jobs) {
    assert.deepStrictEqual(plain(await parseChoice(opus, job)), opus);
    for (const [what, choice] of [...damaged, ['a model that could run', chosen('qwen:27b')] as const])
      await assert.rejects(async () => parseChoice(choice, job), HostError, `${job}, ${what}`);
  }
});
const pointAt = (address: string) =>
  fs.writeFileSync(path.join(work, 'fenmyr', 'local-server.json'), JSON.stringify({ address }));
// the clock moved on, so a list that was kept has run out
let later = 0;
const now = Date.now;
async function movedOn(run: () => Promise<void>) {
  Date.now = () => now() + later;
  try {
    await run();
  } finally {
    Date.now = now;
  }
}
// a server of the test's own, for answers the stand-in doesn't give
async function own(answer: (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void) {
  const made = http.createServer((req, res) => {
    res.shouldKeepAlive = false;
    let body = '';
    req.on('data', part => {
      body += String(part);
    });
    req.on('end', () => answer(req, res, body));
  });
  await new Promise<void>(resolve => made.listen(0, '127.0.0.1', resolve));
  const at = made.address();
  assert.ok(at !== null && typeof at === 'object');
  return {
    address: `http://127.0.0.1:${at.port}`,
    close: () => {
      made.closeAllConnections();
      made.close();
    },
  };
}
const json = (res: http.ServerResponse, status: number, value: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(value));
};

await c.check('a model the server refuses to show is left out, and the rest are listed', async () => {
  const s = await own((req, res, body) => {
    if (req.url === '/api/tags') return json(res, 200, { models: [{ name: 'here:1b' }, { name: 'went:1b' }] });
    if (body.includes('went:1b')) return json(res, 404, { error: "model 'went:1b' not found" });
    json(res, 200, { capabilities: ['completion'] });
  });
  try {
    pointAt(s.address);
    const fresh = await unused();
    assert.deepStrictEqual(
      (await fresh.listLocal()).map(m => m.id),
      ['here:1b'],
    );
    const state = await fresh.serverState();
    assert.deepStrictEqual({ answers: state.answers, models: state.models }, { answers: true, models: 1 });
  } finally {
    pointAt(server.address);
    s.close();
  }
});
await c.check('the list is asked for again after 10 seconds, and at once when the address changed', () =>
  movedOn(async () => {
    const other = await ollamaStandIn();
    other.models([{ tag: 'there:1b' }]);
    try {
      const fresh = await unused(),
        from = asked('/api/tags');
      later = 0;
      await fresh.listLocal();
      later = 8_000;
      await fresh.listLocal();
      assert.strictEqual(asked('/api/tags'), from + 1, 'kept');
      later = 10_500;
      await fresh.listLocal();
      assert.strictEqual(asked('/api/tags'), from + 2, 'run out');
      pointAt(other.address);
      assert.deepStrictEqual(
        (await fresh.listLocal()).map(m => m.id),
        ['there:1b'],
      );
    } finally {
      pointAt(server.address);
      await other.close();
    }
  }),
);
await c.check('the state’s address and answer are of one server when the address changes meanwhile', async () => {
  let release: (() => void) | undefined;
  const s = await own((req, res) => {
    if (req.url !== '/api/tags') return json(res, 200, { capabilities: ['completion'] });
    release = () => json(res, 200, { models: [{ name: 'here:1b' }] });
  });
  try {
    pointAt(s.address);
    const state = serverState();
    await eventually(() => release !== undefined, true);
    pointAt(server.address);
    release?.();
    assert.deepStrictEqual(await state, { address: s.address, answers: true, models: 1 });
  } finally {
    pointAt(server.address);
    s.close();
  }
});
await c.check('what asks for Claude’s list alone sends the server nothing', () =>
  movedOn(async () => {
    later = 60_000;
    let from = server.sent().length;
    const only = await listModels('claude-code');
    assert.deepStrictEqual(
      only.map(p => p.provider),
      ['claude-code'],
    );
    assert.ok(only[0] && only[0].models.length > 0);
    assert.strictEqual(server.sent().length, from, 'listModels');
    for (const job of jobs) await parseChoice(opus, job);
    assert.strictEqual(server.sent().length, from, 'parseChoice');
    from = server.sent().length;
    assert.deepStrictEqual(await listModels('ollama'), [
      { provider: 'ollama', name: 'Ollama', models: await listLocal() },
    ]);
    assert.ok(server.sent().length > from, 'and Ollama’s is asked of it');
  }),
);
await c.check('nothing here was ever sent to a chat', () => {
  assert.strictEqual(asked('/api/chat'), 0);
});
await server.close();
fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('LOCAL RUN OK');

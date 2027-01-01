// A rewrite on a local model, from the host's own call to the words it gives back: what the server is sent, an answer that
// is cleaned, one more try for one that can't be used, words too long to send, and a stop at each moment. Beside a stand-in
// Ollama and a stand-in Claude Code that writes down when it is started, which it is only for a choice of Claude's. No window.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type ErrorCode, HostError } from '../src/shared/hostError.ts';
import { LOCAL_FIGURES } from '../src/shared/localFigures.ts';
import type { HostEvents } from '../src/shared/ops.ts';
import { checks } from './support/checks.ts';
import { claudeStandIn } from './support/claudeStandIn.ts';
import { eventually } from './support/eventually.ts';
import { ollamaStandIn } from './support/ollamaStandIn.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-local-rewrite-')));
const started = path.join(work, 'started');
claudeStandIn(
  work,
  `require('node:fs').appendFileSync(${JSON.stringify(started)}, 'x');
if (require('node:fs').existsSync(${JSON.stringify(path.join(work, 'hold'))})) setInterval(() => {}, 1000);
else console.log(JSON.stringify({ type: 'result', is_error: false, result: 'From Claude' }));
`,
);
const server = await ollamaStandIn();
server.models([{ tag: 'small:4b', window: 32_000 }]);
fs.mkdirSync(path.join(work, 'fenmyr'), { recursive: true });
fs.writeFileSync(path.join(work, 'fenmyr', 'local-server.json'), JSON.stringify({ address: server.address }));
const { serverAddress } = await import('../src/host/localModels.ts');
assert.strictEqual(serverAddress().host, new URL(server.address).host, 'the stand-in, never a real server');
const { rewrite, askStop } = await import('../src/host/claude.ts');

const LOCAL = { provider: 'ollama', id: 'small:4b' };
const WORDS = 'The ferry to Halden leaves at 14:30 on Tuesday.';
const asked = {
  text: WORDS,
  how: 'Make it shorter',
  title: 'Timetable',
  around: `BOTH SIDES ${WORDS} BOTH SIDES`,
  before: 'WORDS BEFORE ',
  after: ' WORDS AFTER',
  myraModel: LOCAL,
};
let told: HostEvents['localModel'][] = [];
const run = (more: Partial<Record<keyof typeof asked | 'id', unknown>> = {}) =>
  rewrite({ ...asked, ...more }, state => told.push(state));
const coded = (code: ErrorCode) => (e: unknown) => {
  assert.ok(e instanceof HostError, String(e));
  assert.strictEqual(e.code, code, e.message);
  return true;
};
let from = 0;
const chats = () =>
  server
    .sent()
    .slice(from)
    .filter(r => r.path === '/api/chat');
const claudeRan = () => fs.existsSync(started);

const c = checks({
  before: async () => {
    await server.mode('ok');
    server.replies();
    server.reply('The Halden ferry leaves at 14:30 on Tuesday.');
    fs.rmSync(started, { force: true });
    fs.rmSync(path.join(work, 'hold'), { force: true });
    told = [];
    from = server.sent().length;
  },
  after: () => server.letGo(),
});

await c.check('the model is sent the words, what is wanted and each side once, and its answer comes back', async () => {
  assert.strictEqual(await run(), 'The Halden ferry leaves at 14:30 on Tuesday.');
  assert.strictEqual(chats().length, 1);
  const sent = JSON.stringify(chats()[0]?.body);
  for (const part of [WORDS, asked.how, asked.title, asked.before, asked.after])
    assert.strictEqual(sent.split(part).length, 2, part);
  assert.ok(!sent.includes('BOTH SIDES'), 'what is meant for Claude stays here');
  assert.ok(!claudeRan());
});
await c.check('what a small model wraps its answer in is taken off', async () => {
  server.reply('Here is the rewritten text:\n\n"The ferry leaves at 14:30."');
  assert.strictEqual(await run(), 'The ferry leaves at 14:30.');
});
for (const [what, bad] of [
  ['an empty answer', { text: ' \n' }],
  ['one that stopped at the cap', { text: 'The ferry to', cut: true }],
  ['one far too long', { text: 'The ferry leaves. '.repeat(40) }],
] as const) {
  await c.check(`${what} is asked for once more`, async () => {
    server.replies(bad);
    assert.strictEqual(await run(), 'The Halden ferry leaves at 14:30 on Tuesday.');
    assert.strictEqual(chats().length, 2);
  });
  await c.check(`${what} twice is bad-reply, and Claude is not asked`, async () => {
    server.replies(bad, bad);
    await assert.rejects(run(), coded('bad-reply'));
    assert.strictEqual(chats().length, 2);
    assert.ok(!claudeRan());
  });
}
await c.check('words too long for the model are not-sent, and nothing is', async () => {
  const { answer } = LOCAL_FIGURES.jobs.rewrite;
  await assert.rejects(run({ text: 'word '.repeat(answer) }), (e: unknown) => {
    assert.ok(e instanceof HostError);
    assert.deepStrictEqual([e.code, e.message], ['not-sent', "That's too long for small:4b."]);
    return true;
  });
  assert.strictEqual(chats().length, 0);
});
for (const mode of ['drop', 'cut-clean', 'late-error', 'no-memory'] as const)
  await c.check(`a server that gives no whole answer (${mode}) is failed, with no second try`, async () => {
    await server.mode(mode);
    await assert.rejects(run(), coded('failed'));
    assert.strictEqual(chats().length, 1);
    assert.ok(!claudeRan());
  });
await c.check(
  'a stop while the model loads hangs up, says it is loading no more, and there is no second try',
  async () => {
    await server.mode('loading');
    const hungUp = server.stopped(),
      ends = assert.rejects(run({ id: 'r1' }), coded('failed'));
    await eventually(() => chats().length, 1, { label: 'the chat' });
    assert.ok(askStop('r1'), 'it is there to stop');
    await ends;
    await eventually(() => server.stopped(), hungUp + 1, { label: 'the server was hung up on' });
    assert.deepStrictEqual(
      told.map(t => t.state),
      ['loading', 'ready'],
    );
    assert.strictEqual(chats().length, 1);
    assert.ok(!askStop('r1'), 'and then there is none');
  },
);
await c.check('a stop during the second try ends it, and there is no third', async () => {
  await server.mode('loading');
  server.replies({ text: '' });
  const ends = assert.rejects(run({ id: 'r4' }), coded('failed'));
  await eventually(() => chats().length, 1, { label: 'the first chat' });
  server.letGo();
  await eventually(() => chats().length, 2, { label: 'the second chat' });
  assert.ok(askStop('r4'));
  await ends;
  assert.strictEqual(chats().length, 2);
});
await c.check('a stop before the server has said what models it has sends no chat', async () => {
  const ends = assert.rejects(run({ id: 'r2' }), coded('failed'));
  assert.ok(askStop('r2'), 'it is there from the start');
  await ends;
  assert.strictEqual(chats().length, 0);
});
await c.check('a stop that gets here before what it stops is kept for it, and nothing is run', async () => {
  for (const [id, myraModel] of [
    ['soon', LOCAL],
    ['sooner', undefined],
  ] as const) {
    assert.ok(!askStop(id), 'there is none yet');
    await assert.rejects(run({ id, myraModel }));
  }
  assert.strictEqual(chats().length, 0);
  assert.ok(!claudeRan());
  assert.strictEqual(await run({ id: 'soon' }), 'The Halden ferry leaves at 14:30 on Tuesday.', 'it was for one call');
});
await c.check('a stop ends the one it names and no other', async () => {
  await server.mode('loading');
  const ends = assert.rejects(run({ id: 'one' }), coded('failed')),
    other = run({ id: 'two' });
  await eventually(() => chats().length, 1, { label: 'the first chat' });
  askStop('one');
  await ends;
  await eventually(() => chats().length, 2, { label: 'the second chat has its turn' });
  server.letGo();
  assert.strictEqual(await other, 'The Halden ferry leaves at 14:30 on Tuesday.');
});
await c.check('with Claude chosen the server is asked for no chat, and a stop ends Claude Code', async () => {
  assert.strictEqual(await run({ myraModel: undefined }), 'From Claude');
  assert.ok(claudeRan());
  fs.writeFileSync(path.join(work, 'hold'), '');
  fs.rmSync(started);
  const ends = assert.rejects(run({ myraModel: undefined, id: 'r3' }));
  await eventually(claudeRan, true, { label: 'Claude Code started' });
  assert.ok(askStop('r3'));
  await ends;
  assert.strictEqual(chats().length, 0);
});
await c.check('the log has what was sent beside what the server read, and none of the words', async () => {
  await run();
  const log = fs.readFileSync(path.join(work, 'fenmyr', 'logs', 'fenmyr.log'), 'utf8'),
    line: unknown = JSON.parse(log.trim().split('\n').at(-1) ?? '');
  assert.ok(typeof line === 'object' && line !== null && 'estimate' in line && 'read' in line);
  assert.ok(typeof line.estimate === 'number' && line.estimate > 200, String(line.estimate));
  assert.strictEqual(line.read, 18);
  for (const words of ['Halden', 'Timetable', 'WORDS', 'shorter']) assert.ok(!log.includes(words), words);
});
await server.close();
fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('LOCAL REWRITE RUN OK');

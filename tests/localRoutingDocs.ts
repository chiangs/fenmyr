// A rewrite in a doc that the chosen local model can't take, what Myra offers when Claude Code is not there, and the
// local model she remembers from the menu. In the real app beside a stand-in Claude Code and a stand-in Ollama.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { eventually } from './support/eventually.ts';
import {
  type App,
  CAN,
  CHANGED,
  COULD,
  c,
  LOCAL,
  NO_SERVER,
  type Opts,
  Q,
  runOnClaude,
  SHORTER,
  server,
  WORDS,
  withApp,
} from './support/localRoutingKit.ts';
import { pickInMenu } from './support/modelKit.ts';
import { quiet } from './support/settled.ts';

const missing = (lastLocal: boolean): Opts => ({
  claude: false,
  model: null,
  open: 'papers',
  settings: lastLocal ? { lastLocal: LOCAL } : {},
});
const bubbleSays = async (t: App) => {
  await eventually(async () => (await t.bubble()).words !== '', true, { label: 'a line about the rewrite' });
  await quiet(t.page);
  return t.bubble();
};
const usedBefore = { ...missing(true), answers: true };
await withApp('no Claude Code, a model used before: she offers it for a rewrite', usedBefore, async t => {
  await t.rewrite();
  await t.page.locator('#mSay', { hasText: CAN }).waitFor();
  const { words, buttons } = await t.bubble();
  assert.ok(words.endsWith(CAN), words);
  assert.ok(buttons.includes('Run on small:4b'), buttons.join());
  await t.page.locator('#mActs').getByRole('button', { name: 'Run on small:4b' }).click();
  await eventually(async () => (await t.docWords()).trim(), SHORTER, { label: 'the words replaced' });
  assert.strictEqual(t.chats().length, 1);
  assert.strictEqual(await t.saved('myraModel'), null, 'the choice stays as it was');
});
await withApp('no Claude Code and none used before: she says one could, with no button', missing(false), async t => {
  await t.rewrite();
  await t.page.locator('#mSay', { hasText: COULD }).waitFor();
  const { words, buttons } = await t.bubble();
  assert.ok(words.endsWith(COULD), words);
  assert.deepStrictEqual(
    buttons.filter(b => b.startsWith('Run')),
    [],
  );
});
for (const used of [true, false]) {
  await withApp(
    `no Claude Code and the server off${used ? ', a model used before' : ''}: she says neither`,
    missing(used),
    async t => {
      await t.rewrite();
      const { words, buttons } = await bubbleSays(t);
      assert.ok(!words.includes(CAN) && !words.includes(COULD), words);
      assert.deepStrictEqual(
        buttons.filter(b => b.startsWith('Run')),
        [],
      );
    },
    () => server.mode('off'),
  );
  await withApp(
    `no Claude Code${used ? ', a model used before' : ''}: a question in the chat gets neither`,
    { ...missing(used), open: 'one' },
    async t => {
      await t.openChat();
      await t.ask(Q);
      const { words, buttons } = await t.last();
      assert.ok(!words.includes(CAN) && !words.includes(COULD), words);
      assert.deepStrictEqual(
        buttons.filter(b => b.startsWith('Run')),
        [],
      );
    },
  );
}

const offered = async (t: App) => {
  await t.rewrite();
  await t.page.locator('#mActs button', { hasText: 'Run on Claude' }).waitFor();
  assert.deepStrictEqual(await t.bubble(), { words: NO_SERVER, buttons: ['Run on Claude'] });
  assert.deepStrictEqual(t.started(), []);
};
await withApp(
  'a rewrite gets the line, and the press replaces those words once',
  { open: 'papers' },
  async t => {
    fs.writeFileSync(path.join(t.data, 'standin', 'reply.json'), 'A fox jumps.');
    await offered(t);
    await runOnClaude(t, '#mActs');
    await eventually(async () => (await t.docWords()).trim(), 'A fox jumps.', { label: 'the words replaced' });
    await quiet(t.page);
    assert.strictEqual(t.started().length, 1);
    assert.ok((await t.stand?.sentAbout(WORDS)) !== undefined, 'with those words');
    assert.deepStrictEqual(await t.saved('myraModel'), LOCAL);
  },
  () => server.mode('off'),
);
await withApp(
  'words changed before the press: nothing starts and she says so',
  { open: 'papers' },
  async t => {
    await offered(t);
    await t.page.locator('#dvBody .ProseMirror').focus();
    await t.page.keyboard.press('Control+Home');
    await t.page.keyboard.press('Shift+End');
    await t.page.keyboard.type('Other words altogether.');
    await runOnClaude(t, '#mActs');
    await t.page.locator('#mSay', { hasText: CHANGED }).waitFor();
    await quiet(t.page);
    assert.deepStrictEqual(t.started(), []);
    assert.strictEqual((await t.docWords()).trim(), 'Other words altogether.');
  },
  () => server.mode('off'),
);

await withApp('picking a local model remembers it, and picking Default leaves that', { model: null }, async t => {
  await t.openChat();
  assert.strictEqual(await t.saved('lastLocal'), null);
  const pick = async (name: string) => {
    await pickInMenu(t.page, name);
    await quiet(t.page);
  };
  await pick('small:4b');
  assert.deepStrictEqual(await t.saved('myraModel'), LOCAL);
  assert.deepStrictEqual(await t.saved('lastLocal'), LOCAL);
  await pick('Default');
  assert.strictEqual(await t.saved('myraModel'), null);
  assert.deepStrictEqual(await t.saved('lastLocal'), LOCAL);
});

await server.close();
c.done();
console.log('LOCAL ROUTING DOCS OK');

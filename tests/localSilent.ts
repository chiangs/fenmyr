// With no choice and with Claude's, a question and a rewrite go to Claude Code and the local server is sent nothing from
// the moment they are asked until they are answered, so a server that hangs holds neither up. In the real app, beside a
// stand-in Claude Code and a stand-in Ollama that answers nothing from the start.
import assert from 'node:assert';
import { replyBoard } from './fixtures/boards.ts';
import { askStandIn } from './support/askStandIn.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { SONNET } from './support/modelNames.ts';
import { ollamaStandIn } from './support/ollamaStandIn.ts';
import { quiet, still } from './support/settled.ts';

const server = await ollamaStandIn();
await server.mode('hang');

// the app, once its start-up has asked the local server for its models and given up, so what is sent after is the call's
async function start(myraModel: unknown) {
  const l = await launch({
    boards: [replyBoard('local', 'Local')],
    open: 'local',
    claude: true,
    ollama: server.address,
    settings: { chatKeep: 'board', ...(myraModel === undefined ? {} : { myraModel }) },
  });
  const claude = askStandIn(l);
  await eventually(() => server.sent().length > 0, true, { label: 'the start-up list asked of the stand-in' });
  await quiet(l.page);
  return { ...l, ...claude };
}

const c = checks();
for (const [who, myraModel] of [
  ['no choice', undefined],
  ['Claude’s Sonnet', { provider: 'claude-code', id: SONNET.id }],
] as const) {
  await c.check(`a question with ${who} sends the local server nothing`, async () => {
    const before = server.sent().length;
    const t = await start(myraModel);
    try {
      assert.ok(server.sent().length > before);
      await t.page.click('#mPill');
      await t.page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
      await still(t.page);
      await quiet(t.page);
      const from = server.sent().length;
      await t.sendAndWait('sort these');
      await quiet(t.page);
      assert.deepStrictEqual(server.sent().slice(from), []);
    } finally {
      await t.close();
    }
  });
  // with no chat opened, so the check of a saved model runs as part of this call
  await c.check(`a rewrite with ${who} sends the local server nothing`, async () => {
    const t = await start(myraModel);
    try {
      const from = server.sent().length;
      await t.page.evaluate(() => window.Fenmyr.rewrite('Hi', 'shorter', '', ''));
      await quiet(t.page);
      assert.strictEqual(t.started().length, 1, 'Claude Code answered it');
      assert.deepStrictEqual(server.sent().slice(from), []);
    } finally {
      await t.close();
    }
  });
}
// the menu asks for every provider's models, which waits for the silent server, and a call's refresh for Claude's alone
await c.check('a list that was asked for earlier and comes later does not replace a newer one', async () => {
  const t = await start({ provider: 'claude-code', id: SONNET.id });
  try {
    await t.page.click('#mPill');
    await t.page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
    await still(t.page);
    await quiet(t.page);
    await t.page.evaluate(id => {
      const listed = (name: string) => [
        { provider: 'claude-code' as const, name: 'Claude Code', models: [{ id, name, efforts: [] }] },
      ];
      window.Fenmyr.models = only =>
        only
          ? Promise.resolve(listed('Newer'))
          : new Promise(res => {
              document.addEventListener('late-list', () => res(listed('Older')), { once: true });
            });
    }, SONNET.id);
    await t.page.click('#mcModel');
    await t.page.evaluate(() => window.Fenmyr.rewrite('Hi', 'shorter', '', ''));
    const pill = () => t.page.locator('#mcModelText').textContent();
    assert.strictEqual(await pill(), 'Newer');
    await t.page.evaluate(() => document.dispatchEvent(new Event('late-list')));
    await t.page.waitForSelector('#mcModelMenu');
    assert.strictEqual(await pill(), 'Newer', 'and the menu it opened reads the newer one');
  } finally {
    await t.close();
  }
});
await server.close();
c.done();
console.log('LOCAL SILENT OK');

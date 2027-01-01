// A choice of a local model stays one on the page, in the real app beside a stand-in Claude Code and a stand-in Ollama
// server: one that is gone, one that was damaged and one whose server is off are all kept, Myra says which, and nothing she
// is asked reaches Claude. No choice at all would run on Claude, so clearing one would send the board there.
import assert from 'node:assert';
import { replyBoard } from './fixtures/boards.ts';
import { askStandIn } from './support/askStandIn.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { ollamaStandIn } from './support/ollamaStandIn.ts';
import { still } from './support/settled.ts';

const server = await ollamaStandIn();
server.models([{ tag: 'small:4b', window: 8_000 }]);

const c = checks();
async function withChoice(myraModel: unknown, run: (t: Awaited<ReturnType<typeof start>>) => Promise<void>) {
  const t = await start(myraModel);
  try {
    await run(t);
    assert.deepStrictEqual(t.started(), [], 'Claude Code was never started');
    assert.ok(!server.sent().some(r => r.path === '/api/chat'), 'and no local model was asked yet');
  } finally {
    await t.close();
  }
}
async function start(myraModel: unknown) {
  const l = await launch({
    boards: [replyBoard('local', 'Local')],
    open: 'local',
    claude: true,
    ollama: server.address,
    settings: { chatKeep: 'board', myraModel },
  });
  const { page } = l;
  const { send, started } = askStandIn(l);
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
  await still(page);
  const lines = page.locator('#mcList .mc-msg.myra:not(.typing)');
  return {
    close: l.close,
    started,
    said: (words: string) => lines.filter({ hasText: words }).waitFor(),
    pill: () => page.locator('#mcModelText').textContent(),
    tip: () => page.locator('#mcModel').getAttribute('data-tip'),
    // the row the keyboard is on as her model menu opens
    async startsOn() {
      await page.click('#mcModel');
      await page.waitForSelector('#mcModelMenu');
      return page.evaluate(() => document.activeElement?.querySelector('.mm-name')?.textContent);
    },
    saved: () => page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}').myraModel),
    // asks, and waits for the line that answers, whatever it says
    async ask(q: string) {
      const before = await lines.count();
      await send(q);
      await page.waitForFunction(
        n =>
          document.querySelectorAll('#mcList .mc-msg.myra:not(.typing)').length > n &&
          !document.querySelector('#mcList .mc-msg.typing'),
        before,
      );
    },
  };
}

await c.check('a local model that is gone stays chosen, and she says so', async () => {
  const gone = { provider: 'ollama', id: 'gone:7b' };
  await withChoice(gone, async t => {
    await t.said('Ollama no longer has gone:7b');
    assert.strictEqual(await t.pill(), 'gone:7b');
    await t.ask('sort these');
    assert.deepStrictEqual(await t.saved(), gone);
  });
});
await c.check('a damaged local choice names no model, stays local, and she says so', async () => {
  for (const damaged of [
    { provider: 'ollama', id: 'small:4b', effort: 'high' },
    { provider: 'later', id: 'm' },
  ])
    await withChoice(damaged, async t => {
      await t.said('I can’t tell which local model you picked');
      assert.strictEqual(await t.pill(), 'Pick a model');
      await t.ask('sort these');
      assert.strictEqual(await t.pill(), 'Pick a model');
      assert.strictEqual(await t.tip(), 'Pick a model', 'and nothing of Claude’s settings');
      assert.strictEqual(await t.startsOn(), 'More models', 'the menu’s keyboard doesn’t start on one of Claude’s');
    });
});
await c.check('a local model that is there is left as it is', async () => {
  const there = { provider: 'ollama', id: 'small:4b' };
  await withChoice(there, async t => {
    await t.ask('sort these');
    assert.strictEqual(await t.pill(), 'small:4b');
    assert.deepStrictEqual(await t.saved(), there);
  });
});
await c.check('with the server off, a local choice stays and the question is not sent anywhere', async () => {
  await server.mode('off');
  const there = { provider: 'ollama', id: 'small:4b' };
  await withChoice(there, async t => {
    await t.ask('sort these');
    assert.deepStrictEqual(await t.saved(), there);
  });
});
await server.close();
c.done();
console.log('LOCAL CHOSEN OK');

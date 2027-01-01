// A rewrite in a doc on the chosen local model, in the real app beside a stand-in Ollama and a stand-in Claude Code: the
// words replaced, her line that names the model, what shows while the model loads, and a bad answer. Also Stop, which
// Myra's button in the doc becomes while she works, with Claude as with a local model.
import assert from 'node:assert';
import fs from 'node:fs';
import { alive } from './support/buildStandIn.ts';
import { eventually } from './support/eventually.ts';
import {
  type App,
  c,
  LOCAL,
  type Opts,
  OTHER,
  runOnClaude,
  SHORTER,
  server,
  WORDS,
  withApp,
} from './support/localRoutingKit.ts';
import { quiet } from './support/settled.ts';

const local: Opts = { open: 'papers', answers: true };
const words = async (t: App) => (await t.docWords()).trim();
const replaced = (t: App, by: string) => eventually(() => words(t), by, { label: 'the words replaced' });
const foot = (t: App) => t.page.locator('#dvBusy').innerText();
const button = (t: App, where = '#dvTools') =>
  t.page.locator(`${where} .dt-myra`).evaluate(b => ({
    name: b.getAttribute('aria-label'),
    icon: Number(getComputedStyle(b.querySelector('svg') ?? b).opacity),
    square: Number(getComputedStyle(b.querySelector('.ms-stop') ?? b).opacity),
  }));
// how far the middle of the square is from the middle of the icon it stands for
const offCentre = (t: App, where: string) =>
  t.page.locator(`${where} .dt-myra`).evaluate(b => {
    const middle = (sel: string) => {
      const r = b.querySelector(sel)?.getBoundingClientRect();
      return r ? [r.x + r.width / 2, r.y + r.height / 2] : [0, 0];
    };
    // the icon is drawn small while it is hidden, and about its own middle
    const [ix = 0, iy = 0] = middle('svg'),
      [sx = 0, sy = 0] = middle('.ms-stop');
    return Math.max(Math.abs(ix - sx), Math.abs(iy - sy));
  });
const ASKS = { name: 'Ask Myra about your selection', icon: 1, square: 0 };
const STOPS = { name: 'Stop', icon: 0, square: 1 };

await withApp('the words are replaced, she names the model, and Undo brings them back', local, async t => {
  await t.rewrite();
  await replaced(t, SHORTER);
  await quiet(t.page);
  assert.strictEqual(
    (await t.bubble()).words,
    'Rewritten by small:4b, on this computer ✦ Undo brings back your words.',
  );
  assert.deepStrictEqual([await foot(t), await button(t)], ['', ASKS]);
  assert.strictEqual(t.chats().length, 1);
  assert.ok(JSON.stringify(t.chats()[0]?.body).includes(WORDS));
  assert.deepStrictEqual(t.started(), [], 'and nothing went to Claude');
  await t.page.locator('#mActs').getByRole('button', { name: 'Undo' }).click();
  await replaced(t, WORDS);
});

// asks for a rewrite that waits for its model to load, and then does what ends it
const loading = (name: string, run: (t: App) => Promise<void>) =>
  withApp(
    name,
    local,
    async t => {
      const from = server.stopped();
      await t.rewrite();
      await eventually(() => foot(t), 'Loading small:4b…', { label: 'the foot of the doc' });
      await quiet(t.page);
      assert.deepStrictEqual(await button(t), STOPS);
      await run(t);
      // the stand-in answers only once it has seen the host hang up, which a slow host does late
      if ((await words(t)) !== SHORTER)
        await eventually(() => server.stopped(), from + 1, { label: 'the server was hung up on' });
      server.letGo();
      await quiet(t.page);
      assert.deepStrictEqual([await foot(t), await button(t)], ['', ASKS], 'as it was before');
      assert.ok(t.chats().length <= 1, 'asked for once');
      assert.deepStrictEqual(t.started(), []);
    },
    () => server.mode('loading'),
  );
await loading('while the model loads the foot says so, and then that she is rewriting', async t => {
  await t.page.evaluate(() => window.__fenmyrEvent?.('localModel', { state: 'ready', model: 'small:4b' }));
  assert.strictEqual(await foot(t), 'Myra is rewriting…');
  server.letGo();
  await replaced(t, SHORTER);
});
const unchanged = async (t: App) => {
  assert.deepStrictEqual([await foot(t), (await button(t)).name], ['', ASKS.name], 'at once');
  assert.strictEqual(await words(t), WORDS);
  assert.strictEqual((await t.bubble()).words, '', 'and she says nothing of it');
};
await loading('Stop in the toolbar ends it, and the doc stays as it was', async t => {
  await t.page.click('#dvTools .dt-myra');
  await unchanged(t);
});
await loading('the button over the selected words is Stop too', async t => {
  await t.page.locator('#dvBody .ProseMirror').focus();
  await quiet(t.page);
  assert.deepStrictEqual(await button(t, '#dvBubble'), STOPS);
  for (const bar of ['#dvBubble', '#dvTools']) assert.ok((await offCentre(t, bar)) < 0.3, `centred in ${bar}`);
  assert.strictEqual((await t.page.locator('#dvBubble .dt-name').innerText()).trim(), 'Stop');
  await t.page.click('#dvBubble .dt-myra');
  await unchanged(t);
  assert.strictEqual((await t.page.locator('#dvBubble .dt-name').innerText()).trim(), 'Myra');
});
await loading('the shortcut ends it from the doc, and is the editor’s own again afterwards', async t => {
  await t.page.locator('#dvBody .ProseMirror').focus();
  await t.page.keyboard.press('Control+.');
  await unchanged(t);
  const raised = t.page.locator('#dvBody .ProseMirror sup');
  assert.strictEqual(await raised.count(), 0);
  await t.page.keyboard.press('Control+.');
  assert.strictEqual(await raised.count(), 1);
});
await loading('Stop in the chat ends it, and she says so there', async t => {
  // the doc covers her pill
  await t.page.evaluate(() => document.getElementById('mPill')?.click());
  await t.page.locator('#myra.chat').waitFor();
  await quiet(t.page);
  const heardFrom = async (state: string) => {
    await t.page.evaluate(x => window.__fenmyrEvent?.('localModel', { state: x, model: 'small:4b' }), state);
    return (await t.page.locator('#dvBusy').getAttribute('aria-live')) === 'off' ? 'the chat' : 'the doc';
  };
  assert.strictEqual(await heardFrom('ready'), 'the chat', 'and not twice');
  // a doc takes the whole of a narrow window, and the open chat is hidden behind it
  await t.page.setViewportSize({ width: 390, height: 800 });
  await quiet(t.page);
  assert.strictEqual(await heardFrom('loading'), 'the doc');
  await t.page.setViewportSize({ width: 1440, height: 900 });
  await quiet(t.page);
  await t.page.click('#mcForm .mc-send');
  await t.lines.filter({ hasText: 'Okay, I’ve stopped.' }).waitFor();
  assert.strictEqual(await words(t), WORDS);
});
await loading('closing the doc ends it, and she says the doc was left', async t => {
  await t.page.click('#dvBack');
  assert.strictEqual((await t.bubble()).words, 'That doc was closed before I finished, so I left it as it was.');
  const body = await t.page.evaluate(() => {
    const card = window.__fenmyr.curBoard().cards.find(k => k.id === 'd1');
    return card?.type === 'doc' ? card.body : undefined;
  });
  assert.strictEqual(body, WORDS);
  await t.page.locator('#cards [data-id="d1"]').dblclick();
  await t.page.locator('#docview.on .ProseMirror').waitFor();
});

await loading('another doc opened in its place ends it, and neither doc changes', async t => {
  await t.page.locator('#cards [data-id="d2"]').dblclick();
  await eventually(() => words(t), OTHER, { label: 'the other doc' });
  assert.strictEqual((await t.bubble()).words, 'That doc was closed before I finished, so I left it as it was.');
  const bodies = await t.page.evaluate(() =>
    window.__fenmyr.curBoard().cards.map(k => (k.type === 'doc' ? k.body : undefined)),
  );
  assert.deepStrictEqual(bodies, [WORDS, OTHER]);
});
await withApp(
  'Stop while she looks for a local model to offer: she says nothing more',
  { claude: false, model: null, open: 'papers', settings: { lastLocal: LOCAL } },
  async t => {
    await t.rewrite();
    await t.page.waitForFunction(() => {
      const waits = window.__fenmyr.pendingOps();
      return waits.includes('models') && !waits.includes('rewrite');
    });
    await t.page.click('#dvTools .dt-myra');
    await quiet(t.page);
    await unchanged(t);
  },
  () => server.mode('hang'),
);

await withApp('Stop ends Claude Code too', { model: null, open: 'papers' }, async t => {
  const hold = t.stand?.hold ?? '';
  fs.writeFileSync(hold, '');
  await t.rewrite('make it slow');
  await eventually(() => t.stand?.started().length, 1, { label: 'Claude Code started' });
  const pid = t.stand?.started()[0]?.pid ?? 0;
  assert.ok(alive(pid));
  await quiet(t.page);
  assert.deepStrictEqual([await foot(t), await button(t)], ['Myra is rewriting…', STOPS]);
  await t.page.click('#dvTools .dt-myra');
  await unchanged(t);
  await eventually(() => alive(pid), false, { label: 'its process ended' });
  fs.rmSync(hold);
  await quiet(t.page);
  await unchanged(t);
});
await withApp('with Claude her line names no model', { model: null, open: 'papers' }, async t => {
  t.stand?.reply({ say: 'By Claude.' });
  await t.rewrite();
  await eventually(async () => (await words(t)).includes('By Claude.'), true, { label: 'the words replaced' });
  await quiet(t.page);
  assert.strictEqual((await t.bubble()).words, 'Rewritten ✦ Undo brings back your words.');
});

await withApp('an answer that can’t be used twice: why, and the press runs it on Claude once', local, async t => {
  server.reply('');
  await t.rewrite();
  const offer = t.page.locator('#mActs button', { hasText: 'Run on Claude' });
  await offer.waitFor();
  assert.match((await t.bubble()).words, /small:4b/);
  assert.strictEqual(t.chats().length, 2);
  assert.deepStrictEqual([await words(t), t.started()], [WORDS, []]);
  await runOnClaude(t, '#mActs');
  await eventually(async () => (await words(t)) !== WORDS, true, { label: 'the words replaced' });
  await quiet(t.page);
  assert.strictEqual((await t.bubble()).words, 'Rewritten ✦ Undo brings back your words.');
  assert.strictEqual(t.started().length, 1);
  assert.strictEqual(t.chats().length, 2);
  assert.deepStrictEqual(await t.saved('myraModel'), LOCAL);
});

await server.close();
c.done();
console.log('LOCAL REWRITE DOC OK');

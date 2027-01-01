// A question the chosen local model can't take, in the real app beside a stand-in Claude Code and a stand-in Ollama:
// Myra says why, and nothing reaches Claude Code unless the person presses a button that names it, for that one call.
// Also a request to sort notes, and what her status line says of the local server.
import assert from 'node:assert';
import fs from 'node:fs';
import { eventually } from './support/eventually.ts';
import {
  type App,
  c,
  LOCAL,
  NOT_LOCAL,
  Q,
  runOnClaude,
  STATES,
  saidLast,
  server,
  withApp,
} from './support/localRoutingKit.ts';
import { quiet } from './support/settled.ts';

for (const state of STATES) {
  await withApp(
    `a question with ${state.name}: the line, then one call on Claude for one press`,
    {},
    async t => {
      await t.openChat();
      await t.ask(Q);
      assert.deepStrictEqual(await t.last(), { words: state.words, buttons: ['Run on Claude'] });
      assert.deepStrictEqual(t.started(), [], 'Claude Code was not started');
      await eventually(t.input, Q, { label: 'the words given back to the empty input' });
      t.stand?.reply({ say: 'Claude’s answer.' });
      await runOnClaude(t, '#mcList');
      await saidLast(t, 'Claude’s answer.');
      await quiet(t.page);
      assert.deepStrictEqual(t.started(), [Q], 'started once, with that question');
      assert.deepStrictEqual(await t.saved('myraModel'), LOCAL, 'the choice stays local');
      assert.strictEqual(await t.page.locator('#mcList .mc-msg.me', { hasText: Q }).count(), 1, 'the line, once');
      assert.strictEqual(await t.input(), '', 'the input is empty afterwards');
      await t.ask('and after that?');
      assert.deepStrictEqual(await t.last(), { words: state.words, buttons: ['Run on Claude'] });
      assert.deepStrictEqual(t.started(), [Q], 'the press was for one call');
    },
    state.set,
  );
  await withApp(
    `a question with ${state.name} and no Claude Code: the line and no button`,
    { claude: false },
    async t => {
      await t.openChat();
      await t.ask(Q);
      assert.deepStrictEqual(await t.last(), { words: state.words, buttons: [] });
      assert.strictEqual(await t.page.getByRole('button', { name: /^Run on/ }).count(), 0);
    },
    state.set,
  );
}

await withApp('words typed while the offer waits stay after the press', {}, async t => {
  await t.openChat();
  await t.ask(Q);
  await eventually(t.input, Q, { label: 'the words given back' });
  await t.page.fill('#mcInput', 'something else');
  await runOnClaude(t, '#mcList');
  await saidLast(t, 'ok');
  await quiet(t.page);
  assert.deepStrictEqual(t.started(), [Q]);
  assert.strictEqual(await t.input(), 'something else');
});

for (const state of STATES) {
  await withApp(
    `offline with ${state.name}: the local model’s own line, and nothing about being offline`,
    {},
    async t => {
      await t.openChat();
      await t.page.context().setOffline(true);
      assert.strictEqual(await t.page.evaluate(() => navigator.onLine), false);
      await t.ask(Q);
      assert.strictEqual((await t.last()).words, state.words);
      const all = await t.page.evaluate(() => document.getElementById('myra')?.textContent ?? '');
      assert.doesNotMatch(all, /You[’']re offline/);
      assert.deepStrictEqual(t.started(), []);
    },
    state.set,
  );
}

await withApp(
  'an offer left in her bubble starts nothing from another board',
  { open: 'papers' },
  async t => {
    await t.rewrite();
    const offer = t.page.locator('#mActs button', { hasText: 'Run on Claude' });
    await offer.waitFor();
    await t.page.click('#dvBack');
    await t.page.locator('#docview:not(.on)').waitFor({ state: 'attached' });
    await t.page.evaluate(() => window.__fenmyr.openBoard('two'));
    await quiet(t.page);
    assert.strictEqual(await offer.isVisible(), true, 'the offer still shows');
    await offer.click();
    await t.page.locator('#mSay', { hasText: 'I offered that on another board.' }).waitFor();
    await quiet(t.page);
    assert.deepStrictEqual(t.started(), []);
  },
  () => server.mode('off'),
);

const places = (t: App) =>
  t.page.evaluate(() => window.__fenmyr.curBoard().cards.map(k => `${k.id} ${Math.round(k.x)} ${Math.round(k.y)}`));
await withApp('“sort these” with Claude Code there gets the offer and moves no card', { open: 'mess' }, async t => {
  await t.openChat();
  const before = await places(t);
  await t.ask('sort these');
  assert.deepStrictEqual(await t.last(), { words: NOT_LOCAL, buttons: ['Run on Claude'] });
  assert.deepStrictEqual(await places(t), before);
  assert.deepStrictEqual(t.started(), []);
});
for (const state of STATES) {
  await withApp(
    `“sort these” with no Claude Code and ${state.name} lines the notes up herself, and says why`,
    { claude: false, open: 'mess' },
    async t => {
      await t.openChat();
      const before = await places(t);
      await t.ask('sort these');
      const { words, buttons } = await t.last();
      assert.match(words, /^I lined your .*notes up in tidy rows ✦/);
      assert.ok(words.endsWith(state.words), `followed by why the model couldn’t: ${words}`);
      assert.deepStrictEqual(buttons, []);
      assert.notDeepStrictEqual(await places(t), before, 'the notes moved');
    },
    state.set,
  );
}

for (const claude of [true, false]) {
  await withApp(
    `the status line follows the local server, with${claude ? '' : ' no'} Claude Code`,
    { claude },
    async t => {
      await eventually(t.status, 'Needs Ollama running', { label: 'the look at start' });
      await server.mode('ok');
      await t.page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await eventually(t.status, 'Ready', { label: 'the look on focus' });
      await server.mode('off');
      await t.openChat();
      await t.ask(Q);
      await eventually(t.status, 'Needs Ollama running', { label: 'the look after a call' });
    },
    () => server.mode('off'),
  );
  await withApp(
    `with the server on, the status line reads Ready, with${claude ? '' : ' no'} Claude Code`,
    {
      claude,
    },
    async t => {
      await quiet(t.page);
      assert.strictEqual(await t.status(), 'Ready');
    },
  );
}

await withApp('a model being loaded shows on the status line while she works', { model: null }, async t => {
  const hold = t.stand?.hold ?? '';
  fs.writeFileSync(hold, '');
  const tell = (state: string) =>
    t.page.evaluate(s => window.__fenmyrEvent?.('localModel', { state: s, model: 'small:4b' }), state);
  try {
    await t.openChat();
    await t.page.fill('#mcInput', 'a slow one');
    await t.page.press('#mcInput', 'Control+Enter');
    await eventually(t.status, 'Thinking…', { label: 'while she works' });
    await tell('loading');
    await eventually(t.status, 'Loading small:4b…', { label: 'loading' });
    await tell('ready');
    await eventually(t.status, 'Thinking…', { label: 'ready' });
  } finally {
    fs.rmSync(hold, { force: true });
  }
  await saidLast(t, 'ok');
});

await server.close();
c.done();
console.log('LOCAL ROUTING OK');

// What becomes of a message the chosen local model refuses, in the real app beside a stand-in Claude Code and a stand-in
// Ollama: a /vibe asked again on Claude is still a reading, a timer she set is said once and not set again, and words and
// files are neither lost nor doubled, whatever the person does meanwhile. Also that her small lines never go to a local
// model, and that the line about a model loading ends with the work it was for.
import assert from 'node:assert';
import { eventually } from './support/eventually.ts';
import { type App, c, LOCAL, Q, runOnClaude, STATES, saidLast, server, withApp } from './support/localRoutingKit.ts';
import { longText, pasteIntoChat } from './support/paste.ts';
import { quiet, still } from './support/settled.ts';

const herLines = (t: App) => t.lines.evaluateAll(all => all.map(m => m.firstChild?.textContent ?? ''));
const chips = (t: App) => t.page.locator('#mcSees .mcs-chip.paste').count();
const send = async (t: App, q: string) => {
  await t.page.fill('#mcInput', q);
  await t.page.press('#mcInput', 'Control+Enter');
};
const pick = async (t: App, name: string) => {
  await t.page.click('#mcModel');
  await t.page.waitForSelector('#mcModelMenu');
  await still(t.page);
  await t.page.locator('#mcModelMenu [role="menuitemradio"]', { hasText: name }).click();
};
// keeps the next call of one of the bridge's methods waiting until `refuse` ends it with a code
const holdNext = (t: App, op: 'ask' | 'rewrite') =>
  t.page.evaluate(name => {
    const real = window.Fenmyr[name];
    Reflect.set(
      window.Fenmyr,
      name,
      () =>
        new Promise((_, no) => {
          Reflect.set(window.Fenmyr, name, real);
          Reflect.set(window, 'refuseIt', (code: string) => no(Object.assign(new Error('Refused.'), { code })));
        }),
    );
  }, op);
const refuse = async (t: App, code: string) => {
  await t.page.evaluate(x => Reflect.get(window, 'refuseIt')(x), code);
  await quiet(t.page);
};
const isHeld = (t: App) => t.page.waitForFunction(() => Reflect.has(window, 'refuseIt'));

await withApp('a /vibe asked again on Claude is a reading still', {}, async t => {
  await t.page.evaluate(() => {
    for (const [i, hex] of ['#112233', '#445566', '#778899'].entries())
      window.__fenmyr
        .curBoard()
        .cards.push({ id: `col${i}`, type: 'colour', x: 900 + i * 200, y: 0, w: 150, h: 150, hex, name: `c${i}` });
  });
  await t.openChat();
  t.stand?.reply({ say: 'Here it is.', vibe: { mood: 'A calm sea', palette: [] } });
  await t.ask('/vibe landing page');
  await runOnClaude(t, '#mcList');
  await t.lines.filter({ hasText: 'A calm sea' }).waitFor();
  await quiet(t.page);
  assert.strictEqual(t.started().length, 1);
  assert.match((await t.stand?.sentFor('/vibe landing page'))?.prompt ?? '', /A VIBE/, 'asked for as a reading');
});

const timers = async (t: App) => {
  await t.openChat();
  // the page is never quiet while a timer runs, so each waits for her line and for her to have stopped thinking
  for (const [n, q] of ['set a timer for 5 minutes', 'how much time is left on the timer?'].entries()) {
    await send(t, q);
    await eventually(async () => (await t.lines.count()) > n && !/Thinking/.test(await t.status()), true, { label: q });
  }
  assert.strictEqual(await t.input(), '', 'it was done, so it isn’t given back');
  await t.ask('stop the timer');
  const [set = '', left = '', ...rest] = await herLines(t);
  assert.strictEqual(set, "Timer set: 5 min. I'll tell you when it's time ✦");
  assert.match(left, /^[45]:\d\d left on your 5 min timer/);
  assert.deepStrictEqual(rest, ['Stopped the timer for your 5 min timer ✦']);
  assert.deepStrictEqual(t.started(), []);
};
// a model that is gone is said to be as the chat opens, before any of this
for (const state of STATES.filter(s => s.name !== 'the model gone'))
  await withApp(`a timer is set, read and stopped once with ${state.name}`, {}, timers, state.set);
await withApp('and with no Claude Code and no local model', { claude: false, model: null }, timers);

await withApp('words and a paste come back when another model is picked meanwhile', {}, async t => {
  await t.openChat();
  await pasteIntoChat(t.page, longText(80));
  await holdNext(t, 'ask');
  await send(t, Q);
  await isHeld(t);
  await pick(t, 'Default');
  await refuse(t, 'no-server');
  assert.deepStrictEqual(await t.last(), {
    words: 'small:4b isn’t answering. Is Ollama running?',
    buttons: ['Run on Claude'],
  });
  assert.strictEqual(await t.input(), Q);
  assert.strictEqual(await chips(t), 1);
});
await withApp(
  'a rewrite Claude refused keeps Claude’s words after a local model is picked',
  {
    model: null,
    open: 'papers',
  },
  async t => {
    await holdNext(t, 'rewrite');
    await t.rewrite();
    await isHeld(t);
    await t.page.evaluate(() => document.getElementById('mPill')?.click());
    await pick(t, 'small:4b');
    await refuse(t, 'signin');
    assert.match((await t.last()).words, /^Claude Code is here, but it isn't signed in yet/);
  },
);

await withApp('a paste stays for new words about it when the offer is pressed', {}, async t => {
  await t.openChat();
  await pasteIntoChat(t.page, longText(80));
  await t.ask(Q);
  await t.page.fill('#mcInput', 'new words about it');
  await runOnClaude(t, '#mcList');
  await saidLast(t, 'ok');
  await quiet(t.page);
  assert.strictEqual(await t.input(), 'new words about it');
  assert.strictEqual(await chips(t), 1);
});
await withApp('a paste goes along when other words were being written before the refusal', {}, async t => {
  await t.openChat();
  await pasteIntoChat(t.page, longText(80));
  await holdNext(t, 'ask');
  await send(t, Q);
  await isHeld(t);
  await t.page.fill('#mcInput', 'something else');
  await refuse(t, 'no-server');
  assert.strictEqual(await chips(t), 1, 'given back');
  await runOnClaude(t, '#mcList');
  await saidLast(t, 'ok');
  await quiet(t.page);
  assert.strictEqual(await t.input(), 'something else');
  assert.strictEqual(await chips(t), 0, 'it went with its question');
});
await withApp('an unchanged message takes its paste along when the offer is pressed', {}, async t => {
  await t.openChat();
  await pasteIntoChat(t.page, longText(80));
  await t.ask(Q);
  assert.strictEqual(await chips(t), 1, 'given back');
  await runOnClaude(t, '#mcList');
  await saidLast(t, 'ok');
  await quiet(t.page);
  assert.strictEqual(await chips(t), 0);
  assert.strictEqual((await t.stand?.sentFor(Q))?.files.length, 1);
});
await withApp('a message asked again while it is edited doesn’t come back when the edit is cancelled', {}, async t => {
  await t.openChat();
  await holdNext(t, 'ask');
  await send(t, Q);
  await isHeld(t);
  await t.page.locator('.mc-edit').click();
  await refuse(t, 'no-server');
  await runOnClaude(t, '#mcList');
  await saidLast(t, 'ok');
  await quiet(t.page);
  await t.page.locator('.mc-editing').getByRole('button', { name: 'Cancel' }).click();
  await quiet(t.page);
  assert.strictEqual(await t.input(), '');
});

await withApp('a doc closed before the press is said to be closed', { open: 'papers' }, async t => {
  await t.rewrite();
  await t.page.locator('#mActs button', { hasText: 'Run on Claude' }).waitFor();
  await t.page.click('#dvBack');
  await t.page.locator('#docview:not(.on)').waitFor({ state: 'attached' });
  await runOnClaude(t, '#mActs');
  await t.page.locator('#mSay', { hasText: 'That doc is closed now.' }).waitFor();
  assert.deepStrictEqual(t.started(), []);
});

await withApp('the line about a model loading ends with the work it was for', {}, async t => {
  await t.openChat();
  await holdNext(t, 'ask');
  await send(t, Q);
  await isHeld(t);
  await t.page.evaluate(() => window.__fenmyrEvent?.('localModel', { state: 'loading', model: 'small:4b' }));
  assert.strictEqual(await t.status(), 'Loading small:4b…');
  await refuse(t, 'failed');
  await holdNext(t, 'ask');
  await t.page.evaluate(() => Reflect.deleteProperty(window, 'refuseIt'));
  await send(t, 'another');
  await isHeld(t);
  assert.strictEqual(await t.status(), 'Thinking…');
  await refuse(t, 'failed');
});

// a timer that rings asks Claude for a line that fits, which with a local model would load one for a line nobody asked for
for (const [name, model, asks] of [
  ['Claude', null, 1],
  ['a local model', LOCAL, 0],
] as const)
  await withApp(`a timer that rings asks ${name} for its line ${asks ? 'once' : 'never'}`, { model }, async t => {
    await t.page.evaluate(() => {
      const real = window.Fenmyr.ask;
      Reflect.set(window, 'asks', 0);
      window.Fenmyr.ask = (...a) => {
        Reflect.set(window, 'asks', Reflect.get(window, 'asks') + 1);
        return real(...a);
      };
    });
    await t.openChat();
    await send(t, '/timer 1 sec');
    await t.page.locator('#timerChip:not([hidden])').waitFor();
    await t.page.locator('#timerChip[hidden]').waitFor({ state: 'attached' });
    await quiet(t.page);
    assert.strictEqual(await t.page.evaluate(() => Reflect.get(window, 'asks')), asks);
  });

await server.close();
c.done();
console.log('LOCAL AGAIN OK');

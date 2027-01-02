// The models on this computer in Myra's model menu, in the app beside a stand-in Ollama: More models only while the server
// has some, what each row says and which can be picked, the pill and the Effort row with one chosen, going back to Claude,
// and a menu that opens without waiting for a slow server.
import assert from 'node:assert';
import { replyBoard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { FOLLOWS, modelKit } from './support/modelKit.ts';
import { MODELS, SONNET } from './support/modelNames.ts';
import { ollamaStandIn } from './support/ollamaStandIn.ts';
import { quiet, still } from './support/settled.ts';

const LONG = 'qwen3-coder-30b-a3b-instruct-q4_K_M';
// a name comes from outside, so it is shown as words
const MARKUP = '<i class="mm-bad">"a"</i>:1b';
const HELD = [
  { tag: LONG, bytes: 18_600_000_000, quant: 'Q4_K_M', params: '30.5B', window: 32_000 },
  { tag: 'small:4b', bytes: 3_300_000_000, quant: 'Q4_0', params: '4.3B', window: 32_000 },
  { tag: MARKUP, bytes: 1_000_000_000, quant: 'Q4_0', params: '1.1B', window: 32_000 },
  { tag: 'tiny:270m', bytes: 292_000_000, quant: 'Q8_0', params: '268M', window: 2_048 },
];
const server = await ollamaStandIn();
server.models(HELD);
const l = await launch({
  boards: [replyBoard('one', 'One')],
  open: 'one',
  claude: true,
  ollama: server.address,
  settings: { chatKeep: 'board' },
});
const { page } = l;
const { pillText, attr, count, names, saved, openMenu, pickModel, press } = modelKit(l);
const more = page.locator('#mcModelMenu .mm-local'),
  row = (name: string) => page.locator('.mc-modelfly [data-local]', { hasText: name });
const openMore = async () => {
  await openMenu();
  await more.click();
  await page.waitForSelector('.mc-modelfly');
  await still(page);
};
const lastLocal = () =>
  page.evaluate(() => {
    const raw: unknown = JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}');
    return typeof raw === 'object' && raw !== null ? (Reflect.get(raw, 'lastLocal') ?? null) : null;
  });
const focusedRow = () => page.evaluate(() => document.activeElement?.querySelector('.mm-name')?.textContent ?? '');
// a check that stands in for the host's list puts the real one back, passed or not
await page.evaluate(() => void Reflect.set(window, '__models', window.Fenmyr.models));
const realLists = () =>
  page.evaluate(() => {
    window.Fenmyr.models = Reflect.get(window, '__models');
  });
const c = checks({ after: realLists });
// the local server's next answer waits until the check gives it, with these models or none
const holdLocal = () =>
  page.evaluate(() => {
    const real = window.Fenmyr.models;
    window.Fenmyr.models = only =>
      only === 'ollama' ? new Promise(done => Reflect.set(window, '__answer', done)) : real(only);
  });
const answerLocal = (ids: string[]) =>
  page.evaluate(ids => {
    const models = ids.map(id => ({ id, name: id, efforts: [], context: 32_000 }));
    Reflect.get(window, '__answer')([{ provider: 'ollama', name: 'Ollama', models }]);
  }, ids);
// the menu asks as it opens, and an answer later than its wait is in the next one
const freshList = async () => {
  await openMenu();
  await press('Escape');
  await quiet(page);
};

try {
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
  await still(page);

  await c.check('Claude’s models keep their rows and keys, and the local ones are under More models', async () => {
    await openMenu();
    assert.deepStrictEqual(await names('#mcModelMenu'), [
      'Default',
      ...MODELS.map(m => m.name),
      'More models',
      'Effort',
    ]);
    assert.deepStrictEqual(await page.locator('#mcModelMenu .mm-key').allTextContents(), ['0', '1', '2', '3', '4']);
    await press('5');
    assert.strictEqual(await count('#mcModelMenu'), 1, 'the next key picks no local model');
    assert.strictEqual(await saved(), null);
    await press('Escape');
  });

  await c.check(
    'each local model says what it is held to, and its tip has its whole name, its kind and size',
    async () => {
      await openMore();
      assert.deepStrictEqual((await names('.mc-modelfly')).sort(), [MARKUP, LONG, 'small:4b', 'tiny:270m']);
      const note = (name: string) => row(name).locator('.mm-note').textContent();
      assert.deepStrictEqual(
        [await note(LONG), await note('small:4b'), await note('tiny:270m')],
        ['Rewrites only', 'Below the recommended size', 'Too small for Myra'],
      );
      assert.strictEqual(await row(LONG).getAttribute('data-tip'), `${LONG}\nQ4_K_M · 19 GB`);
      assert.strictEqual(await row('small:4b').getAttribute('data-tip'), 'small:4b\nQ4_0 · 3.3 GB');
      assert.strictEqual(await row(MARKUP).getAttribute('data-tip'), `${MARKUP}\nQ4_0 · 1 GB`);
      assert.strictEqual(await count('.mm-bad'), 0, 'a name is never markup');
      assert.strictEqual(
        await page.locator('#mcModelHelp').textContent(),
        'These run on this computer, through Ollama. Nothing they are sent leaves it.',
      );
    },
  );

  await c.check('one that is too small can’t be picked, with the pointer or the keyboard', async () => {
    assert.strictEqual(await row('tiny:270m').getAttribute('aria-disabled'), 'true');
    await row('tiny:270m').dispatchEvent('click');
    await row('tiny:270m').focus();
    await press('Enter');
    assert.strictEqual(await count('.mc-modelfly'), 1, 'the menu stays');
    assert.strictEqual(await saved(), null);
    await press('Escape', 'Escape');
  });

  await c.check('only one flyout is open at a time', async () => {
    await openMore();
    await page.click('#mcModelMenu .mm-effort');
    assert.strictEqual(await count('.mc-modelfly'), 1);
    assert.strictEqual(await attr('.mc-modelfly', 'aria-label'), 'Effort');
    assert.strictEqual(await more.getAttribute('aria-expanded'), 'false');
    await page.click('#mcModelMenu .mm-effort');
    assert.strictEqual(await count('.mc-modelfly'), 0, 'its own row closes it');
    await press('Escape');
  });

  await c.check('the keyboard alone picks one, and the pill says which and where it runs', async () => {
    await pickModel(SONNET.name);
    await page.focus('#mcModel');
    await press('Enter');
    await page.waitForSelector('#mcModelMenu');
    await more.focus();
    await press('ArrowRight');
    await page.waitForSelector('.mc-modelfly');
    await row('small:4b').focus();
    await press('Enter');
    assert.strictEqual(await count('#mcModelMenu'), 0);
    assert.strictEqual(await pillText(), 'small:4b');
    assert.strictEqual(await attr('#mcModel', 'data-tip'), 'small:4b\nRuns on this computer.');
    assert.deepStrictEqual(await saved(), { provider: 'ollama', id: 'small:4b' });
    assert.deepStrictEqual(await lastLocal(), { provider: 'ollama', id: 'small:4b' });
  });

  await c.check('with one chosen, More models has the tick and its name, and Effort is off and says why', async () => {
    await openMenu();
    assert.strictEqual(await count('#mcModelMenu [aria-checked="true"]'), 0, 'no row of Claude’s is ticked');
    assert.strictEqual(await more.locator('.dm-ck').textContent(), '✓');
    assert.strictEqual(await more.locator('.mm-val').textContent(), 'small:4b');
    assert.strictEqual(await focusedRow(), 'More models', 'the keyboard starts there');
    assert.strictEqual(await attr('#mcModelMenu .mm-effort', 'aria-disabled'), 'true');
    assert.strictEqual(await attr('#mcModelMenu .mm-effort', 'data-tip'), 'Local models have no effort levels.');
    await page.locator('#mcModelMenu .mm-effort').dispatchEvent('click');
    assert.strictEqual(await count('.mc-modelfly'), 0, 'a press opens nothing');
    await page.locator('#mcModelMenu .mm-effort').focus();
    await press('ArrowRight');
    assert.strictEqual(await count('.mc-modelfly'), 0);
    await more.click();
    assert.strictEqual(await page.locator('.mc-modelfly [aria-checked="true"] .mm-name').textContent(), 'small:4b');
    await press('Escape', 'Escape');
  });

  await c.check('Default goes back to Claude Code, and the local one is remembered', async () => {
    await pickModel('Default');
    assert.strictEqual(await pillText(), 'Default');
    assert.strictEqual(await attr('#mcModel', 'data-tip'), `Default\n${FOLLOWS}`);
    assert.strictEqual(await saved(), null);
    assert.deepStrictEqual(await lastLocal(), { provider: 'ollama', id: 'small:4b' });
  });

  await c.check('a list longer than the window scrolls inside it', async () => {
    await page.evaluate(() => {
      const models = Array.from({ length: 60 }, (_, i) => ({
        id: `m${i}`,
        name: `m${i}`,
        efforts: [],
        context: 8_000,
      }));
      const was = window.Fenmyr.models;
      window.Fenmyr.models = async only =>
        only === 'ollama' ? [{ provider: 'ollama', name: 'Ollama', models }] : was(only);
    });
    await openMore();
    const box = await page.locator('.mc-modelfly').evaluate(f => {
      const { top, bottom } = f.getBoundingClientRect();
      return { top, below: innerHeight - bottom, more: f.scrollHeight > f.clientHeight };
    });
    assert.ok(box.top >= 0 && box.below >= 0 && box.more, JSON.stringify(box));
    await press('Escape', 'Escape');
  });

  await c.check('a slow server holds up neither the menu nor the models it last had', async () => {
    await freshList();
    await holdLocal();
    await page.click('#mcModel');
    await page.waitForSelector('#mcModelMenu', { timeout: 3000 });
    assert.strictEqual(await more.count(), 1, 'the last list stands');
    await answerLocal([]);
    await more.click();
    assert.strictEqual(await count('.mc-modelfly [data-local]'), HELD.length, 'an answer of none empties no open menu');
    await press('Escape', 'Escape');
  });

  await c.check('a list that changes under the open menu changes no row’s model', async () => {
    await freshList();
    await holdLocal();
    await openMore();
    await answerLocal(['new:4b', ...HELD.map(m => m.tag)]);
    await row('small:4b').click();
    assert.deepStrictEqual(await saved(), { provider: 'ollama', id: 'small:4b' });
  });

  await c.check('one chosen before its server went stays in the menu, and the keyboard starts on it', async () => {
    assert.deepStrictEqual(await saved(), { provider: 'ollama', id: 'small:4b' }, 'the check above chose it');
    await holdLocal();
    await openMenu();
    await answerLocal([]);
    await press('Escape');
    await realLists();
    await holdLocal();
    await openMenu();
    assert.strictEqual(await focusedRow(), 'More models', 'a second Enter doesn’t move her to Claude');
    assert.strictEqual(await more.locator('.dm-ck').textContent(), '✓');
    await press('ArrowRight');
    await page.waitForSelector('.mc-modelfly');
    assert.deepStrictEqual(await names('.mc-modelfly'), ['small:4b']);
    assert.strictEqual(await row('small:4b').getAttribute('aria-checked'), 'true');
    assert.strictEqual(await row('small:4b').getAttribute('aria-disabled'), 'true');
    assert.strictEqual(await row('small:4b').locator('.mm-note').textContent(), 'Not available now');
    await row('small:4b').dispatchEvent('click');
    assert.strictEqual(await count('.mc-modelfly'), 1, 'and a press on it does nothing');
    await press('Escape', 'Escape');
    assert.deepStrictEqual(await saved(), { provider: 'ollama', id: 'small:4b' }, 'the choice stays');
  });

  await c.check('with the server off there is no More models row', async () => {
    await pickModel('Default');
    await server.mode('off');
    // the host keeps an answer for 10 s, and setting the address asks again
    await page.evaluate(a => window.Fenmyr.localServerSet(a), server.address);
    await freshList();
    await openMenu();
    assert.strictEqual(await more.count(), 0);
    assert.deepStrictEqual(await names('#mcModelMenu'), ['Default', ...MODELS.map(m => m.name), 'Effort']);
    await press('Escape');
  });

  c.done();
} finally {
  await l.close();
  await server.close();
}
console.log('MODEL PICKER LOCAL OK');

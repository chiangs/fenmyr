// Whether assistive technology is on reaches the page: asked at start-up (so a page that opens, or reloads, while a screen
// reader runs knows at once) and told whenever Electron says it started or stopped. Electron's own switch,
// setAccessibilitySupportEnabled, stands in for the screen reader, so the host's real listener and the real answer are
// what the page hears. A word that isn't true or false is ignored.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';

const l = await launch();
const { app, page } = l;
const c = checks();
const hostSays = () => app.evaluate(({ app }) => app.isAccessibilitySupportEnabled());
const switchTo = (on: boolean) => app.evaluate(({ app }, on) => app.setAccessibilitySupportEnabled(on), on);
const pageSays = () => page.evaluate(() => window.__fenmyr.assistiveOn());
const pageIs = (on: boolean) => page.waitForFunction(on => window.__fenmyr.assistiveOn() === on, on);
const heard = () => page.evaluate(() => Reflect.get(window, 'assistiveHeard'));

await c.check('headless, nothing assistive runs: the host and the page both say off', async () => {
  assert.strictEqual(await hostSays(), false);
  assert.strictEqual(await page.evaluate(() => Fenmyr.assistiveTech()), false);
  assert.strictEqual(await pageSays(), false);
});

await c.check('the page hears it start, and its listeners are told once', async () => {
  await page.evaluate(() => {
    const seen: boolean[] = [];
    Reflect.set(window, 'assistiveHeard', seen);
    window.__fenmyr.onAssistive(on => seen.push(on));
  });
  await switchTo(true);
  await pageIs(true);
  assert.strictEqual(await hostSays(), true);
  assert.strictEqual(await page.evaluate(() => Fenmyr.assistiveTech()), true);
  assert.deepStrictEqual(await heard(), [true]);
});

await c.check('a word that is not true or false changes nothing', async () => {
  await page.evaluate(() => {
    for (const word of ['false', 0, null, {}, undefined]) window.__fenmyrEvent?.('assistiveTech', word);
  });
  assert.strictEqual(await pageSays(), true);
  assert.deepStrictEqual(await heard(), [true]);
});

await c.check('a page that opens while it is on asks, and knows at once', async () => {
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard());
  await pageIs(true);
});

await c.check('the page hears it stop', async () => {
  await page.evaluate(() => {
    const seen: boolean[] = [];
    Reflect.set(window, 'assistiveHeard', seen);
    window.__fenmyr.onAssistive(on => seen.push(on));
  });
  await switchTo(false);
  await pageIs(false);
  assert.strictEqual(await hostSays(), false);
  assert.deepStrictEqual(await heard(), [false]);
});

await l.close();
c.done();
console.log('ASSISTIVE TECH OK');

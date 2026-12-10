// Whether assistive technology is on reaches the page: asked at start-up (so a page that opens, or reloads, while a screen
// reader runs knows at once) and told whenever Electron says it started or stopped. Electron's own switch,
// setAccessibilitySupportEnabled, stands in for the screen reader, so the host's real listener and the real answer are
// what the page hears. A word that isn't true or false is ignored. While it is on, nothing is left out of the page to save
// work: every card is drawn and every row of the Layers list is in it, from the first answer a page gets too.
import assert from 'node:assert';
import { bigBoard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';
import { launch, settle } from './support/launch.ts';

// 400 cards over 6500 by 3500: at zoom 1 in the test window most of them are more than a window from the view
const CARDS = 400;
const l = await launch({ boards: [bigBoard(CARDS, 0)], open: 'big' });
const { app, page } = l;
const c = checks();
const hostSays = () => app.evaluate(({ app }) => app.isAccessibilitySupportEnabled());
const switchTo = (on: boolean) => app.evaluate(({ app }, on) => app.setAccessibilitySupportEnabled(on), on);
const pageSays = () => page.evaluate(() => window.__fenmyr.assistiveOn());
const pageIs = (on: boolean) => page.waitForFunction(on => window.__fenmyr.assistiveOn() === on, on);
const heard = () => page.evaluate(() => Reflect.get(window, 'assistiveHeard'));
const lookAt = async (x: number, y: number) => {
  // the app fits a board it has just opened, 400 ms after, and that would move the view back
  await page.waitForFunction(() => window.__fenmyr.fittedBoard() === window.__fenmyr.curBoard()?.id);
  await page.evaluate(
    ({ x, y }) => {
      Object.assign(window.__fenmyr.view, { x, y, z: 1 });
      window.__fenmyr.applyView();
    },
    { x, y },
  );
  await settle(page);
};
const leftOut = () =>
  page.evaluate(() => ({
    hidden: document.querySelectorAll('#cards .card[data-offview]').length,
    cards: document.querySelectorAll('#cards .card').length,
    rows: document.querySelectorAll('#layers > .ly').length,
    listed: Number(document.getElementById('layerCount')?.textContent),
  }));
const everythingIn = async () => {
  const now = await leftOut();
  assert.deepStrictEqual(
    now,
    { hidden: 0, cards: CARDS, rows: CARDS, listed: CARDS },
    'no card is marked and every row of the list is in the page',
  );
};
const somethingOut = async () => {
  const now = await leftOut();
  assert.ok(now.hidden > 100 && now.cards === CARDS, `far cards are not drawn (${now.hidden} of ${now.cards})`);
  assert.ok(now.rows > 10 && now.rows < 100, `the list holds the rows in view and not all ${now.listed} (${now.rows})`);
};

await c.check('headless, nothing assistive runs: the host and the page both say off', async () => {
  assert.strictEqual(await hostSays(), false);
  assert.strictEqual(await page.evaluate(() => Fenmyr.assistiveTech()), false);
  assert.strictEqual(await pageSays(), false);
});

await c.check(
  'with nothing assistive running, far cards are not drawn and the Layers list holds the rows in view',
  async () => {
    await lookAt(40, 40);
    await somethingOut();
  },
);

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

await c.check(
  'while it is on every card is drawn and every Layers row is in the page, wherever the view is',
  async () => {
    await everythingIn();
    await lookAt(-5800, -2700);
    await everythingIn();
  },
);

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

await c.check('and a page that opens while it is on draws every card and holds every row from the start', async () => {
  await lookAt(40, 40);
  await everythingIn();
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

await c.check('when it stops, far cards are left out again and so are the rows out of view', async () => {
  await somethingOut();
});

await l.close();
c.done();
console.log('ASSISTIVE TECH OK');

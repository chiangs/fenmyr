// Offering the demo project to someone who has boards: Home's head has Add the demo project, before Import a zip…, while no
// project is the demo; pressing it adds the demo and shows its project in Home, and it hides; deleting the project brings
// it back; a second press while it adds makes no second copy. The 1.1.0 news card says what the demo is, and its button adds
// it, or opens Home at it when there is one.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { appCopy } from './support/appCopy.ts';
import { checks } from './support/checks.ts';
import { type Launched, launch } from './support/launch.ts';
import { stored } from './support/library.ts';
import { quiet, still } from './support/settled.ts';

const c = checks();

// the real app, as the stable release the news card is for
const RELEASE = '1.1.0';
async function using(f: (l: Launched) => Promise<void>) {
  const copy = appCopy(RELEASE);
  const l = await launch({ dir: copy.dir });
  try {
    await f(l);
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
    copy.remove();
  }
}

const openHome = async (page: Page) => {
  await page.click('#homeBtn');
  await page.waitForSelector('.home.on');
  await still(page);
};

// what Home's head holds and shows
const head = (page: Page) =>
  page.evaluate(() => {
    const demo = document.getElementById('homeDemo'),
      zip = document.getElementById('homeImport');
    return {
      shown: !!demo?.checkVisibility(),
      words: demo?.textContent,
      tip: demo?.getAttribute('data-tip'),
      title: demo?.hasAttribute('title'),
      before: !!demo && !!zip && !!(demo.compareDocumentPosition(zip) & Node.DOCUMENT_POSITION_FOLLOWING),
      sat: document.getElementById('homeTitle')?.textContent,
    };
  });

const projects = async (page: Page) => (await stored(page)).projects.map(p => p.name);

const demoTile = (page: Page) =>
  page.locator('#homeGrid .tile.project', { has: page.locator('.tile-meta b', { hasText: /^Demo project$/ }) });

await c.check('Home offers Add the demo project before Import a zip, while there is no demo', () =>
  using(async l => {
    await openHome(l.page);
    assert.deepStrictEqual(await head(l.page), {
      shown: true,
      words: 'Add the demo project',
      tip: 'Example boards that show how the tools combine',
      title: false,
      before: true,
      sat: 'Your projects',
    });
  }),
);

await c.check('pressing it adds the demo, shows its project in Home, and the button hides', () =>
  using(async l => {
    const { page } = l;
    await openHome(page);
    await page.click('#homeDemo');
    await page.waitForFunction(() => window.__fenmyr.demoProjectId() !== null);
    await quiet(page);
    assert.deepStrictEqual(await projects(page), ['Demo project']);
    const now = await head(page);
    assert.strictEqual(now.sat, 'Demo project', 'Home is at the demo project');
    assert.strictEqual(now.shown, false, 'and the button is gone');
    await page.click('[data-go="all"]');
    await still(page);
    assert.strictEqual((await head(page)).shown, false, 'it stays gone at the top of Home');
  }),
);

await c.check('deleting the demo project brings the button back', () =>
  using(async l => {
    const { page } = l;
    await openHome(page);
    await page.click('#homeDemo');
    await page.waitForFunction(() => window.__fenmyr.demoProjectId() !== null);
    await page.click('[data-go="all"]');
    await still(page);
    await demoTile(page).click({ button: 'right' });
    await page.click('#rowMenu [data-m="del"]');
    // the menu widens as it turns into the question, and the lag run holds that back, so the press waits for it to land
    await still(page);
    await page.click('#rowMenu [data-m="yes"]');
    await demoTile(page).waitFor({ state: 'detached' });
    await quiet(page);
    assert.deepStrictEqual(await projects(page), []);
    assert.strictEqual((await head(page)).shown, true, 'it is offered again');
    await page.click('#homeDemo');
    await page.waitForFunction(() => window.__fenmyr.demoProjectId() !== null);
    await quiet(page);
    assert.deepStrictEqual(await projects(page), ['Demo project'], 'and adds one');
  }),
);

await c.check('a second press while it is adding makes no second copy', () =>
  using(async l => {
    const { page } = l;
    await page.evaluate(() => {
      const real = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        // sleeps on purpose: the network's own delay, which leaves the first add running when the second press comes
        if (url.startsWith('demo/')) await new Promise(r => setTimeout(r, 400));
        return real(input, init);
      };
    });
    await openHome(page);
    await page.dblclick('#homeDemo');
    await page.waitForFunction(() => window.__fenmyr.demoProjectId() !== null);
    // adds go one at a time, so one that can't be made ends only once every add before it has: a second copy would be in
    await page.evaluate(() => window.__fenmyr.addDemoProject('nowhere/'));
    await quiet(page);
    assert.deepStrictEqual(await projects(page), ['Demo project']);
  }),
);

// the news card as 1.1.0 meets someone coming from 1.0.0, then the button
const card = (page: Page) =>
  page.evaluate(async () => {
    localStorage.setItem('fenmyr:newsSeen', '1.0.0');
    document.getElementById('news')?.classList.remove('on');
    await window.__fenmyr.maybeNews();
    const items = [...document.querySelectorAll('#newsList li')].map(li => [
      li.querySelector('b')?.textContent,
      li.querySelector('small')?.textContent,
    ]);
    const button = document.getElementById('newsTry');
    return {
      on: document.getElementById('news')?.classList.contains('on'),
      items,
      button: [button?.hidden, button?.textContent],
    };
  });

await c.check('the 1.1.0 news card says what the demo is, and its button adds it', () =>
  using(async l => {
    const { page } = l;
    const got = await card(page);
    assert.strictEqual(got.on, true);
    assert.deepStrictEqual(got.button, [false, 'Add the demo project']);
    assert.deepStrictEqual(got.items.at(-1), [
      'A demo project',
      'Example boards that show how the tools combine, from an idea to a prototype brief',
    ]);
    await page.click('#newsTry');
    await page.waitForFunction(() => window.__fenmyr.demoProjectId() !== null);
    await quiet(page);
    assert.deepStrictEqual(await projects(page), ['Demo project']);
    assert.strictEqual(
      await page.evaluate(() => document.getElementById('news')?.classList.contains('on')),
      false,
      'the card closes',
    );
    assert.strictEqual((await head(page)).sat, 'Demo project', 'and Home shows the project');
  }),
);

await c.check('with the demo there already, the button opens Home at it and adds no other', () =>
  using(async l => {
    const { page } = l;
    await openHome(page);
    await page.click('#homeDemo');
    await page.waitForFunction(() => window.__fenmyr.demoProjectId() !== null);
    await quiet(page);
    await page.click('[data-go="all"]');
    await page.click('#homeClose');
    await still(page);
    await card(page);
    await page.click('#newsTry');
    await quiet(page);
    assert.deepStrictEqual(await projects(page), ['Demo project'], 'no second copy');
    assert.strictEqual((await head(page)).sat, 'Demo project', 'Home is at the one there is');
  }),
);

c.done();
console.log('DEMO HOME OK');

// A Mac draws the window's own close, minimise and maximise buttons, and in a raised look the page asks the host to move
// them inside the well, --frame-in from where they start, so they don't sit on the rim's round corner. Glass panels, Clear
// and a prototype board have no rim, and keep them where they start. The host moves them only on a Mac, so this reads what
// the page asks for, which it does on every system.
import assert from 'node:assert';
import type { BrowserContext, Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';

type At = { x: number; y: number };
declare global {
  interface Window {
    __buttonsAsked?: At[];
  }
}

const START = { x: 14, y: 12 },
  INSIDE = { x: 22, y: 20 };

// every position the page asks for, kept in order as the bridge is set up
const record = async (context: BrowserContext) => {
  await context.addInitScript(() => {
    const asked: At[] = [];
    window.__buttonsAsked = asked;
    let api = window.Fenmyr;
    Object.defineProperty(window, 'Fenmyr', {
      configurable: true,
      get: () => api,
      set: v => {
        api = v;
        const place = v.placeWindowButtons;
        v.placeWindowButtons = (x: number, y: number) => {
          asked.push({ x, y });
          return place(x, y);
        };
      },
    });
  });
};

const asked = (page: Page) => page.evaluate(() => window.__buttonsAsked ?? []);
// the page asks once the class that changes the look is on the body, so the newest ask is waited for, not slept on
const lastIs = async (page: Page, at: At) => {
  await page
    .waitForFunction(
      ({ x, y }) => {
        const last = window.__buttonsAsked?.at(-1);
        return last?.x === x && last.y === y;
      },
      at,
      { timeout: 5000 },
    )
    // ignores on purpose: the assertion below names what was asked instead
    .catch(() => {});
  assert.deepStrictEqual((await asked(page)).at(-1), at, JSON.stringify(await asked(page)));
};

const board = {
  id: 'b',
  name: 'B',
  cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' }],
  links: [],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
};

const c = checks();
const l = await launch({ boards: [board], open: 'b', settings: { theme: 'light' }, prepare: record });
const { page } = l;
try {
  await c.check('Default light, raised, on a board asks for the buttons inside the well', () => lastIs(page, INSIDE));
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  await c.check('Glass panels have no rim, and ask for them where they start', async () => {
    await page.click('#settings [data-seg="panels"] [data-v="glass"]');
    await lastIs(page, START);
  });
  await c.check('Raised again asks for them inside the well again', async () => {
    await page.click('#settings [data-seg="panels"] [data-v="own"]');
    await lastIs(page, INSIDE);
  });
  await c.check('Clear has no rim, and asks for them where they start', async () => {
    await page.click('#themeLight [data-v="clear"]');
    await lastIs(page, START);
    await page.click('#themeLight [data-v="default"]');
    await lastIs(page, INSIDE);
  });
  await c.check('A prototype board has no rim, and asks for them where they start', async () => {
    await page.keyboard.press('Escape');
    await openPrototype(page, freshRepo('fenmyr-buttons-').repo);
    await page.waitForFunction(() => document.body.classList.contains('proto'));
    await lastIs(page, START);
  });
  await c.check('It asks only when the place changes', async () => {
    const all = await asked(page);
    const repeats = all.filter((at, i) => i > 0 && at.x === all[i - 1]?.x && at.y === all[i - 1]?.y);
    assert.deepStrictEqual(repeats, [], JSON.stringify(all));
    assert.deepStrictEqual(all, [INSIDE, START, INSIDE, START, INSIDE, START], 'one ask for each change');
  });
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
c.done();
console.log('macButtons ok');

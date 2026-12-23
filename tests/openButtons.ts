// A button on the toolbar or on a rail with a popup open is drawn as a tool in hand is, for as long as the popup shows, by one
// rule that reads aria-expanded in every look (web/style.css, DESIGN.md's Tools). The test keeps no list of such buttons: it
// presses every button that shows in .tools and .rail, and wherever the app counts a popup as open (menuOpen in
// src/web/ui/popover.ts) that button is an opener. Each opener must say aria-expanded="true" while its popup shows and be
// painted as the Select arrow is, and say "false" and be flat again after a second press, Escape and a press outside, so a
// button added later can't fall through as ··· did. Then the routes only some openers have: ··· standing in for a tool
// tucked in it, a menu opened with nothing focused, the Customise menu, Escape over a rail widget, and a second press on
// ··· and Zoom closing their menus.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, type Launched, launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const note = { type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter' };
const screen = {
  id: 's',
  type: 'screen',
  x: 700,
  y: 100,
  w: 393,
  h: 500,
  r: 0,
  device: 'iPhone',
  radius: 10,
  name: 'S',
};
const board: Board = {
  id: 'b',
  name: 'B',
  cards: [{ ...note, id: 'n', title: 'A note' }, screen],
  wires: [],
  tray: [{ ...note, id: 't', title: 'An idea' }],
  view: { x: 100, y: 100, z: 1 },
};

const LOOKS = [
  ['Fog light', { theme: 'light', lightTheme: 'fog' }],
  ['Default dark', { theme: 'dark' }],
  ['Clear', { theme: 'light', lightTheme: 'clear' }],
  ['Lantern', { theme: 'dark', darkTheme: 'lantern' }],
  ['Glass', { theme: 'light', glassPanels: true }],
] as const;
// the toolbar as a panel, and folded into a column beside a rail on each side
const LAYOUTS = [
  ['a panel', {}],
  ['folded', { railL: true, railR: true }],
] as const;

type Paint = { fill: string; shadow: string; icon: string | null };
const paint = (page: Page, sel: string): Promise<Paint> =>
  page.$eval(sel, el => {
    const s = getComputedStyle(el),
      ic = el.querySelector('.ic');
    return { fill: s.backgroundColor, shadow: s.boxShadow, icon: ic ? getComputedStyle(ic).color : null };
  });
const attr = (page: Page, sel: string, name: string) => page.$eval(sel, (el, n) => el.getAttribute(n), name);
const menuOpen = (page: Page) => page.evaluate(() => window.__fenmyr.menuOpen());

// the pointer rests on the board, so a button under it is not drawn in its hover
const away = (page: Page) => page.mouse.move(720, 650);
const outside = async (page: Page) => {
  await page.mouse.click(720, 650);
  await still(page);
};
const press = async (page: Page, sel: string) => {
  await page.click(sel);
  await away(page);
  await still(page);
};
const key = async (page: Page, k: string) => {
  await page.keyboard.press(k);
  await still(page);
};
// everything a press may have left: a tool in hand, a drawing, a menu, a picker, a widget
const putDown = async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.getElementById('rowMenu')?.remove());
};

// the file dialog and the microphone open nothing here, so Image and Voice memo are pressed like the rest
const stubDevices = (page: Page) =>
  page.evaluate(() => {
    const pick = document.getElementById('filePick');
    if (pick) pick.click = () => {};
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('no microphone here', 'NotAllowedError'));
  });

// a selector for each button that shows in .tools and .rail
const shown = (page: Page) =>
  page.$$eval('.tools button, .rail button', bs =>
    bs.flatMap(b => {
      // a tool that is inactive (Vault note with no vault) answers no press
      if (!(b instanceof HTMLElement) || !b.checkVisibility() || b.getAttribute('aria-disabled') === 'true') return [];
      if (b.dataset.add) return [`#tools > [data-add="${b.dataset.add}"]`];
      if (b.dataset.rail) return [`.rail [data-rail="${b.dataset.rail}"]`];
      return b.id ? [`#${b.id}`] : [];
    }),
  );
// the buttons whose press leaves a popup open
const findOpeners = async (page: Page) => {
  const found: string[] = [];
  for (const sel of await shown(page)) {
    await press(page, sel);
    if (await menuOpen(page)) found.push(sel);
    await putDown(page);
  }
  return found;
};

// what a check leaves open, put down before the next, so one that fails does not fail the ones after it
let current: Page | null = null;
const c = checks({ after: () => (current ? putDown(current) : undefined) });
// the openers each layout of the toolbar has, found by pressing its buttons in the first look: what opens a popup does not
// change with the look
const known: Record<string, string[]> = {};

const on = async (look: string, settings: object, layout: string, more: object, closing: boolean) => {
  const l = await launch({
    boards: [board],
    open: 'b',
    settings: { keys: false, ...settings, ...more },
  });
  const { page } = l;
  current = page;
  const at = `${look}, toolbar ${layout}`;
  try {
    await still(page);
    await stubDevices(page);
    // the Select arrow is the tool in hand, and what an opener is drawn as
    const hand = await paint(page, '#tools > [data-add="pointer"]');
    assert.ok(
      await page.$eval('#tools > [data-add="pointer"]', el => el.classList.contains('on')),
      'Select is the tool in hand',
    );
    known[layout] ??= await findOpeners(page);
    const openers = known[layout] ?? [];

    await c.check(
      `${at}: each opener says it is expanded while its popup shows, and is drawn as the tool in hand`,
      async () => {
        for (const o of openers) {
          await press(page, o);
          assert.strictEqual(await attr(page, o, 'aria-expanded'), 'true', `${o} says it is expanded`);
          const p = await paint(page, o);
          assert.strictEqual(p.fill, hand.fill, `${o} has the fill of the tool in hand`);
          assert.strictEqual(p.shadow, hand.shadow, `${o} has its shadow`);
          if (p.icon !== null) assert.strictEqual(p.icon, hand.icon, `${o} has its icon colour`);
          await putDown(page);
        }
      },
    );

    for (const [route, close] of closing
      ? ([
          ['a second press', (o: string) => press(page, o)],
          ['Escape', () => key(page, 'Escape')],
          ['a press outside', () => outside(page)],
        ] as const)
      : [])
      await c.check(`${at}: each opener says it is not expanded and is flat after ${route}`, async () => {
        for (const o of openers) {
          await press(page, o);
          assert.strictEqual(await attr(page, o, 'aria-expanded'), 'true', `${o} opens`);
          await close(o);
          assert.ok(!(await menuOpen(page)), `${o}: its popup is gone`);
          assert.strictEqual(await attr(page, o, 'aria-expanded'), 'false', `${o} says it is not expanded`);
          assert.notStrictEqual((await paint(page, o)).fill, hand.fill, `${o} is drawn flat again`);
          await putDown(page);
        }
      });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    current = null;
    await l.close();
  }
};

for (const [i, [look, settings]] of LOOKS.entries())
  for (const [layout, more] of LAYOUTS) await on(look, settings, layout, more, i === 0);

// ··· stands in for a tool tucked in it. A window that is short folds a column of tools into it.
const short = async (l: Launched, height: number) => {
  await l.app.evaluate(({ BrowserWindow }, h) => BrowserWindow.getAllWindows()[0]?.setSize(1440, h), height);
  await l.page.waitForFunction(h => innerHeight === h, height);
  await still(l.page);
};
const MORE = '#tbMore';
const tucked = (page: Page, tool: string) =>
  page.$eval(`#tools > [data-add="${tool}"]`, el => el.classList.contains('tb-over'));
// a tucked tool's row in ···'s menu
const item = (name: string) => `#rowMenu [role^="menuitem"]:has-text("${name}")`;

const own = async (name: string, run: (l: Launched) => Promise<void>, settings: object = {}) =>
  c.check(name, async () => {
    const l = await launch({
      boards: [board],
      open: 'b',
      settings: { keys: false, theme: 'light', lightTheme: 'fog', ...settings },
    });
    current = l.page;
    try {
      await still(l.page);
      await stubDevices(l.page);
      await run(l);
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      current = null;
      await l.close();
    }
  });
const FOLDED = { railL: true, railR: true };

await own(
  'in a short window ··· is pressed while Containers is open from it, and flat after',
  async l => {
    const { page } = l;
    await short(l, 700);
    const hand = await paint(page, '#tools > [data-add="pointer"]');
    assert.ok(await tucked(page, 'coll'), 'Containers is tucked in ···');
    await press(page, MORE);
    await page.click(item('Containers'));
    await away(page);
    await still(page);
    assert.ok(await page.$eval('#collPick', el => el.classList.contains('on')), 'its picker shows');
    assert.strictEqual(await attr(page, MORE, 'aria-expanded'), 'true', '··· says it is expanded');
    assert.strictEqual((await paint(page, MORE)).fill, hand.fill, 'and is drawn as the tool in hand is');
    await key(page, 'Escape');
    assert.strictEqual(await attr(page, MORE, 'aria-expanded'), 'false', 'it says not after Escape');
    assert.notStrictEqual((await paint(page, MORE)).fill, hand.fill, 'and is flat');
  },
  FOLDED,
);

await own(
  '··· still ticks Shapes while its picker is open from there',
  async l => {
    const { page } = l;
    await short(l, 700);
    assert.ok(await tucked(page, 'shape'), 'Shapes is tucked in ···');
    await press(page, MORE);
    await page.click(item('Shapes'));
    await away(page);
    await still(page);
    assert.ok(await page.$eval('#shapePick', el => el.classList.contains('on')), 'its picker shows');
    await press(page, MORE);
    assert.strictEqual(
      await page.$eval(item('Shapes'), el => el.getAttribute('aria-checked')),
      'true',
      'Shapes is ticked in the menu',
    );
  },
  FOLDED,
);

await own(
  '··· clicked from script with nothing focused is pressed',
  async ({ page }) => {
    const hand = await paint(page, '#tools > [data-add="pointer"]');
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      document.getElementById('tbMore')?.click();
      // a script's click sends the frame loop that draws ··· (syncMore) no pointer or key to wake it, so this does
      window.dispatchEvent(new Event('resize'));
    });
    await still(page);
    assert.ok(await menuOpen(page), 'its menu shows');
    assert.strictEqual(await attr(page, MORE, 'aria-expanded'), 'true', '··· says it is expanded');
    assert.strictEqual((await paint(page, MORE)).fill, hand.fill, 'and is drawn as the tool in hand is');
  },
  FOLDED,
);

await own('a right-click on Shapes leaves it flat while the Customise menu shows', async ({ page }) => {
  const hand = await paint(page, '#tools > [data-add="pointer"]');
  await page.click('#tools > [data-add="shape"]', { button: 'right' });
  await away(page);
  await still(page);
  assert.ok(await page.$eval('#rowMenu', el => el.textContent?.includes('Customise toolbar')), 'the menu shows');
  assert.strictEqual(
    await attr(page, '#tools > [data-add="shape"]', 'aria-expanded'),
    'false',
    'Shapes is not expanded',
  );
  assert.notStrictEqual((await paint(page, '#tools > [data-add="shape"]')).fill, hand.fill, 'and is flat');
});

await own(
  'Escape closes a rail widget with every picker closed',
  async ({ page }) => {
    await page.click('.rail [data-rail="layers"]');
    await still(page);
    assert.strictEqual(await attr(page, '.rail [data-rail="layers"]', 'aria-expanded'), 'true', 'Layers is open');
    await key(page, 'Escape');
    assert.strictEqual(await attr(page, '.rail [data-rail="layers"]', 'aria-expanded'), 'false', 'Escape closes it');
  },
  FOLDED,
);

await own(
  'Escape and a press in the Pieces panel leave a rail widget open, as they did',
  async ({ page }) => {
    await page.click('.rail [data-rail="layers"]');
    await still(page);
    // selecting a screen opens its Pieces panel beside it, which is no press, so the widget stays open to see what the
    // panel does to it
    await page.evaluate(() => window.__fenmyr.selectOnly(['s']));
    await page.waitForFunction(() => !document.getElementById('piecePick')?.hidden);
    await still(page);
    const layers = () => attr(page, '.rail [data-rail="layers"]', 'aria-expanded');
    assert.strictEqual(await layers(), 'true', 'with Layers open beside it');
    await page.click('#piecePick', { position: { x: 146, y: 4 } });
    await still(page);
    assert.strictEqual(await layers(), 'true', 'a press in the panel leaves Layers open');
    await key(page, 'Escape');
    assert.ok(await page.evaluate(() => document.getElementById('piecePick')?.hidden), 'Escape closes the panel');
    assert.strictEqual(await layers(), 'true', 'and leaves Layers open');
    await key(page, 'Escape');
    assert.strictEqual(await layers(), 'false', 'the next one closes Layers');
  },
  FOLDED,
);

// a second press on a button that opens a menu closes it, and a third opens it again
const MENU_BUTTONS: [string, string, object][] = [
  ['···', MORE, FOLDED],
  ['the rail’s Zoom', '#railZoom', FOLDED],
  ['the zoom widget’s own button', '#zoom', {}],
];
for (const [name, sel, settings] of MENU_BUTTONS)
  await own(
    `a second press on ${name} closes its menu, and a third opens it`,
    async ({ page }) => {
      const menus = () => page.$$eval('#rowMenu', ms => ms.length);
      await press(page, sel);
      assert.strictEqual(await menus(), 1, 'the first press opens its menu');
      await press(page, sel);
      assert.strictEqual(await menus(), 0, 'the second closes it');
      await press(page, sel);
      assert.strictEqual(await menus(), 1, 'the third opens it again');
    },
    settings,
  );

await own('Shapes says it is open on a phone too', async ({ page, app }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(390, 844));
  await page.waitForFunction(() => document.body.classList.contains('phone'));
  await still(page);
  await page.click('[data-sheet="add"]');
  await page.click('#shTabs [data-t="0"]');
  await page.click('#shBody [data-add="shape"]');
  await still(page);
  assert.ok(await page.$eval('#shapePick', el => el.classList.contains('on')), 'its picker shows');
  assert.strictEqual(await page.$eval('[data-add="shape"]', el => el.getAttribute('aria-expanded')), 'true');
});

await c.check('the search finds ···, the four tools and the five rail buttons', () => {
  const found = Object.values(known).flat().sort();
  const want = [
    '#tbMore',
    ...['coll', 'tpl', 'shape', 'stamp'].map(k => `#tools > [data-add="${k}"]`),
    ...['boards', 'layers', 'colors', 'tray', 'zoom'].map(k => `.rail [data-rail="${k}"]`),
  ].sort();
  assert.deepStrictEqual(
    want.filter(w => !found.includes(w)),
    [],
    `these were not found among ${found.join(', ')}`,
  );
});

c.done();
console.log('openButtons: ok');

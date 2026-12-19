// One dropdown in every look (#1041, DESIGN.md's Dropdown): every select, and every button that opens a list of options and
// shows a caret, has the same radius, the same fill and the same caret, and no select is drawn by the system. The places:
// Settings' birthday, camera and microphone, a note's and a text's selection bar, a doc's style and font, and Myra's model.
// Esc in an open select's list, which the page draws now, closes the list and leaves Settings open.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const LOOKS = [
  { name: 'Default light', settings: { theme: 'light' } },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' } },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' } },
] as const;

const cards = [
  { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  { id: 't', type: 'text', x: 400, y: 0, w: 220, h: 24, r: 0, text: 'Words' },
  { id: 'd', type: 'doc', x: 0, y: 300, w: 300, h: 52, r: 0, title: 'A doc', body: 'Hello' },
];
const board = { id: 'b', name: 'B', cards, links: [], wires: [], tray: [], view: { x: 350, y: 250, z: 1 } };

type Drawn = {
  what: string;
  radius: string;
  fill: string;
  system: boolean;
  caret: { mask: string; fill: string; width: string } | null;
  carets: number;
};
// every select and caret trigger the selector finds in view
const drawn = (page: Page, selector: string) =>
  page.evaluate((sel): Drawn[] => {
    const caretOf = (s: CSSStyleDeclaration) => ({
      mask: s.maskImage,
      fill: window.__paint(s.backgroundColor).join(),
      width: s.width,
    });
    return [...document.querySelectorAll(sel)]
      .filter(e => e.checkVisibility())
      .map(e => {
        const css = getComputedStyle(e),
          select = e instanceof HTMLSelectElement,
          mark = e.querySelector(':scope > :is(.dd-caret, svg.sb-caret, .dt-car)');
        return {
          what: `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${[...e.classList].join('.')} ${e.textContent?.trim().slice(0, 20)}`,
          radius: css.borderTopLeftRadius,
          fill: window.__paint(css.backgroundColor).join(),
          system: select && css.appearance !== 'base-select',
          caret: select ? caretOf(getComputedStyle(e, '::picker-icon')) : mark ? caretOf(getComputedStyle(mark)) : null,
          carets: select ? 1 : e.querySelectorAll('.dd-caret, svg.sb-caret, .dt-car').length,
        };
      });
  }, selector);

const c = checks();
for (const look of LOOKS) {
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, ...look.settings } });
  const { page } = l;
  await installPaint(page);
  const all: Drawn[] = [];
  try {
    const fill = await page.evaluate(() =>
      window.__paint(getComputedStyle(document.body).getPropertyValue('--m-dropdown-bg')).join(),
    );
    const meet = async (where: string, selector: string) => {
      const found = await drawn(page, selector);
      assert.ok(found.length > 0, `${where}: a dropdown in view`);
      all.push(...found);
    };
    await c.check(`${look.name}: every dropdown is drawn alike`, async () => {
      await page.evaluate(() => window.__fenmyr.selectOnly(['n']));
      await still(page);
      await meet("a note's bar", '#selbar .sb-poptrig:has(> .dd-caret, > svg.sb-caret)');
      await page.evaluate(() => window.__fenmyr.selectOnly(['t']));
      await still(page);
      await meet("a text's bar", '#selbar .sb-font, #selbar .sb-poptrig:has(> .dd-caret, > svg.sb-caret)');
      await page.evaluate(() => window.__fenmyr.selectOnly([]));
      await page.click('#mPill');
      await still(page);
      await meet("Myra's model", '#mcModel');
      await page.keyboard.press('Escape');
      await page.click('#gearBtn');
      await still(page);
      await meet("Settings' birthday and devices", '#settings select');
      await page.keyboard.press('Escape');
      await still(page);
      await page.dblclick('[data-id="d"]');
      await page.waitForSelector('#dvTools .dt-style');
      await still(page);
      await meet("a doc's style and font", '#dvTools .dt-drop:has(> .dd-caret, > .dt-car)');
      await page.keyboard.press('Escape');

      const first = all[0];
      assert.ok(first?.caret);
      for (const d of all) {
        assert.ok(!d.system, `${d.what} is not drawn by the system`);
        assert.strictEqual(d.radius, first.radius, `${d.what}: the radius`);
        assert.strictEqual(d.fill, fill, `${d.what}: the dropdown's fill`);
        assert.strictEqual(d.carets, 1, `${d.what}: one caret`);
        assert.deepStrictEqual(d.caret, first.caret, `${d.what}: the one caret`);
      }
      assert.notStrictEqual(first.caret.mask, 'none', 'the caret is drawn');
    });

    await c.check(`${look.name}: Esc closes a select's list and leaves Settings open`, async () => {
      await page.click('#gearBtn');
      await still(page);
      await page.click('#setBdMonth');
      assert.ok(await page.evaluate(() => document.querySelector('#setBdMonth')?.matches(':open')), 'the list opens');
      await page.keyboard.press('Escape');
      await still(page);
      assert.ok(
        !(await page.evaluate(() => document.querySelector('#setBdMonth')?.matches(':open'))),
        'the list closed',
      );
      assert.ok(
        await page.evaluate(() => document.getElementById('settings')?.classList.contains('on')),
        'Settings is open',
      );
    });
  } finally {
    await l.close();
  }
}
c.done();

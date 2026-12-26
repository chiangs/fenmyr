// The new Type ▾, Font, Change icon and Colour fit the bar. At 1280 × 800 the bar for a text with a long font name, a
// whole piece, a font card, an icon and a box folds nothing, and with the Pieces picker open (reaching the bar's row
// at this zoom) it takes more rows first and tucks away no control it showed before them, the piece's Create section and
// Ungroup apart. On a phone at 390 px the strip for a text and for an icon show
// what they did, in the order of selbar/order.ts, the other new controls wait in ···, and Type ▾ and Change icon opened from there sit above the strip,
// inside the window. A font card's strip folds nothing, whatever its font's name. Change icon opened from ··· closes ···
// and says its picker is open.
import assert from 'node:assert';
import { wireframeBoard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const board = wireframeBoard();
const on = (id: string, type: string, x: number, y: number, w: number, h: number, more = {}) => ({
  id,
  type,
  x: 470 + x,
  y,
  w,
  h,
  r: 0,
  color: 'white',
  onFrame: 'empty',
  ...more,
});
board.cards.push(
  on('fbox', 'box', 40, 100, 160, 100, { fill: '#e4e4e7' }),
  // a name past the Font button's 150 px cap
  on('ftext', 'text', 40, 240, 220, 30, { text: 'Hello', size: 18, font: 'Libre Baskerville Display Long' }),
  on('ficon', 'icon', 40, 460, 28, 28, { name: 'star' }),
);
const piece = board.cards.filter(c => 'group' in c && c.group === 'go').map(c => c.id);
const l = await launch({ boards: [board], open: 'wire' });
const { page, app } = l;

// the controls 8c and this change brought, which fold first
const NEW = [
  'Device and size',
  'Size and place',
  'Align on its screen',
  'Font',
  'Size, weight, line height and alignment',
  'Change icon',
  'Colour',
];
// what the bar tucks away with the picker open, its rows used first: before the rows the piece also tucked Stroke and a
// box Corners
const BEFORE: Record<string, string[] | null> = {
  text: [],
  piece: ['Create section · Ctrl+Alt+G', 'Ungroup · Ctrl+Shift+G'],
  font: null,
  icon: [],
  box: [],
};
const SELECTIONS: Record<string, string[]> = { text: ['ftext'], piece, font: ['font'], icon: ['ficon'], box: ['fbox'] };

const strip = () =>
  page.evaluate(() => {
    const bar = document.getElementById('selbar'),
      name = (b: Element | null) => b?.getAttribute('data-tip') || b?.getAttribute('aria-label') || '';
    const shown = [
      ...(bar?.querySelectorAll(
        ':scope > .sb-row > .sb-set > .sb-g > button, :scope > .sb-row > .sb-set > .sb-g > .sb-popw > button',
      ) ?? []),
    ]
      .filter(b => b.checkVisibility())
      .map(name);
    return {
      shown,
      tucked: [...(bar?.querySelector('.sb-morebody')?.children ?? [])].map(g => name(g.querySelector('button'))),
      label: !!bar?.querySelector('.sb-set > .sb-label')?.checkVisibility(),
    };
  });
const select = async (ids: string[]) => {
  await page.evaluate(i => window.__fenmyr.selectOnly(i), ids);
  await still(page);
};
// the window has its new size, and the bar and the page have answered it
const resize = async (w: number, h: number) => {
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setSize(size.w, size.h), { w, h });
  await page.waitForFunction(size => innerWidth === size.w && innerHeight === size.h, { w, h });
  await still(page);
};
// Esc hands the keyboard back to the button that opened the dropdown or picker a frame later. A wait that gives up says
// nothing of what had it instead, so the assertion that follows does.
const keyboardOn = (pop: string) =>
  page.waitForFunction(p => document.activeElement?.getAttribute('data-pop') === p, pop).catch(() => undefined);
// where an open box sits against the strip
const above = (sel: string) =>
  page.evaluate(s => {
    const box = document.querySelector(s)?.getBoundingClientRect(),
      bar = document.getElementById('selbar')?.getBoundingClientRect();
    return !!box && !!bar && box.height > 0 && box.bottom <= bar.top && box.left >= 0 && box.right <= innerWidth;
  }, sel);
const c = checks({
  after: async () => {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await still(page);
  },
});
const { check } = c;

try {
  await resize(1280, 800);
  for (const [what, ids] of Object.entries(SELECTIONS))
    await check(`at 1280, the ${what}`, async () => {
      await select(ids);
      const now = await strip();
      assert.deepStrictEqual([now.tucked, now.label], [[], true], `the bar for the ${what} folds nothing`);
      const before = BEFORE[what];
      if (!before) return;
      await page.click('#selbar [data-pieces]');
      await still(page);
      const old = (await strip()).tucked.filter(n => !NEW.includes(n));
      assert.deepStrictEqual(old.sort(), [...before].sort(), `with the picker open it tucks away what it did before`);
    });

  await resize(390, 844);
  await check('the phone, a text', async () => {
    await select(['ftext']);
    const s = await strip();
    assert.deepStrictEqual(
      s.shown,
      ['Text colour', 'Stroke', 'Add pieces to this screen', 'More', 'Delete'],
      'the strip shows what it did, in the order of the table in selbar/order.ts: Pieces comes after the colours',
    );
    assert.ok(
      ['Font', 'Size, weight, line height and alignment'].every(n => s.tucked.includes(n)),
      `Font and Type ▾ wait in ···: ${s.tucked}`,
    );
    await page.click('#selbar [data-pop="more"]');
    await page.click('#selbar [data-pop="type"]');
    await still(page);
    assert.ok(await above('#selbar [data-popw="type"] > .sb-pop'), 'Type ▾ opens above the strip, inside the window');
    await page.getByRole('button', { name: 'Bold' }).click();
    await still(page);
    const w = await page.evaluate(() => {
      const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === 'ftext');
      return c?.type === 'text' ? c.weight : null;
    });
    assert.strictEqual(w, 700, 'and takes a press: Bold lands');
  });
  // what stood on the strip itself before every control was in a group (the name, Pieces, ··· and Delete) is never
  // shrunk by the strip, and a words button of it keeps the phone's radius
  await check('the phone, what stood on the strip keeps its size and its radius', async () => {
    await select(['ftext']);
    const look = await page.evaluate(() => {
      const flex = (sel: string) => {
        const e = document.querySelector(sel);
        return e ? getComputedStyle(e).flexShrink : null;
      };
      const pieces = document.querySelector('#selbar [data-pieces]');
      return {
        shrinks: [
          flex('#selbar .sb-label'),
          flex('#selbar [data-pieces]'),
          flex('#selbar [data-popw="more"]'),
          flex('#selbar [data-sb="del"]'),
        ],
        radius: pieces ? getComputedStyle(pieces).borderTopLeftRadius : null,
      };
    });
    assert.deepStrictEqual(look, { shrinks: ['0', '0', '0', '0'], radius: '20px' });
  });
  await check('the phone, an icon', async () => {
    await select(['ficon']);
    const s = await strip();
    assert.deepStrictEqual(
      s.shown,
      ['Fill', 'Stroke', 'Add pieces to this screen', 'More', 'Delete'],
      'the strip shows what it did, in the order of the table in selbar/order.ts: Fill, Stroke, then Pieces',
    );
    assert.ok(
      ['Change icon', 'Colour'].every(n => s.tucked.includes(n)),
      `Change icon and Colour in ···: ${s.tucked}`,
    );
    await page.click('#selbar [data-pop="more"]');
    await page.click('#selbar [data-chicon]');
    await still(page);
    const p = await page.evaluate(() => {
      const r = document.getElementById('piecePick')?.getBoundingClientRect(),
        dock = document.getElementById('dock')?.getBoundingClientRect();
      return !!r && !!dock && r.height > 0 && r.bottom <= dock.top && r.left >= 0 && r.right <= innerWidth;
    });
    assert.ok(p, 'Change icon opens the picker above the dock, inside the window');
    assert.strictEqual(await page.locator('#selbar [data-popw="more"].open').count(), 0, 'and ··· closes behind it');
    assert.strictEqual(
      await page.getAttribute('#selbar [data-chicon]', 'aria-expanded'),
      'true',
      'Change icon says its picker is open',
    );
    // a press on Change icon again, as from ···, closes it
    await page.evaluate(() => document.querySelector<HTMLElement>('#selbar [data-chicon]')?.click());
    await still(page);
    assert.ok(await page.evaluate(() => document.getElementById('piecePick')?.hidden), 'a second press closes it');
    assert.strictEqual(
      await page.getAttribute('#selbar [data-chicon]', 'aria-expanded'),
      'false',
      'and Change icon says so',
    );
  });

  await check('the phone, a font card', async () => {
    for (const font of ['Shantell Sans', 'Libre Baskerville Display Long']) {
      await page.evaluate(f => {
        const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === 'font');
        if (c) c.font = f;
        window.__fenmyr.renderAll();
      }, font);
      await select(['font']);
      const s = await strip();
      assert.deepStrictEqual(
        [s.shown, s.tucked, s.label],
        [['Add a label', 'Font', 'Tilt', 'Delete'], [], true],
        `in ${font}, the strip shows its label, Add a label, Font and Tilt, and folds nothing`,
      );
    }
  });

  await check('the phone, a screen’s Font row from the keyboard', async () => {
    await select(['signin']);
    await page.click('#selbar [data-pop="more"]');
    await page.click('#selbar [data-pop="place"]');
    await page.locator('#selbar [data-sbfont="screen"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.closest('#fontPop'));
    await page.keyboard.press('Escape');
    await keyboardOn('more');
    assert.strictEqual(
      await page.evaluate(() => document.activeElement?.getAttribute('data-pop')),
      'more',
      'Esc gives the keyboard back to ···, where the device dropdown folded',
    );
  });

  // narrow enough that three rows don't hold the icon's bar, so Change icon is in ···
  await resize(720, 800);
  await check('at 720, Change icon from ··· gives the keyboard back to ··· on Esc', async () => {
    await select(['ficon']);
    assert.ok((await strip()).tucked.includes('Change icon'), 'Change icon is in ···, or this checks nothing');
    await page.click('#selbar [data-pop="more"]');
    await page.click('#selbar [data-chicon]');
    await page.waitForFunction(() => document.activeElement?.closest('#piecePick'));
    assert.strictEqual(
      await page.locator('#selbar [data-popw="more"].open').count(),
      0,
      '··· closes as the picker opens',
    );
    await page.keyboard.press('Escape');
    await keyboardOn('more');
    assert.strictEqual(
      await page.evaluate(() => document.activeElement?.getAttribute('data-pop')),
      'more',
      'Esc closes the picker, with the keyboard on ···, where Change icon is',
    );
  });

  c.done();
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('pieceBarFit: ok');
} finally {
  await l.close();
}

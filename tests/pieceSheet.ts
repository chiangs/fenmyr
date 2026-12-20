// The Pieces picker as a sheet on a wide window: a Desktop screen at 150% is wider than the room beside it, so the
// picker is a sheet, and the sheet takes only the width its longest group of pieces needs in one row, not the whole free
// view, centred under its screen and inside the board. Its Icons tab keeps that width. tests/barPlace.ts holds where
// a sheet goes for every case; this is the width the app measures for it.
import assert from 'node:assert';
import { calm } from './support/calm.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';

const W = 2400,
  H = 1300;
const board = {
  id: 'dk',
  name: 'Desktop',
  cards: [{ id: 'S', type: 'screen', x: 0, y: 0, w: 1440, h: 1024, r: 0, device: 'Desktop', radius: 10, name: 'Home' }],
  links: [],
  tray: [],
};
const l = await launch({
  boards: [board],
  open: 'dk',
  settings: { keys: false },
  flags: [`--ozone-override-screen-size=${W + 100},${H + 100}`],
});
const { page, app } = l;
const c = checks();

type Seen = {
  dock: string | undefined;
  sheet: { l: number; r: number; w: number };
  stage: { l: number; r: number };
  screen: { l: number; r: number };
  rows: { group: string; tops: number }[];
};
const seen = () =>
  page.evaluate((): Seen => {
    const p = document.getElementById('piecePick'),
      st = document.getElementById('stage')?.getBoundingClientRect(),
      s = document.querySelector('#cards [data-id="S"]')?.getBoundingClientRect();
    if (!p || !st || !s) throw new Error('no picker, stage or screen');
    const r = p.getBoundingClientRect();
    return {
      dock: p.dataset.dock,
      sheet: { l: r.left, r: r.right, w: r.width },
      stage: { l: st.left, r: st.right },
      screen: { l: s.left, r: s.right },
      rows: [...p.querySelectorAll('.pk-group')].map(g => ({
        group: g.getAttribute('aria-label') ?? '',
        tops: new Set([...g.querySelectorAll('.pk-cell')].map(b => Math.round(b.getBoundingClientRect().top))).size,
      })),
    };
  });

try {
  await app.evaluate(({ BrowserWindow }, [w = 0, h = 0]) => BrowserWindow.getAllWindows()[0]?.setSize(w, h), [W, H]);
  await page.waitForFunction(([w = 0, h = 0]) => innerWidth === w && innerHeight === h, [W, H]);
  await page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 300, y: 150, z: 1.5 });
    window.__fenmyr.applyView(0);
    window.__fenmyr.selectOnly(['S']);
  });
  await calm(page);

  await c.check('a sheet holds each group of pieces in one row and no wider', async () => {
    const { dock, sheet, rows, stage } = await seen();
    assert.strictEqual(dock, 'sheet', 'the picker is a sheet beside a screen this wide');
    assert.deepStrictEqual(
      rows.filter(r => r.tops !== 1),
      [],
      'every group of pieces lies in one row',
    );
    assert.ok(sheet.w < (stage.r - stage.l) / 2, `the sheet takes ${sheet.w} px of a ${stage.r - stage.l} px board`);
  });

  await c.check('the sheet sits under the middle of its screen, inside the board', async () => {
    const { sheet, screen, stage } = await seen();
    assert.ok(sheet.l >= stage.l && sheet.r <= stage.r, 'inside the board');
    const off = (sheet.l + sheet.r) / 2 - (screen.l + screen.r) / 2;
    assert.ok(Math.abs(off) < 1, `centred under the screen, ${off} px off`);
  });

  await c.check('the Icons tab keeps the width', async () => {
    const before = (await seen()).sheet.w;
    await page.click('#piecePick .pk-tabs [data-v="icons"]');
    await calm(page);
    assert.strictEqual((await seen()).sheet.w, before);
  });
} finally {
  await l.close();
}
c.done();

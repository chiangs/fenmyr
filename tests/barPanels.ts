// Each row of a stacked selection bar is a panel of its own, as wide as its own controls: the bar draws nothing, each row is
// drawn as a one-row bar is in the same look (its fill, glass, corner, padding, height and shadow), the empty area beside a
// short row belongs to the board, and the 6 px between two rows still counts as the bar, so a bar the pointer holds stays
// where it is as the pointer crosses from one row to the next.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { barRowsPage, SELECTIONS } from './support/barRowsKit.ts';
import { board } from './support/barSelections.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-bar-panels-'));
fs.mkdirSync(path.join(state, 'caelestia'), { recursive: true });

type Look = { name: string; settings: Record<string, unknown>; scheme?: 'white' | 'black' };
const LOOKS: Look[] = [
  { name: 'Default light', settings: { theme: 'light' } },
  { name: 'Default dark', settings: { theme: 'dark' } },
  { name: 'Default light with Glass panels', settings: { theme: 'light', glassPanels: true } },
  { name: 'Default dark with Glass panels', settings: { theme: 'dark', glassPanels: true } },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' } },
  { name: 'Clear with Glass panels', settings: { theme: 'light', lightTheme: 'clear', glassPanels: true } },
  { name: 'Lantern', settings: { theme: 'dark', darkTheme: 'lantern' } },
  { name: 'Lantern with Glass panels', settings: { theme: 'dark', darkTheme: 'lantern', glassPanels: true } },
  { name: 'Fog light', settings: { theme: 'light', lightTheme: 'fog' } },
  { name: 'Fog dark', settings: { theme: 'dark', darkTheme: 'fog' } },
  { name: 'Midsummer', settings: { theme: 'light', lightTheme: 'midsummer' } },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' } },
  { name: 'Caelestia on Default light', settings: { theme: 'light' }, scheme: 'white' },
  { name: 'Caelestia on Default dark', settings: { theme: 'dark' }, scheme: 'black' },
];

const THREE = ['note', 'myranote', 'dated'];
// where the notes are on the window for the bar to be above them and below them, whose rows run the other way up
const SIDES = [
  ['above', 450],
  ['below', 100],
] as const;

// what a panel is drawn with, as the page computes it: the bar itself when it is one row, else a row (by its place) and the plate
// under it that draws its shadow, and the layers a glass panel draws behind its controls
const paint = (page: Page, row: number | null) =>
  page.evaluate((row): Record<string, unknown> => {
    const bar = document.getElementById('selbar'),
      el = row === null ? bar : bar?.querySelectorAll(':scope > .sb-row')[row],
      under = row === null ? bar : el?.querySelector(':scope > .sb-plate');
    if (!el || !under) throw new Error(`no panel ${row}`);
    const s = getComputedStyle(el),
      before = getComputedStyle(el, '::before'),
      after = getComputedStyle(el, '::after');
    return {
      corner: [s.borderRadius, s.getPropertyValue('corner-shape')],
      padding: s.padding,
      height: s.height,
      ground: getComputedStyle(under).backgroundColor,
      shadow: getComputedStyle(under).boxShadow,
      // the blur and the fill, which a raised or solid look draws without a blur
      before: [before.content, before.backdropFilter],
      after: [after.content, after.backgroundColor, after.backgroundImage, after.backdropFilter],
    };
  }, row);

const bare = (page: Page) =>
  page.evaluate(() => {
    const bar = document.getElementById('selbar');
    if (!bar) throw new Error('no bar');
    const s = getComputedStyle(bar);
    return {
      stacked: bar.classList.contains('sb-stacked'),
      fill: [s.backgroundColor, s.backgroundImage],
      shadow: s.boxShadow,
      padding: s.padding,
      blur: [getComputedStyle(bar, '::before').content, getComputedStyle(bar, '::after').content],
    };
  });

const c = checks();
for (const look of LOOKS) {
  if (look.scheme)
    fs.copyFileSync(
      path.join(import.meta.dirname, 'fixtures/caelestia', `${look.scheme}.json`),
      path.join(state, 'caelestia', 'scheme.json'),
    );
  const l = await launch({
    boards: [board],
    open: 'every',
    settings: { ...look.settings, caelestia: !!look.scheme },
    env: { XDG_STATE_HOME: state },
  });
  const kit = barRowsPage(l);
  try {
    if (look.scheme) await l.page.waitForFunction(() => document.body.classList.contains('following-caelestia'));
    await kit.resize(1440, 900);
    await kit.view(300, 300);
    await kit.select(['swatch']);
    await c.check(`${look.name}: a bar of one row is the panel the rows are drawn as`, async () => {
      const one = await kit.layoutOf('the swatch');
      assert.strictEqual(one.rows.length, 1, 'the swatch takes one row');
      const bar = await paint(l.page, null);
      await kit.resize(1100, 800);
      await kit.view(300, 300);
      await kit.select(THREE);
      const got = await kit.layoutOf('three notes');
      assert.ok(got.rows.length > 1, `three notes stack: ${got.rows.length} rows`);
      const stacked = await bare(l.page);
      assert.strictEqual(stacked.stacked, true, 'the bar is stacked');
      assert.deepStrictEqual(
        [stacked.fill, stacked.shadow, stacked.padding, stacked.blur],
        [['rgba(0, 0, 0, 0)', 'none'], 'none', '0px', ['none', 'none']],
        'a stacked bar draws nothing itself: no fill, shadow, padding or glass layers',
      );
      for (const n of [0, got.rows.length - 1])
        assert.deepStrictEqual(
          await paint(l.page, n),
          bar,
          `row ${n + 1} is drawn as a one-row bar is in ${look.name}`,
        );
    });
    await c.check(`${look.name}: a row's shadow is under the controls of every row`, async () => {
      // the plates and the glass of every row are in the bar's one stacking context, below every control, so no row's shadow
      // falls on another's controls
      const order = await l.page.evaluate(() => {
        const bar = document.getElementById('selbar');
        if (!bar) throw new Error('no bar');
        const z = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo).zIndex;
        return [...bar.querySelectorAll(':scope > .sb-row')].map(row => ({
          row: getComputedStyle(row).position,
          plate: z(row.querySelector(':scope > .sb-plate') ?? row),
          glass: [z(row, '::before'), z(row, '::after')],
          context: getComputedStyle(row).isolation,
        }));
      });
      for (const o of order)
        assert.ok(Number(o.plate) < Number(o.glass[0]), `the plate is under the glass: ${JSON.stringify(o)}`);
      assert.ok(
        order.every(o => o.context === 'auto'),
        'a row is no stacking context of its own, which would draw its shadow over the next row',
      );
    });
    assert.deepStrictEqual(l.errors, [], `${look.name}: no page errors`);
  } finally {
    await l.close();
  }
}
fs.rmSync(state, { recursive: true, force: true });

// The geometry of each panel, a press beside a short row and the gap between two rows, in the default look
const l = await launch({ boards: [board], open: 'every', settings: { gridSize: 20 } });
const { page, resize, select, view, layoutOf, frames } = barRowsPage(l);
try {
  type Strip = { right: number; last: number; left: number; first: number; width: number; top: number; bottom: number };
  const strips = () =>
    page.evaluate((): Strip[] => {
      const live = (e: Element) =>
        !e.closest('.sb-pop') && !e.matches('.sb-plate') && e.getBoundingClientRect().width > 0;
      return [...document.querySelectorAll('#selbar > .sb-row')].map(row => {
        const r = row.getBoundingClientRect(),
          kids = [...row.querySelectorAll('*')].filter(live).map(e => e.getBoundingClientRect());
        return {
          right: r.right,
          last: Math.max(...kids.map(k => k.right)),
          left: r.left,
          first: Math.min(...kids.map(k => k.left)),
          width: r.width,
          top: r.top,
          bottom: r.bottom,
        };
      });
    });

  await c.check(
    'every row of every stacked bar ends its padding past its last control, and starts it before its first',
    async () => {
      let stacked = 0,
        short = 0;
      for (const [width, height] of [
        [1100, 800],
        [1280, 800],
        [900, 800],
      ] as const) {
        await resize(width, height);
        await view(300, 300);
        for (const [what, ids] of SELECTIONS) {
          await select(ids);
          const got = await layoutOf(what);
          if (got.rows.length < 2) continue;
          stacked++;
          const rows = await strips();
          assert.strictEqual(rows.length, got.rows.length, `${what}: ${rows.length} panels`);
          for (const [i, r] of rows.entries()) {
            assert.ok(
              Math.abs(r.right - r.last - 7) <= 1,
              `${what} at ${width}: row ${i} ends ${r.right - r.last} px past its last control`,
            );
            assert.ok(
              Math.abs(r.first - r.left - 7) <= 1,
              `${what} at ${width}: row ${i} starts ${r.first - r.left} px before its first control`,
            );
            if (r.width < got.bar.w - 20) short++;
          }
        }
      }
      assert.ok(stacked >= 10, `${stacked} stacked bars were walked`);
      assert.ok(short >= 5, `${short} rows were shorter than their bar, or this checks nothing of the empty room`);
    },
  );

  // a card under the empty area, a press there reaches it: a bar of three rows of three notes, with a screen and a text sized
  // so the short row has room beside it
  await resize(1100, 800);
  await view(300, 300);
  const empty = async (ids = THREE) => {
    await select(ids);
    await frames();
    const rows = await strips();
    const bar = await layoutOf('three notes');
    const row = [...rows.keys()].sort((a, b) => (rows[a]?.width ?? 0) - (rows[b]?.width ?? 0))[0] ?? 0,
      r = rows[row];
    assert.ok(r && bar.bar.w - r.width > 60, `a short row has room beside it: ${bar.bar.w} and ${r?.width}`);
    return { x: r.right + 30, y: (r.top + r.bottom) / 2, rows };
  };
  const reach = (x: number, y: number) =>
    page.evaluate(
      ([x, y]) => {
        const el = document.elementFromPoint(x ?? 0, y ?? 0);
        return { bar: !!el?.closest('.selbar'), what: el?.id || el?.className || el?.tagName || 'nothing' };
      },
      [x, y],
    );
  await c.check('the empty area beside a short row belongs to the board: it is not the bar', async () => {
    const at = await empty();
    assert.deepStrictEqual(
      (await reach(at.x, at.y)).bar,
      false,
      `beside the short row is ${JSON.stringify(await reach(at.x, at.y))}`,
    );
  });
  await c.check('a right-click beside a short row reaches the board, not the bar', async () => {
    const at = await empty();
    const heard = page.evaluate(
      () =>
        new Promise<string>(done =>
          document.addEventListener(
            'contextmenu',
            e => done(e.target instanceof Element && e.target.closest('.selbar') ? 'bar' : 'board'),
            {
              once: true,
            },
          ),
        ),
    );
    await page.mouse.click(at.x, at.y, { button: 'right' });
    assert.strictEqual(await heard, 'board', 'the right-click reached the board');
    await page.keyboard.press('Escape');
    await view(300, 300);
  });
  await c.check('a wheel beside a short row moves the board, not the bar', async () => {
    const at = await empty();
    const before = await page.evaluate(() => ({ ...window.__fenmyr.view }));
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, 120);
    await page.waitForFunction(v => window.__fenmyr.view.y !== v.y || window.__fenmyr.view.z !== v.z, before);
    await view(300, 300);
  });
  await c.check('a press and a drag beside a short row start on the card or board beneath', async () => {
    await view(300, 300);
    const at = await empty();
    // the card the bar stands over: the first press selects it where the bar is not, and a drag from there moves it
    const under = await page.evaluate(
      ([x, y]) =>
        document.elementFromPoint(x ?? 0, y ?? 0)?.closest<HTMLElement>('#cards [data-id]')?.dataset.id ?? null,
      [at.x, at.y],
    );
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 30, at.y + 30, { steps: 5 });
    await page.mouse.up();
    await quiet(page, { motion: false });
    const sel = await page.evaluate(() =>
      [...document.querySelectorAll('#cards .card.sel')].map(e => (e instanceof HTMLElement ? e.dataset.id : '')),
    );
    assert.ok(
      under ? sel.includes(under) && !THREE.every(id => sel.includes(id)) : !THREE.every(id => sel.includes(id)),
      `the press reached ${under ?? 'the board'} and not the bar: ${sel}`,
    );
  });

  for (const [side, y] of SIDES)
    await c.check(
      `the 6 px between two rows of a bar ${side} its card is the bar, over the width the rows share, and no wider`,
      async () => {
        await view(300, y);
        const { rows } = await empty(['note']);
        assert.strictEqual((await layoutOf('a note')).side, side, `the bar is ${side} the note`);
        const [a, b] = [...rows].sort((p, q) => p.top - q.top);
        assert.ok(a && b, 'two rows');
        const gap = (a.bottom + b.top) / 2,
          shared = Math.min(a.width, b.width);
        assert.ok(Math.abs(b.top - a.bottom - 6) < 0.5, `the rows are ${b.top - a.bottom} px apart`);
        assert.strictEqual((await reach(a.left + shared / 2, gap)).bar, true, 'the gap under both rows is the bar');
        assert.strictEqual((await reach(a.left + 3, gap)).bar, true, 'at the rows start too');
        assert.strictEqual((await reach(a.left + shared - 3, gap)).bar, true, 'and at the end of the narrower one');
        if (Math.abs(a.width - b.width) > 12)
          assert.strictEqual((await reach(a.left + shared + 6, gap)).bar, false, 'but not beyond the narrower one');
      },
    );

  for (const [side, y] of SIDES)
    await c.check(
      `the pointer crossing the gap from one row to the next of a bar ${side} its card leaves a held bar where it is`,
      async () => {
        await view(300, y);
        await select(['note']);
        await frames();
        assert.strictEqual((await layoutOf('a note')).side, side, `the bar is ${side} the note`);
        const [a, b] = [...(await strips())].sort((p, q) => p.top - q.top);
        assert.ok(a && b, 'two rows to cross');
        const x = a.left + Math.min(a.width, b.width) / 2,
          top = async () => page.evaluate(() => document.getElementById('selbar')?.getBoundingClientRect().top ?? 0);
        await page.mouse.move(x, (a.top + a.bottom) / 2);
        await page.mouse.move(x + 2, (a.top + a.bottom) / 2);
        await quiet(page, { motion: false });
        const held = await top();
        // a nudge would move an unheld bar with its cards, 16 px at this zoom
        for (let y = Math.floor(a.bottom) - 2; y <= Math.ceil(b.top) + 2; y++) {
          await page.mouse.move(x, y);
          await page.keyboard.press('ArrowDown');
          await quiet(page, { motion: false });
          assert.strictEqual(
            await top(),
            held,
            `with the pointer ${y - a.bottom} px under the first row the bar is where it was`,
          );
          await page.keyboard.press('ArrowUp');
          await quiet(page, { motion: false });
        }
      },
    );
  // The bar is measured from the markup just written, which is one row whatever the last bar was: a bar left stacked has no padding
  // of its own to read, so a bar that follows one reads 14 px less than it has, and takes a row too few for its room
  await c.check('a bar drawn after a stacked one takes the rows it takes drawn first', async () => {
    await resize(1280, 800);
    await view(0, 0);
    const shaped = async (ids: string[], what: string) => {
      await select(ids);
      const got = await layoutOf(what);
      return { rows: got.rows.map(r => r.keys), tucked: got.tucked, fits: got.bar.w <= got.room + 0.5, w: got.bar.w };
    };
    const first = await shaped([], 'a wire');
    await shaped(['title'], 'a title');
    const after = await shaped([], 'a wire');
    assert.deepStrictEqual(after, first, 'the wire has the same rows, tucks and width after a title as before it');
    assert.ok(after.fits, `and is no wider than its room: ${after.w} px`);
  });
  // A dropdown stands 14 px off its trigger, and opens up when its room above it, from the top of its own row, is as tall as it
  // is and the gap the window keeps; a row of a stacked bar has its own 6 px of padding, which the bar itself no longer has
  await c.check('a dropdown from a stacked bar counts its room from its own row, which has the padding', async () => {
    await resize(1100, 800);
    await view(0, 500);
    await select(['note']);
    // the dropdown nearest the top of the bar, in whichever row it is
    const trigger = await page.evaluate(() => {
      const found = [
        ...document.querySelectorAll<HTMLElement>('#selbar > .sb-row .sb-popw > [data-pop]:not([data-pop="more"])'),
      ].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      return found[0]?.dataset.pop ?? '';
    });
    assert.ok(trigger, 'the bar has a dropdown');
    const topOf = () =>
      page.evaluate(
        id => document.querySelector(`#selbar [data-pop="${id}"]`)?.getBoundingClientRect().top ?? NaN,
        trigger,
      );
    const opened = async () => {
      await page.click(`#selbar [data-pop="${trigger}"]`);
      await frames();
      return page.evaluate(id => {
        const w = document.querySelector(`#selbar [data-popw="${id}"]`);
        return {
          down: !!w?.classList.contains('down'),
          h: w?.querySelector<HTMLElement>(':scope > .sb-pop')?.offsetHeight ?? 0,
        };
      }, trigger);
    };
    const { h } = await opened();
    await page.keyboard.press('Escape');
    assert.ok(h > 60, `the dropdown is ${h} px tall`);
    let y = 500;
    const place = async (top: number) => {
      for (let i = 0; i < 3 && Math.abs((await topOf()) - top) > 0.5; i++) {
        y += top - (await topOf());
        await view(0, y);
      }
      assert.ok(Math.abs((await topOf()) - top) <= 0.5, `the trigger is ${top} px down, not ${await topOf()}`);
    };
    // the popup would reach 15 px from the top of the window, which is less than the 12 the window keeps and the 6 of the row
    await place(h + 14 + 15);
    assert.strictEqual((await opened()).down, true, 'with 15 px to spare over the 14 it stands off, it opens down');
    await page.keyboard.press('Escape');
    await place(h + 14 + 22);
    assert.strictEqual((await opened()).down, false, 'with 22 px to spare it opens up');
    await page.keyboard.press('Escape');
  });
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
c.done();
console.log('BAR PANELS OK');

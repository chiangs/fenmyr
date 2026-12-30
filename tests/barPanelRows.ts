// The outline of a stacked selection bar's panel (src/web/selbar/panel.ts) ends 7 px past each row's last control, or where the
// wider neighbour ends when the two are less than 28 px apart; everything inside it, the 6 px between two rows included, is the
// bar, so a bar the pointer holds stays where it is as the pointer crosses from one row to the next; and what the outline leaves
// out, the notch beside a short row, is the board's: a press, a drag, a wheel and a right-click there reach what is beneath.
// The panel is decoration to assistive technology. tests/barPanels.ts has how it is drawn in every look.
import assert from 'node:assert';
import { endsOf, hits, outlineHolds, readBar } from './support/barOutlineKit.ts';
import { barRowsPage, SELECTIONS } from './support/barRowsKit.ts';
import { board } from './support/barSelections.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const THREE = ['note', 'myranote', 'dated'];
// where the note is on the window for the bar to be above it and below it, whose rows run the other way up
const SIDES = [
  ['above', 450],
  ['below', 100],
] as const;

const c = checks();
const l = await launch({ boards: [board], open: 'every', settings: { gridSize: 20 } });
const { page, resize, select, view, layoutOf, frames } = barRowsPage(l);
try {
  await c.check('the outline ends 7 px past each row’s last control, or with a wider row beside it', async () => {
    let stacked = 0,
      stepped = 0,
      lined = 0;
    for (const [width, height] of [
      [1100, 800],
      [1280, 800],
      [900, 800],
    ] as const) {
      await resize(width, height);
      await view(300, 300);
      for (const [what, ids] of SELECTIONS) {
        await select(ids);
        if ((await layoutOf(what)).rows.length < 2) continue;
        await still(page);
        const got = await outlineHolds(page, `${what} at ${width}`);
        stacked++;
        lined += got.lined;
        if (got.stepped) stepped++;
      }
    }
    assert.ok(stacked >= 10, `${stacked} stacked bars were walked`);
    assert.ok(stepped >= 5, `${stepped} of them step, or this checks nothing of the notches`);
    // a pair of rows within 28 px of each other, which line up, comes with some selections at some widths and not others
    console.log(`rows lined up with a wider one: ${lined}`);
  });

  // a card under the notch: a press there reaches it
  await resize(1100, 800);
  await view(300, 300);
  const notch = async (ids = THREE) => {
    await select(ids);
    await frames();
    await still(page);
    const bar = await readBar(page),
      { drawn } = endsOf(bar),
      widest = Math.max(...drawn),
      i = drawn.findIndex(e => widest - e > 60),
      row = bar.rows[i];
    assert.ok(row, `a short row has a notch beside it: ${drawn}`);
    return { x: bar.left + (drawn[i] ?? 0) + 24, y: (row.top + row.bottom) / 2, bar };
  };
  await c.check('the notch beside a short row belongs to the board: it is not the bar', async () => {
    const at = await notch();
    assert.strictEqual(await hits(page, at.x, at.y), false, `beside the short row, at ${at.x}, ${at.y}, is the board`);
  });
  await c.check('a right-click in the notch reaches the board, not the bar', async () => {
    const at = await notch();
    // it listens before the press is sent, or a press that got there first would leave the test waiting for ever
    await page.evaluate(() =>
      document.addEventListener(
        'contextmenu',
        e => {
          const bar = e.target instanceof Element && e.target.closest('.selbar');
          document.body.dataset.rightClicked = bar ? 'bar' : 'board';
        },
        { once: true },
      ),
    );
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await page.waitForFunction(() => document.body.dataset.rightClicked);
    const reached = await page.evaluate(() => document.body.dataset.rightClicked);
    assert.strictEqual(reached, 'board', 'the right-click reached the board');
    await page.keyboard.press('Escape');
    await view(300, 300);
  });
  await c.check('a wheel in the notch moves the board, not the bar', async () => {
    const at = await notch();
    const before = await page.evaluate(() => ({ ...window.__fenmyr.view }));
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, 120);
    await page.waitForFunction(v => window.__fenmyr.view.y !== v.y || window.__fenmyr.view.z !== v.z, before);
    await view(300, 300);
  });
  await c.check('a press and a drag in the notch start on the card or board beneath', async () => {
    await view(300, 300);
    const at = await notch();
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
    await c.check(`the 6 px between two rows of a bar ${side} its card is the bar, where the outline is`, async () => {
      await view(300, y);
      await select(['note']);
      await frames();
      await still(page);
      assert.strictEqual((await layoutOf('a note')).side, side, `the bar is ${side} the note`);
      const bar = await readBar(page),
        { drawn } = endsOf(bar),
        [a, b] = bar.rows;
      assert.ok(a && b, 'two rows');
      const gap = (a.bottom + b.top) / 2,
        shared = Math.min(drawn[0] ?? 0, drawn[1] ?? 0);
      assert.ok(Math.abs(b.top - a.bottom - 6) < 0.5, `the rows are ${b.top - a.bottom} px apart`);
      assert.strictEqual(await hits(page, bar.left + shared / 2, gap), true, 'the gap under both rows is the bar');
      assert.strictEqual(await hits(page, bar.left + 12, gap), true, 'at the rows’ start too');
      assert.strictEqual(await hits(page, bar.left + shared - 14, gap), true, 'and near the end of the narrower');
      // the gap is the wider row's panel: it goes on to where that ends, less the curve of its corner, and no further
      const wide = Math.max(drawn[0] ?? 0, drawn[1] ?? 0);
      if (wide - shared > 28)
        assert.strictEqual(await hits(page, bar.left + wide + 6, gap), false, 'but not past the wider');
    });

  for (const [side, y] of SIDES)
    await c.check(
      `the pointer crossing the gap from one row to the next of a bar ${side} its card leaves a held bar where it is`,
      async () => {
        await view(300, y);
        await select(['note']);
        await frames();
        assert.strictEqual((await layoutOf('a note')).side, side, `the bar is ${side} the note`);
        await still(page);
        const bar = await readBar(page),
          { drawn } = endsOf(bar),
          [a, b] = bar.rows;
        assert.ok(a && b, 'two rows to cross');
        const x = bar.left + Math.min(drawn[0] ?? 0, drawn[1] ?? 0) / 2,
          top = async () => page.evaluate(() => document.getElementById('selbar')?.getBoundingClientRect().top ?? 0);
        await page.mouse.move(x, (a.top + a.bottom) / 2);
        await page.mouse.move(x + 2, (a.top + a.bottom) / 2);
        await quiet(page, { motion: false });
        const held = await top();
        // a nudge would move an unheld bar with its cards, 16 px at this zoom
        for (let at = Math.floor(a.bottom) - 2; at <= Math.ceil(b.top) + 2; at++) {
          await page.mouse.move(x, at);
          await page.keyboard.press('ArrowDown');
          await quiet(page, { motion: false });
          assert.strictEqual(
            await top(),
            held,
            `with the pointer ${at - a.bottom} px under the first row the bar is where it was`,
          );
          await page.keyboard.press('ArrowUp');
          await quiet(page, { motion: false });
        }
      },
    );

  await c.check('a bar that is fading out, or is under an open doc, takes no press', async () => {
    await resize(1100, 800);
    await view(300, 300);
    await select(THREE);
    await still(page);
    const taken = await page.evaluate(() => {
      const bar = document.getElementById('selbar'),
        stage = document.getElementById('stage');
      if (!bar || !stage) throw new Error('no bar');
      const r = bar.getBoundingClientRect();
      const count = () => {
        let n = 0;
        for (let x = r.left + 2; x < r.right; x += 9)
          for (let y = r.top + 2; y < r.bottom; y += 5) if (document.elementFromPoint(x, y)?.closest('.selbar')) n++;
        return n;
      };
      // each state is a class, set and read before the page can draw a frame
      const under = (el: Element, name: string) => {
        el.classList.add(name);
        const n = count();
        el.classList.remove(name);
        return n;
      };
      return { shown: count(), paused: under(bar, 'paused'), doc: under(stage, 'doc-open') };
    });
    assert.ok(taken.shown > 100, `the bar takes presses while it is shown: ${taken.shown}`);
    assert.deepStrictEqual([taken.paused, taken.doc], [0, 0], 'and at no point while it is not');
  });

  // a box gets its edge as an outline on its fill layer, as the toolbar does; the panel's is a line along its steps
  const edge = () =>
    page.evaluate(() => {
      const line = document.querySelector('#selbar .sb-edge'),
        tools = document.getElementById('tools'),
        tint = document.querySelector('#selbar .sb-tint');
      if (!line || !tools || !tint) throw new Error('no edge to read');
      const box = getComputedStyle(tools, '::after'),
        drawn = line.getBoundingClientRect(),
        bar = tint.getBoundingClientRect();
      return {
        line: getComputedStyle(line).stroke,
        box: box.outlineStyle === 'none' ? 'none' : box.outlineColor,
        fits: Math.abs(drawn.width - bar.width) < 3 && Math.abs(drawn.height - bar.height) < 3,
      };
    });
  await c.check('the panel has a box’s 1 px edge where contrast or forced colours ask for one', async () => {
    await select(THREE);
    await still(page);
    assert.deepStrictEqual(await edge(), { line: 'none', box: 'none', fits: true }, 'none is asked for');
    for (const media of [{ contrast: 'more' }, { forcedColors: 'active' }] as const) {
      await page.emulateMedia(media);
      await still(page);
      const got = await edge(),
        what = JSON.stringify(media);
      assert.notStrictEqual(got.box, 'none', `${what}: the toolbar has an edge`);
      assert.strictEqual(got.line, got.box, `${what}: the panel's is the same colour`);
      assert.ok(got.fits, `${what}: and goes round the panel`);
      await page.emulateMedia({ contrast: null, forcedColors: null });
    }
  });

  await c.check('the panel is decoration for assistive technology: hidden, and with nothing to focus', async () => {
    await resize(1100, 800);
    await view(300, 300);
    await select(THREE);
    await still(page);
    const got = await page.evaluate(() => {
      const panel = document.querySelector('#selbar > .sb-panel');
      return {
        hidden: panel?.getAttribute('aria-hidden'),
        focusable: panel?.querySelectorAll('button, a, input, select, textarea, [tabindex]').length,
        pressable: panel?.querySelectorAll('[role]').length,
      };
    });
    assert.deepStrictEqual(got, { hidden: 'true', focusable: 0, pressable: 0 });
  });
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
c.done();
console.log('BAR PANEL ROWS OK');

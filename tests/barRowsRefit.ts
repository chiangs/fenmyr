// The selection bar is laid out again, without being drawn again, when what it was laid out for changes: typing in a note
// brings its lists onto the bar and typing ending takes them off, a Text size that says a longer number leaves the bar in
// its room, the Pieces picker docked beside a screen keeps the bar's layout still for 20 frames, and a prototype's board
// column dragged narrower and wider gives the bar the rows and tucks its room says.
import assert from 'node:assert';
import { barHeight, MAX_ROWS } from '../src/web/selbar/rows.ts';
import { barRowsPage, keysOf, read, shape } from './support/barRowsKit.ts';
import { board } from './support/barSelections.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { quiet, rect, still } from './support/settled.ts';

const c = checks();
const l = await launch({ boards: [board], open: 'every' });
const { page, frames, resize, select, view, layoutOf, isTheRule, settles, stripRoom } = barRowsPage(l);

try {
  // Typing in a note brings its lists onto the bar, and the bar is laid out again for them, and again when typing ends
  await resize(1100, 800);
  await view(0, 0);
  await c.check('typing in a note lays the bar out again for its lists, and again when typing ends', async () => {
    await select(['note']);
    const before = await layoutOf('the note');
    assert.ok(!keysOf(before).includes('lists'), 'the lists are not on the bar until the note is typed in');
    await page.evaluate(() => window.__fenmyr.startEdit('note'));
    await page.waitForFunction(() => document.querySelector('#selbar.typing [data-fmt="bullets"]')?.checkVisibility());
    await quiet(page, { motion: false });
    const typing = await layoutOf('the note typed in');
    assert.ok(keysOf(typing).includes('lists'), `the lists are on the bar: ${keysOf(typing)}`);
    assert.ok(typing.bar.w <= typing.room + 0.5, `the bar is ${typing.bar.w} px wide in ${typing.room} px of room`);
    assert.strictEqual(typing.bar.h, barHeight(typing.rows.length), 'and as tall as its rows');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('selbar')?.classList.contains('typing'));
    await quiet(page, { motion: false });
    assert.deepStrictEqual(shape(await layoutOf('the note')), shape(before), 'the bar is as it was when typing ends');
  });

  // A Text size trigger that says a longer number without the bar being drawn again doesn't push its row past the room,
  // in the window the bar fits easily and in one whose room is a pixel or two more than its widest row
  const grows = async (what: string) => {
    await select(['note']);
    const before = await layoutOf(`the note in ${what}`);
    await page.click('#selbar [data-pop="size"]');
    await page.fill('#selbar [data-fsnum]', '400');
    await frames(4);
    const after = await layoutOf(`the note with a size of 400 in ${what}`);
    assert.deepStrictEqual(shape(after), shape(before), `the rows are the same in ${what}`);
    assert.ok(
      after.bar.w <= after.room + 0.5,
      `the bar is ${after.bar.w} px wide in ${after.room} px of room, ${what}`,
    );
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#selbar .sb-popw.open'));
  };
  await c.check('a Text size that grows without a redraw leaves the bar in its room, in its rows', () =>
    grows('a window with room to spare'),
  );
  await c.check('and in a room that is a pixel or two more than its widest row', async () => {
    await resize(1440, 900);
    await view(0, 0);
    // the size is back to two digits, as the test before left it at three
    await select(['note']);
    await page.click('#selbar [data-pop="size"]');
    await page.fill('#selbar [data-fsnum]', '18');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#selbar .sb-popw.open'));
    await select(['note']);
    const wide = await layoutOf('the note in the wide window');
    // the room follows the window's width one for one
    await resize(Math.round(1440 - (wide.room - wide.bar.w) + 2), 900);
    await select(['note']);
    const tight = await layoutOf('the note in the tight window');
    assert.ok(
      tight.room - wide.bar.w >= 0 && tight.room - wide.bar.w <= 4,
      `the room is ${tight.room} px for a widest row of ${wide.bar.w} px`,
    );
    await grows('a room a pixel or two more than its widest row');
    await resize(1100, 800);
  });

  // A window that becomes a phone, and one that stops being one, with the bar up and its selection kept: the widths it was
  // measured by were another layout's, so it is measured again
  await c.check(
    'the bar is laid out again, with its selection kept, when the window becomes a phone and back',
    async () => {
      for (const id of ['image', 'shape', 'vnote', 'box']) {
        await resize(1440, 900);
        await view(0, 0);
        await select([id]);
        const wide = await layoutOf(`the ${id}`);
        await resize(390, 844);
        await quiet(page, { motion: false });
        const strip = await layoutOf(`the ${id} on a phone`);
        assert.strictEqual(strip.rows.length, 1, `the ${id}'s strip is one row`);
        await isTheRule(`the ${id} on a phone`, strip, await stripRoom(), 1);
        await resize(1440, 900);
        await quiet(page, { motion: false });
        assert.deepStrictEqual(
          shape(await layoutOf(`the ${id}`)),
          shape(wide),
          `the ${id}'s bar is as it was when the window is wide again`,
        );
      }
    },
  );

  // The Pieces picker docked beside a screen reaches the bar's row on the screen's side, and the bar keeps one layout
  await resize(1280, 800);
  await c.check('with the picker docked beside a screen and a piece on it, the bar keeps one layout', async () => {
    await page.evaluate(() => {
      Object.assign(window.__fenmyr.view, { x: -700, y: 160, z: 0.6 });
      window.__fenmyr.applyView();
    });
    await page.waitForFunction(() => !document.getElementById('stage')?.classList.contains('moving'));
    await select(['frame']);
    await page.click('#selbar [data-pieces]');
    await page.waitForFunction(() => document.getElementById('piecePick')?.dataset.dock);
    await quiet(page, { motion: false });
    await settles('the screen with its picker');
    await select(['onscreen']);
    await settles('a piece on the screen, the picker still open');
    await page.keyboard.press('Escape');
  });

  // A dropdown that is open keeps its button where it is, so the bar waits for it to close before it is laid out again
  await c.check('a bar with a dropdown open is laid out again when the dropdown closes, not before', async () => {
    await resize(1440, 900);
    await view(0, 0);
    await select(['note']);
    const wide = await layoutOf('the note');
    await page.click('#selbar [data-pop="color"]');
    await page.waitForSelector('#selbar .sb-popw.open');
    await resize(1100, 800);
    await quiet(page, { motion: false });
    assert.ok(
      await page.evaluate(() => !!document.querySelector('#selbar .sb-popw.open')),
      'the dropdown is still open',
    );
    assert.deepStrictEqual(
      shape(await layoutOf('the note')),
      shape(wide),
      'and the bar is as it was in the wider window',
    );
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#selbar .sb-popw.open'));
    await quiet(page, { motion: false });
    const narrow = await layoutOf('the note in the narrower window');
    assert.ok(
      narrow.rows.length > wide.rows.length,
      `the closed dropdown lets it take more rows: ${wide.rows.length}, ${narrow.rows.length}`,
    );
    await isTheRule('the note in the narrower window', narrow, narrow.room, MAX_ROWS);
    await page.keyboard.press('Escape');
  });

  // The room beside a screen's picker is read for the rows the bar needs and no more: a bar that is one row above its
  // screen stays there, and isn't put under it, in the picker's rows, for a height it never takes
  await resize(1440, 900);
  await c.check('a screen whose bar is one row above it stays so with the picker open beside it', async () => {
    const frame = await page.evaluate(() => {
      const f = window.__fenmyr.board.cards.find(card => card.id === 'frame');
      return f ? { x: f.x, y: f.y } : null;
    });
    assert.ok(frame, 'the board has the screen');
    // the screen's top is 200 px down: a row of 50 px fits above it, and rows of 162 px don't
    await page.evaluate(
      ([x, y]) => {
        Object.assign(window.__fenmyr.view, { x, y, z: 0.24 });
        window.__fenmyr.applyView();
      },
      [1026 - 0.24 * frame.x, 200 - 0.24 * frame.y],
    );
    await page.waitForFunction(() => !document.getElementById('stage')?.classList.contains('moving'));
    await select(['frame']);
    if (await page.evaluate(() => !!document.getElementById('piecePick')?.hidden))
      await page.click('#selbar [data-pieces]');
    await page.waitForFunction(() => document.getElementById('piecePick')?.dataset.dock);
    // a bar the pointer is on holds its place, so the pointer leaves it for the bar to go where the room puts it
    await page.mouse.move(5, 600);
    await quiet(page, { motion: false });
    const got = await layoutOf('the screen');
    const card = await page.evaluate(
      () => document.querySelector('#cards [data-id="frame"]')?.getBoundingClientRect().top,
    );
    assert.deepStrictEqual(
      [got.rows.length, got.side, got.tucked.length],
      [1, 'above', 0],
      `one row above the screen, nothing tucked: ${JSON.stringify([got.rows.length, got.side, got.tucked, got.bar])}`,
    );
    assert.ok(got.bar.y + got.bar.h <= (card ?? 0), 'and clear of the screen');
    await page.keyboard.press('Escape');
  });

  // The bar steps aside while the view moves, and another card selected then draws it again as it fades out: it is laid
  // out for the room it had, as nothing reads the frame while it is paused, not left as the one row the markup is
  await c.check('a bar drawn again for another card as the view moves fades out in its rows, in its room', async () => {
    await resize(1100, 800);
    await view(420, 420);
    await select(['note']);
    const before = await layoutOf('the note');
    assert.ok(before.rows.length > 1, `the note's bar is more than one row in 1100 px: ${before.rows.length}`);
    const watch = page.evaluate(
      () =>
        new Promise<{ rows: number; w: number; paused: boolean }[]>(done => {
          const bar = document.getElementById('selbar');
          const seen: { rows: number; w: number; paused: boolean }[] = [];
          const next = () => {
            if (bar)
              seen.push({
                rows: bar.querySelectorAll(':scope > .sb-row').length,
                w: bar.getBoundingClientRect().width,
                paused: bar.classList.contains('paused'),
              });
            if (seen.length < 40) requestAnimationFrame(next);
            else done(seen);
          };
          requestAnimationFrame(next);
        }),
    );
    await page.mouse.move(700, 600);
    await page.mouse.wheel(0, 40);
    await page.evaluate(() => window.__fenmyr.selectOnly(['title']));
    const seen = await watch;
    await quiet(page);
    const after = await layoutOf('the title');
    const paused = seen.filter(f => f.paused);
    assert.ok(paused.length > 0, 'the bar was paused as the view moved');
    for (const f of paused)
      assert.ok(
        f.rows === after.rows.length && f.w <= before.room + 0.5,
        `paused it is ${f.rows} rows and ${f.w} px wide in ${before.room} px of room, and ${after.rows.length} rows after: ${JSON.stringify(paused)}`,
      );
  });

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
} finally {
  await l.close();
}

// A prototype's board column is narrower than the window, and the bar divides for the column it has
const { repo } = freshRepo('fenmyr-bar-rows-');
const note = { id: 'n0', type: 'note', x: 40, y: 140, w: 220, h: 120, text: 'People miss the promo field' };
const proto = await launch({
  boards: [{ id: 'plain', name: 'Plain', cards: [note], links: [], tray: [] }],
  open: 'plain',
});
try {
  const kit = barRowsPage(proto),
    pg = kit.page;
  await proto.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(2400, 1000));
  await openPrototype(pg, repo);
  await pg.waitForFunction(() => window.__fenmyr?.curBoard()?.id === 'pb');
  const noteId = await pg.evaluate(() => window.__fenmyr.newNote(40, 100));
  await pg.keyboard.press('Escape');
  await still(pg);
  await c.check('as a prototype board’s column is dragged narrower and wider the bar is laid out again', async () => {
    await pg.evaluate(id => window.__fenmyr.selectOnly([id]), noteId);
    await quiet(pg);
    const sizes: { stage: number; rows: number; tucked: number; fits: boolean }[] = [];
    const sample = async () => {
      await quiet(pg);
      const got = await read(pg);
      assert.ok(got, 'the bar is up');
      const stage = await pg.evaluate(() => document.getElementById('stage')?.getBoundingClientRect().width ?? 0);
      sizes.push({ stage, rows: got.rows.length, tucked: got.tucked.length, fits: got.bar.w <= got.room + 0.5 });
      await kit.isTheRule(`the column is ${stage} px`, got, got.room, MAX_ROWS);
      return got;
    };
    const drag = async (dx: number) => {
      // the divider slides to its new place, so it is pressed once it has stopped
      const div = await rect(pg, '.pr-div[data-d="preview"]');
      await pg.mouse.move(div.x + 3, div.y + 200);
      await pg.mouse.down();
      await pg.mouse.move(div.x + 3 + dx, div.y + 200, { steps: 5 });
      await pg.mouse.up();
    };
    const first = await sample();
    for (let i = 0; i < 6; i++) {
      await drag(-150);
      await sample();
    }
    const narrow = await sample();
    for (let i = 0; i < 6; i++) {
      await drag(150);
      await sample();
    }
    const wide = await sample();
    assert.ok(
      sizes.every(z => z.fits),
      `the bar fits the column it has: ${JSON.stringify(sizes)}`,
    );
    assert.ok(
      narrow.rows.length > first.rows.length || narrow.tucked.length > first.tucked.length,
      `a narrower column gives more rows or more tucks: ${JSON.stringify(sizes)}`,
    );
    assert.deepStrictEqual(shape(wide), shape(first), 'and the first column gives the first bar back');
    await kit.settles('the bar in the widest column');
  });
  assert.deepStrictEqual(proto.errors, [], 'no errors on the page');
} finally {
  await proto.close();
}

c.done();
console.log('BAR ROWS REFIT OK');

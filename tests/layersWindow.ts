// The Layers list of a big board holds only the rows in view, and a few above and below, in the page (#857): a page of
// thousands of rows pays for all of them on every key. The list still scrolls, selects, renames and reorders as if every
// row were there.
import { GAP, ROW_H, STRIDE } from '../src/web/panels/layerWindow.ts';
import { bigBoard } from './fixtures/boards.ts';
import { cardsAtOnce } from './support/cardsAtOnce.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const N = 1500;
// the most rows the page may hold for a list about 380 px high, with the rows kept above and below it
const MOST = 100;
const l = await launch({ boards: [bigBoard(N, 0)], open: 'big' });
const { page } = l;
const c = checks();
await cardsAtOnce(page);

const row = (id: string) => `#layers > .ly[data-key="${id}"]`;
// the list is top of the stack first, so the board's last card is its first row and its first card is the last
const FIRST = `c${N - 1}`;
const LAST = 'c0';
const held = () => page.evaluate(() => document.querySelectorAll('#layers > .ly').length);
const scrollTo = (top: number | 'end') =>
  page.evaluate(top => {
    const list = document.getElementById('layers');
    if (list) list.scrollTop = top === 'end' ? list.scrollHeight : top;
  }, top);
const nameOf = (id: string) =>
  page.evaluate(id => document.querySelector(`#layers > .ly[data-key="${id}"] .ly-n`)?.textContent ?? null, id);
// the row's box against the list's, so a row counts as in view only when all of it is
const inView = (id: string) =>
  page.evaluate(id => {
    const r = document.querySelector(`#layers > .ly[data-key="${id}"]`)?.getBoundingClientRect();
    const view = document.getElementById('layers')?.getBoundingClientRect();
    return !!r && !!view && r.top >= view.top - 0.5 && r.bottom <= view.bottom + 0.5;
  }, id);
const toTop = async () => {
  await scrollTo(0);
  await page.waitForSelector(row(FIRST));
};

try {
  await page.waitForFunction(n => document.getElementById('layerCount')?.textContent === String(n), N);
  await page.waitForSelector(row(FIRST));
  await quiet(page);

  await c.check(
    'a 1500-card board puts fewer than 100 rows in the page, and the list scrolls as tall as all of them',
    async () => {
      const { rows, height, listed } = await page.evaluate(() => {
        const list = document.getElementById('layers');
        return {
          rows: list?.querySelectorAll(':scope > .ly').length ?? 0,
          height: list?.scrollHeight ?? 0,
          listed: Number(document.getElementById('layerCount')?.textContent),
        };
      });
      if (listed !== N) throw new Error(`the board has ${listed} cards, not ${N}`);
      if (rows < 10 || rows >= MOST) throw new Error(`the page holds ${rows} rows of ${N}, not between 10 and ${MOST}`);
      const all = N * STRIDE - GAP;
      if (Math.abs(height - all) > 1) throw new Error(`the list is ${height} px high, not the ${all} px of ${N} rows`);
    },
  );

  await c.check('a row is as high as the stride says, and rows sit one stride apart', async () => {
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll('#layers > .ly')].map(e => {
        const { top, height } = e.getBoundingClientRect();
        return { top, height };
      }),
    );
    const wrong = boxes.filter(b => Math.abs(b.height - ROW_H) > 0.5);
    if (wrong.length)
      throw new Error(`${wrong.length} of ${boxes.length} rows are not ${ROW_H} px high: ${wrong[0]?.height}`);
    const apart = boxes.flatMap((b, i) => (i && Math.abs(b.top - (boxes[i - 1]?.top ?? 0) - STRIDE) > 0.01 ? [i] : []));
    if (apart.length) throw new Error(`rows ${apart.join(', ')} are not ${STRIDE} px below the one above`);
  });

  await c.check('scrolling to the bottom shows the last row, and the page still holds fewer than 100', async () => {
    await toTop();
    await scrollTo('end');
    await page.waitForSelector(row(LAST));
    await still(page);
    const shown = await nameOf(LAST);
    if (shown !== 'Note 0') throw new Error(`the last row reads ${JSON.stringify(shown)}, not "Note 0"`);
    const n = await held();
    if (n >= MOST) throw new Error(`the page holds ${n} rows at the bottom`);
    if (await page.evaluate(id => !!document.querySelector(`#layers > .ly[data-key="${id}"]`), FIRST))
      throw new Error('the first row is still in the page after scrolling to the end');
    const end = await page.evaluate(() => {
      const list = document.getElementById('layers');
      return list ? list.scrollHeight - list.clientHeight - list.scrollTop : -1;
    });
    if (Math.abs(end) > 1) throw new Error(`the list is ${end} px from its end, not at it`);
  });

  await c.check(
    'selecting a card far down the list scrolls its row into view, and one far up scrolls back',
    async () => {
      await toTop();
      // from the top, c700 is row 799 of 1500, nowhere near what is in the page
      await page.evaluate(() => {
        window.__fenmyr.selectOnly(['c700']);
      });
      await page.waitForSelector(`${row('c700')}.on`);
      await still(page);
      if (!(await inView('c700'))) throw new Error('the selected row is in the page but not in view');
      const n = await held();
      if (n >= MOST) throw new Error(`the page holds ${n} rows after the jump`);
      await page.evaluate(() => {
        window.__fenmyr.selectOnly(['c1400']);
      });
      await page.waitForSelector(`${row('c1400')}.on`);
      await still(page);
      if (!(await inView('c1400'))) throw new Error('the row far up the list is not in view after selecting it');
      const marked = await page.evaluate(() => document.querySelectorAll('#layers > .ly.on').length);
      if (marked !== 1) throw new Error(`${marked} rows are marked selected, not 1`);
    },
  );

  await c.check('a row far down the list renames, and keeps its height while it is edited', async () => {
    await toTop();
    await page.evaluate(() => {
      window.__fenmyr.selectOnly(['c800']);
    });
    await page.waitForSelector(`${row('c800')}.on`);
    await quiet(page);
    await page.locator(`${row('c800')} .ly-n`).dblclick();
    await page.waitForSelector('#layers [contenteditable="true"]');
    const editing = await page.evaluate(
      id => document.querySelector(`#layers > .ly[data-key="${id}"]`)?.getBoundingClientRect().height,
      'c800',
    );
    if (typeof editing !== 'number' || Math.abs(editing - ROW_H) > 0.5)
      throw new Error(`the row is ${editing} px high while it is renamed, not ${ROW_H}`);
    await page.keyboard.type('Renamed far down');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('#layers [contenteditable="true"]'));
    await quiet(page);
    const card = await page.evaluate(() => window.__fenmyr.board.cards.find(c => c.id === 'c800')?.ln);
    if (card !== 'Renamed far down') throw new Error(`the card's layer name is ${JSON.stringify(card)}`);
    const shown = await nameOf('c800');
    if (shown !== 'Renamed far down') throw new Error(`the row reads ${JSON.stringify(shown)} after the rename`);
  });

  await c.check(
    'a row being renamed stays in the page when the list scrolls away, and the window comes back after',
    async () => {
      await toTop();
      await page.evaluate(() => {
        window.__fenmyr.selectOnly(['c1490']);
      });
      await page.waitForSelector(`${row('c1490')}.on`);
      await quiet(page);
      await page.locator(`${row('c1490')} .ly-n`).dblclick();
      await page.waitForSelector('#layers [contenteditable="true"]');
      await scrollTo('end');
      await page.waitForSelector(row(LAST));
      const kept = await page.evaluate(() => {
        const ed = document.querySelector('#layers [contenteditable="true"]');
        return { here: !!ed?.isConnected, focused: document.activeElement === ed };
      });
      if (!kept.here || !kept.focused) throw new Error(`the renamed row went from the page (${JSON.stringify(kept)})`);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#layers [contenteditable="true"]'));
      await quiet(page);
      await scrollTo('end');
      await still(page);
      await page.waitForFunction(m => document.querySelectorAll('#layers > .ly').length < m, MOST);
    },
  );

  await c.check(
    'a row being dragged stays in the page when the list scrolls under it, and goes when the drag ends',
    async () => {
      await toTop();
      await page.evaluate(() => {
        const el = document.querySelector('#layers > .ly');
        el?.dispatchEvent(
          new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }),
        );
      });
      await scrollTo('end');
      await page.waitForSelector(row(LAST));
      const kept = await page.evaluate(first => {
        const el = document.querySelector(`#layers > .ly[data-key="${first}"]`);
        return { here: !!el?.isConnected, dragging: !!el?.classList.contains('dragging') };
      }, FIRST);
      if (!kept.here || !kept.dragging) throw new Error(`the dragged row went from the page (${JSON.stringify(kept)})`);
      await page.evaluate(() => {
        document.querySelector('#layers > .ly')?.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
      });
      await page.waitForFunction(first => !document.querySelector(`#layers > .ly[data-key="${first}"]`), FIRST);
      const n = await held();
      if (n >= MOST) throw new Error(`the page holds ${n} rows after the drag ended`);
    },
  );

  await c.check('dragging a row onto another reorders the cards', async () => {
    await toTop();
    await page.locator(row(FIRST)).dragTo(page.locator(row(`c${N - 3}`)), { targetPosition: { x: 60, y: 25 } });
    await page.waitForFunction(
      ([a, b]) => {
        const ids = window.__fenmyr.board.cards.map(c => c.id);
        return ids.indexOf(a ?? '') < ids.indexOf(b ?? '');
      },
      [FIRST, `c${N - 3}`],
    );
    const order = await page.evaluate(() =>
      [...document.querySelectorAll('#layers > .ly')].slice(0, 4).map(e => e.getAttribute('data-key')),
    );
    const want = [`c${N - 2}`, `c${N - 3}`, FIRST, `c${N - 4}`];
    if (order.join() !== want.join()) throw new Error(`the first rows are ${order.join()}, not ${want.join()}`);
  });

  await c.check('hover, click, shift-click, hide and lock work on rows far down the list', async () => {
    await toTop();
    await page.evaluate(() => {
      window.__fenmyr.selectOnly(['c600']);
    });
    await page.waitForSelector(`${row('c600')}.on`);
    await quiet(page);
    await page.locator(`${row('c601')} .ly-n`).hover();
    // the card is far from the view, so it is not drawn and is not "visible" to Playwright, but the outline is on it
    await page.waitForSelector('#cards [data-id="c601"].ly-hl', { state: 'attached' });
    await page.locator(`${row('c601')} .ly-n`).click({ modifiers: ['Shift'] });
    await page.waitForFunction(() => window.__fenmyr.sel.length === 2);
    await page.locator(`${row('c602')} .ly-n`).click();
    await page.waitForFunction(() => window.__fenmyr.sel.join() === 'c602');
    await page.locator(row('c602')).hover();
    await page.locator(`${row('c602')} .ly-lock`).click();
    await page.waitForSelector(`${row('c602')}.lk`);
    await page.locator(`${row('c602')} .ly-eye`).click();
    await page.waitForSelector(`${row('c602')}.off`);
    const hidden = await page.evaluate(() => window.__fenmyr.board.cards.find(c => c.id === 'c602')?.hidden);
    if (hidden !== true) throw new Error(`the card is hidden: ${hidden}`);
  });

  await c.check('typing in a note’s title swaps its row and no other row in the window', async () => {
    await toTop();
    await page.evaluate(() => {
      window.__fenmyr.selectOnly([]);
    });
    await quiet(page);
    await page.evaluate(() => window.__fenmyr.startEdit('c1498', '.note-title'));
    await page.waitForFunction(() => window.__fenmyr.editing === 'c1498');
    await page.keyboard.press('End');
    await quiet(page);
    const before = await nameOf('c1498');
    await page.evaluate(() => {
      window.__kept = new WeakSet(document.querySelectorAll('#layers > .ly'));
    });
    await page.keyboard.type('xyz');
    await page.waitForFunction(
      ([id, name]) => document.querySelector(`#layers > .ly[data-key="${id}"] .ly-n`)?.textContent === `${name}xyz`,
      ['c1498', before],
    );
    const swapped = await page.evaluate(() =>
      [...document.querySelectorAll('#layers > .ly')]
        .filter(e => !window.__kept?.has(e))
        .map(e => e.getAttribute('data-key')),
    );
    if (swapped.join() !== 'c1498') throw new Error(`typing swapped the rows of ${swapped.join() || 'none'}`);
    // the first Escape goes back to the note, still selected, and the second lets it go
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await quiet(page);
  });

  // last, because it narrows the window for good
  await c.check('on a phone the sheet scrolls, not the list, so every row is in the page', async () => {
    await l.app.evaluate(({ BrowserWindow }) => {
      const [win] = BrowserWindow.getAllWindows();
      if (!win) throw new Error('no window');
      win.setSize(600, 900);
    });
    await page.waitForFunction(() => document.body.classList.contains('phone'));
    await page.click('[data-sheet="layers"]');
    await page.waitForFunction(n => document.querySelectorAll('#layers > .ly').length === n, N);
    await quiet(page, { motion: false });
    const { tall, pads } = await page.evaluate(() => ({
      tall: document.querySelector('#layers > .ly')?.getBoundingClientRect().height,
      pads: document.querySelectorAll('#layers > .ly-pad').length,
    }));
    if (typeof tall !== 'number' || Math.abs(tall - 44) > 0.5)
      throw new Error(`a row in the sheet is ${tall} px high, not 44`);
    if (pads) throw new Error(`the sheet's list has ${pads} spacers, with every row in it`);
  });

  c.done();
  console.log('layersWindow: ok');
} finally {
  await l.close();
}

declare global {
  interface Window {
    __kept?: WeakSet<Element>;
  }
}

// Reads where a stacked selection bar's rows end and holds its panel's outline to them (src/web/selbar/panel.ts): the outline
// ends 7 px past each row's last control, or where the wider neighbour ends when the two are less than 28 px apart, and the
// bar is what is inside it. What is inside is found by hit-testing, which follows the outline the panel's layers are clipped to.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { lineUp } from '../../src/web/selbar/outline.ts';

/** The bar's padding past its last control. */
const PAD = 7;

type Row = { last: number; top: number; bottom: number };
export type Bar = { left: number; top: number; width: number; rows: Row[] };

/** The bar and its rows from the top of the screen down: where the last control of each ends, and the band it is in. */
export const readBar = (page: Page): Promise<Bar> =>
  page.evaluate((): Bar => {
    const bar = document.getElementById('selbar')?.getBoundingClientRect();
    if (!bar) throw new Error('no bar');
    const rows = [...document.querySelectorAll('#selbar > .sb-row')].map(row => {
      const r = row.getBoundingClientRect(),
        kids = [...row.querySelectorAll('*')]
          .filter(e => !e.closest('.sb-pop') && e.getBoundingClientRect().width > 0)
          .map(e => e.getBoundingClientRect().right);
      return { last: Math.max(...kids, r.right), top: r.top, bottom: r.bottom };
    });
    return { left: bar.left, top: bar.top, width: bar.width, rows: rows.sort((a, b) => a.top - b.top) };
  });

/** Whether the bar is at this point: what is there is in the bar or a part of it. */
export const hits = (page: Page, x: number, y: number) =>
  page.evaluate(([x, y]) => !!document.elementFromPoint(x ?? 0, y ?? 0)?.closest('.selbar'), [x, y]);

/** Where each row's outline ends from the bar's left: as the row's last control would have it, and as the outline lines the
 *  rows up. */
export const endsOf = (bar: Bar) => {
  const own = bar.rows.map(r => r.last + PAD - bar.left);
  return { own, drawn: lineUp(own) };
};

/** Holds the outline to the rows as they stand: each row is in the bar up to its end and not past it, and the bar's left edge
 *  is straight. Returns how many rows the outline lines up with a wider one. */
export async function outlineHolds(page: Page, what: string) {
  const bar = await readBar(page),
    { own, drawn } = endsOf(bar);
  let lined = 0;
  for (const [i, row] of bar.rows.entries()) {
    const y = (row.top + row.bottom) / 2,
      end = drawn[i] ?? 0;
    assert.strictEqual(
      await hits(page, bar.left + end - 4, y),
      true,
      `${what}: row ${i} is in the bar up to ${end} px`,
    );
    assert.strictEqual(
      await hits(page, bar.left + end + 4, y),
      false,
      `${what}: row ${i} is not past ${end} px (its last control ends ${own[i]}, the outline lines up at ${drawn[i]})`,
    );
    assert.strictEqual(await hits(page, bar.left + 3, y), true, `${what}: the left edge is straight, in row ${i}`);
    assert.strictEqual(await hits(page, bar.left - 3, y), false, `${what}: and the bar ends there, in row ${i}`);
    if (Math.abs((own[i] ?? 0) - end) > 0.5) lined++;
  }
  return { bar, rows: bar.rows.length, lined, stepped: new Set(drawn.map(Math.round)).size > 1 };
}

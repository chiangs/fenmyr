// A raised or splash card shows its Due in a row of its own under its tags, inside the card at the bottom right, so tags that wrap
// push it down and it never hangs into the next card; its label above still hangs. A flat card and a picture of the board show the
// chip that hangs below the card, as it always has. One of the two is shown at a time.
import assert from 'node:assert';
import type { Page } from 'playwright';
import type { Card } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const note = (id: string, x: number, tags: string[]): Card => ({
  id,
  type: 'note',
  x,
  y: 0,
  w: 260,
  h: 220,
  r: 0,
  color: 'sky',
  title: 'Bday',
  body: 'Needs to be something big',
  label: 'Connor',
  due: '2030-04-02T12:00',
  tags,
});
const board: Board = {
  id: 'b',
  name: 'B',
  cards: [
    note('few', 0, ['kids']),
    note('many', 300, ['stephen', 'kids', 'garden', 'holiday', 'school', 'shopping', 'birthday']),
    {
      id: 'list',
      type: 'checklist',
      x: 600,
      y: 0,
      w: 260,
      h: 220,
      r: 0,
      color: 'lilac',
      title: 'Packing',
      items: [{ t: 'Tent' }],
      due: '2030-04-02T12:00',
    },
    {
      id: 'kan',
      type: 'collection',
      x: 0,
      y: 300,
      w: 300,
      h: 300,
      r: 0,
      title: 'Week',
      kanban: true,
      kids: ['held'],
      colOf: { held: 0 },
      cols: 1,
      colNames: ['To do'],
      colLimit: [0],
    },
    {
      id: 'held',
      type: 'note',
      x: 10,
      y: 360,
      w: 260,
      h: 80,
      r: 0,
      color: 'mint',
      text: 'Bday',
      due: '2030-04-02T12:00',
    },
  ],
  links: [],
  tray: [],
  view: { x: 40, y: 80, z: 1 },
};

type Box = { top: number; bottom: number; left: number; right: number };
const seen = (page: Page, id: string) =>
  page.evaluate(id => {
    const card = document.querySelector(`.card[data-id="${id}"]`);
    if (!card) throw new Error(`no card ${id}`);
    const box = (el: Element | null): Box | null => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    const shown = [...card.querySelectorAll('.due')].filter(d => d.checkVisibility());
    const tags = card.querySelector('.ntags');
    return {
      paper: box(card.querySelector(':scope > .card-paper')),
      shown: shown.length,
      inCard: !!shown[0]?.closest('.card-content'),
      due: box(shown[0] ?? null),
      tags: box(tags),
      tagRows: tags
        ? new Set([...tags.querySelectorAll('i')].map(t => Math.round(t.getBoundingClientRect().top))).size
        : 0,
      label: box(card.querySelector(':scope > .card-label')),
    };
  }, id);

const c = checks();
for (const style of ['raised', 'splash', 'flat'] as const) {
  const l = await launch({
    boards: [board],
    open: 'b',
    settings: { theme: 'light', lightTheme: 'fog', cardStyle: style },
  });
  try {
    await still(l.page);
    if (style === 'flat') {
      await c.check('Flat: the Due hangs below the card as it always has, and only that one shows', async () => {
        const s = await seen(l.page, 'few');
        assert.strictEqual(s.shown, 1, 'one Due shows');
        assert.ok(!s.inCard && s.due && s.paper && s.due.bottom > s.paper.bottom, JSON.stringify(s));
      });
      continue;
    }
    for (const id of ['few', 'many', 'list'])
      await c.check(
        `${style}, ${id}: the Due is a row of its own in the card's bottom right corner, under the tags`,
        async () => {
          const s = await seen(l.page, id);
          assert.strictEqual(s.shown, 1, 'one Due shows');
          assert.ok(s.inCard && s.due && s.paper, JSON.stringify(s));
          assert.ok(s.due.bottom <= s.paper.bottom - 4, `inside the paper: ${s.due.bottom} of ${s.paper.bottom}`);
          assert.ok(s.due.right <= s.paper.right - 4, `inside its right edge: ${s.due.right} of ${s.paper.right}`);
          assert.ok(s.paper.right - s.due.right < 30, `at the right: ${s.due.right} of ${s.paper.right}`);
          if (s.tags)
            assert.ok(s.due.top >= s.tags.bottom, `under the last row of tags: ${s.due.top} under ${s.tags.bottom}`);
        },
      );
    await c.check(`${style}: a one-line note in a kanban shows its Due whole, from the first draw`, async () => {
      const s = await seen(l.page, 'held');
      assert.ok(s.due && s.paper && s.due.bottom <= s.paper.bottom, JSON.stringify(s));
    });
    await c.check(`${style}: tags that wrap push the Due down rather than run into it`, async () => {
      const few = await seen(l.page, 'few'),
        many = await seen(l.page, 'many');
      assert.ok(many.tagRows > few.tagRows, `the long list wraps: ${many.tagRows} rows against ${few.tagRows}`);
      assert.ok(many.due && many.tags && many.due.top >= many.tags.bottom, JSON.stringify(many));
    });
    await c.check(`${style}: the label still hangs above the card`, async () => {
      const s = await seen(l.page, 'few');
      assert.ok(s.label && s.paper && s.label.top < s.paper.top, JSON.stringify(s));
    });
    await c.check(`${style}: a picture of the board draws the Due hanging, as Flat`, async () => {
      await l.page.evaluate(() => document.body.classList.add('exporting'));
      const s = await seen(l.page, 'few');
      await l.page.evaluate(() => document.body.classList.remove('exporting'));
      assert.strictEqual(s.shown, 1, 'one Due shows');
      assert.ok(!s.inCard && s.due && s.paper && s.due.bottom > s.paper.bottom, JSON.stringify(s));
    });
  } finally {
    await l.close();
  }
}
c.done();

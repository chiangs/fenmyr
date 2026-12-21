// Tilt's popover in every look: its quick picks lie inside it, its top row has no border or fill of its own, pointed at or
// not, and the label, the field with its degree sign and Reset stand apart as in Corners' top row. The Settings theme
// picker's rows and chips once shared its class names, so they lent it their fill, their border on hover and their one
// long row of chips. It finds the parts by where they are, not by those names, so it reads the same before and after.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const LOOKS = [
  { name: 'Default light', settings: { theme: 'light' } },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' } },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' } },
] as const;
const cards = [{ id: 'n', type: 'note', x: 0, y: 200, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' }];
const board = { id: 'b', name: 'B', cards, links: [], wires: [], tray: [], view: { x: 400, y: 200, z: 1 } };
const c = checks();

type Seen = {
  pop: { left: number; right: number; top: number; bottom: number };
  chips: { name: string; left: number; right: number; bottom: number }[];
  row: { border: string; fill: string };
  parts: { label: number[]; field: number[]; sign: number[]; reset: number[] };
};
const seen = (page: import('playwright').Page) =>
  page.evaluate((): Seen => {
    const one = (sel: string) => {
      const el = document.querySelector(`#tiltPop ${sel}`);
      if (!el) throw new Error(`no ${sel}`);
      return el;
    };
    const span = (el: Element) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.right];
    };
    const pop = document.getElementById('tiltPop')?.getBoundingClientRect();
    if (!pop) throw new Error('no tilt popover');
    const row = getComputedStyle(one('> div:first-child'));
    return {
      pop: { left: pop.left, right: pop.right, top: pop.top, bottom: pop.bottom },
      chips: [...document.querySelectorAll('#tiltPop > div:last-child button')].map(b => {
        const r = b.getBoundingClientRect();
        return { name: b.textContent ?? '', left: r.left, right: r.right, bottom: r.bottom };
      }),
      row: { border: `${row.borderTopWidth} ${row.borderTopColor}`, fill: row.backgroundColor },
      parts: {
        label: span(one('label span')),
        field: span(one('label input')),
        sign: span(one('label b')),
        reset: span(one('> div:first-child > button')),
      },
    };
  });

for (const look of LOOKS) {
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, ...look.settings } });
  const { page } = l;
  try {
    await page.evaluate(() => window.__fenmyr.selectOnly(['n']));
    await quiet(page);
    await page.click('#selbar [data-sb="tiltpop"]');
    await still(page);

    await c.check(`${look.name}: every quick pick lies inside the popover`, async () => {
      const { pop, chips } = await seen(page);
      assert.strictEqual(chips.length, 13, 'thirteen quick picks');
      const out = chips.filter(b => b.left < pop.left + 8 || b.right > pop.right - 8 || b.bottom > pop.bottom - 8);
      assert.deepStrictEqual(
        out.map(b => b.name),
        [],
        `inside ${pop.left}–${pop.right} with room to spare, and above its foot`,
      );
    });

    await c.check(`${look.name}: the top row has no border or fill, pointed at or not`, async () => {
      for (const pointed of [false, true]) {
        if (pointed) {
          await page.hover('#tiltPop label span');
          await still(page);
        }
        const { row } = await seen(page);
        const how = pointed ? 'pointed at' : 'at rest';
        assert.match(row.border, /^0px /, `${how}: no border (${row.border})`);
        assert.strictEqual(row.fill, 'rgba(0, 0, 0, 0)', `${how}: no fill of its own`);
      }
    });

    await c.check(`${look.name}: the label, the field with its sign and Reset stand apart`, async () => {
      const { label, field, sign, reset } = (await seen(page)).parts;
      const gap = (a: number[], b: number[]) => (b[0] ?? 0) - (a[1] ?? 0);
      assert.ok(gap(label, field) >= 10, `the field is ${gap(label, field)} px from the label`);
      assert.ok(gap(field, sign) >= 4, `the sign is ${gap(field, sign)} px from the field`);
      assert.ok(gap(sign, reset) >= 10, `Reset is ${gap(sign, reset)} px from the sign`);
    });
  } finally {
    await l.close();
  }
}
c.done();

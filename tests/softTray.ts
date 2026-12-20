// Unsorted's ideas keep the height of their words when there are more than its well can show: the list scrolls and no idea is
// squeezed so its words run into the next one, in a raised look as with the glass panels.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const words = 'contrast for the thinking bubbles on a dark board, with the desktop colours followed';
const tray: Card[] = Array.from({ length: 19 }, (_, i) => ({
  id: `t${i}`,
  type: 'note',
  x: 0,
  y: 0,
  w: 220,
  h: 140,
  r: 0,
  color: 'white',
  text: `idea ${i}: ${words}`,
}));

const c = checks();
for (const [name, settings] of [
  ['Default dark', { theme: 'dark' }],
  ['Fog light', { theme: 'light', lightTheme: 'fog' }],
  ['Glass panels', { theme: 'dark', glassPanels: true }],
] as const) {
  const l = await launch({
    boards: [
      { id: 'b', name: 'Ideas', cards: [{ ...tray[0], id: 'on' }], links: [], tray, view: { x: 300, y: 200, z: 1 } },
    ],
    open: 'b',
    settings,
  });
  try {
    await still(l.page);
    await c.check(`${name}: the list scrolls and every idea is as tall as its words`, async () => {
      const seen = await l.page.evaluate(() => {
        const list = document.querySelector<HTMLElement>('.tray-list');
        const items = [...document.querySelectorAll<HTMLElement>('.tray-item')];
        return {
          scrolls: !!list && list.scrollHeight > list.clientHeight,
          count: items.length,
          squeezed: items.filter(e => e.scrollHeight > e.clientHeight + 1).map(e => e.textContent?.slice(0, 8)),
        };
      });
      assert.strictEqual(seen.count, tray.length, 'every idea is in the list');
      assert.ok(seen.scrolls, 'there are more ideas than the well shows, so the list scrolls');
      assert.deepStrictEqual(seen.squeezed, [], 'no idea is shorter than its words');
    });
  } finally {
    await l.close();
  }
}
c.done();

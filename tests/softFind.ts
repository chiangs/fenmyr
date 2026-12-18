// Find's field (Ctrl+F). Its clear button (×) is one button for every field, placed over the field it serves, and Find's bar
// rises into place as it opens and focuses its field, so a × placed then stayed where the field was on the way, 6 px low, until
// something placed it again: it waits for the bar to land. In a raised look the field is a well like her message box, focused
// whenever the bar is open, so it shows its focus by its caret as her box does and not by a coloured ring. Clear keeps its ring.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { wellLayers } from './support/patternKit.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'thinking about it' };
const board = { id: 'b', name: 'B', cards: [note], links: [], view: { x: 300, y: 200, z: 1 } };

// the middles of the × and of the field, and whether the bar is still moving into place
const where = (page: Page) =>
  page.evaluate(() => {
    const clear = document.getElementById('clrBtn'),
      field = document.querySelector('.find-bar .fb-field');
    if (!clear || !field) throw new Error('no × or no field');
    const x = clear.getBoundingClientRect(),
      f = field.getBoundingClientRect();
    return {
      shown: !clear.hidden,
      clear: x.top + x.height / 2,
      field: f.top + f.height / 2,
      inside: x.left > f.left && x.right < f.right,
      moving: document.getElementById('findBar')?.getAnimations().length ?? 0,
    };
  });
const ring = (page: Page) =>
  page.evaluate(() => {
    const field = document.querySelector('.find-bar .fb-field');
    if (!field) throw new Error('no field');
    return getComputedStyle(field).boxShadow;
  });

const c = checks();
for (const [name, settings, raised] of [
  ['Default light', { theme: 'light' }, true],
  ['Default dark', { theme: 'dark' }, true],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }, true],
  ['Clear', { theme: 'light', lightTheme: 'clear' }, false],
] as const) {
  const l = await launch({ boards: [board], open: 'b', settings });
  const { page } = l;
  try {
    // Ctrl+F opens her chat ready to search, and /find with words opens the bar with them in its field, focused
    await page.keyboard.press('Control+f');
    await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
    await page.fill('#mcInput', '/find thinkiing');
    await page.press('#mcInput', 'Enter');
    await page.waitForSelector('#clrBtn:not([hidden])');
    const first = await where(page);
    await c.check(`${name}: the × shows, level with the field's middle, once Find has opened`, () => {
      assert.strictEqual(first.moving, 0, 'not while the bar is still rising');
      assert.ok(Math.abs(first.clear - first.field) <= 0.5, `the × at ${first.clear}, the field at ${first.field}`);
      assert.ok(first.inside, 'inside the field');
    });
    await still(page);
    const settled = await where(page);
    await c.check(`${name}: the × stays level with the field's middle`, () => {
      assert.ok(settled.shown);
      assert.ok(
        Math.abs(settled.clear - settled.field) <= 0.5,
        `the × at ${settled.clear}, the field at ${settled.field}`,
      );
    });
    const focused = await ring(page);
    await page.evaluate(() => document.getElementById('fbQ')?.blur());
    await still(page);
    const rest = await ring(page);
    if (raised) {
      const WELL = await wellLayers(page);
      await c.check(`${name}: the focused field is a well with its edge, and no coloured ring`, () => {
        assert.strictEqual(focused, rest, 'drawn as it is at rest');
        assert.strictEqual(focused.split('inset').length - 1, WELL + 1, 'the edge and the lit and shaded sides');
        assert.match(focused, /^\S+(\([^)]*\))? 0px 0px 0px 1px inset/, 'the edge comes first, 1 px wide');
      });
    } else
      await c.check(`${name}: the focused field keeps its ring`, () => {
        assert.match(focused, /0px 0px 0px 1\.5px inset/);
        assert.notStrictEqual(focused, rest);
      });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}
c.done();

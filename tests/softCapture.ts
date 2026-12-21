// Unsorted ideas' field (Ctrl+K) is the only thing in its box and opens focused, so in a raised look it shows its focus by its
// caret, as her message box does: it is a well with no edge, and focused it is drawn as it is at rest, with no ring.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'an idea' };
const board = { id: 'b', name: 'B', cards: [note], links: [], view: { x: 300, y: 200, z: 1 } };
const shadow = (page: Page) =>
  page.evaluate(() => {
    const field = document.getElementById('capInput');
    if (!field) throw new Error('no field');
    return { shadow: getComputedStyle(field).boxShadow, focused: document.activeElement === field };
  });

const c = checks();
for (const [name, settings] of [
  ['Default light', { theme: 'light' }],
  ['Default dark', { theme: 'dark' }],
] as const) {
  const l = await launch({ boards: [board], open: 'b', settings });
  const { page } = l;
  try {
    await page.keyboard.press('Control+k');
    await page.waitForSelector('.capture.on');
    await still(page);
    const focused = await shadow(page);
    await page.evaluate(() => document.getElementById('capInput')?.blur());
    await still(page);
    const rest = await shadow(page);
    await c.check(`${name}: the field opens focused and is drawn as it is at rest, with no ring`, () => {
      assert.ok(focused.focused, 'it has the focus as the box opens');
      assert.ok(!rest.focused, 'and not once it is let go');
      assert.strictEqual(focused.shadow, rest.shadow);
    });
    await c.check(`${name}: the field is a well with no edge round it`, () => {
      assert.ok(rest.shadow.includes('inset'), 'pressed in');
      assert.doesNotMatch(rest.shadow, /0px 0px 0px 1px inset/, 'no 1 px edge');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}
c.done();

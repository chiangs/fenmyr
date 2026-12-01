// The doc's text size field always shows its number (#634). The clear button (src/web/ui/clearButton.ts) put its × over
// the digits of this 34 px field, and pressing it left the field blank. Pointing at or typing in the field shows no ×, a
// field emptied by typing shows the size again on Escape, on Enter and when it is left, a search field still gets its ×,
// and a text field too narrow for the × gets none. In a light and a dark look the number reads on the bar at rest and
// while the field is focused, on the same ground (focus used to fill it white under the light number of a dark look), with
// room for its digits inside its padding (the × room every text field kept left none).
import assert from 'node:assert';
import { contrast, hexOf, type Rgb } from '../src/web/ui/color.ts';
import { longDocBoard } from './fixtures/boards.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const l = await launch({ boards: [longDocBoard()] });
const { page } = l;
try {
  await page.locator('#cards [data-id="doc"]').dblclick({ position: { x: 12, y: 15 } });
  // opening puts the caret at the end a moment later, which would take focus from the field
  await page.waitForFunction(() => document.activeElement?.classList.contains('dv-prose') === true);
  await still(page);

  const value = () => page.inputValue('#dtSize');
  // the × can show for a moment and hide again as the pointer lands on it, so watch for it being shown at all
  await page.evaluate(() => {
    const btn = document.getElementById('clrBtn');
    Reflect.set(window, '__crossShown', false);
    if (btn)
      new MutationObserver(() => {
        if (!btn.hidden) Reflect.set(window, '__crossShown', true);
      }).observe(btn, { attributes: true, attributeFilter: ['hidden'] });
  });
  const noCross = () => page.evaluate(() => Reflect.get(window, '__crossShown') === false);
  const showsAgain = (size: string, what: string) =>
    page
      .waitForFunction(s => {
        const f = document.getElementById('dtSize');
        return f instanceof HTMLInputElement && f.value === s;
      }, size)
      .then(
        () => undefined,
        () => assert.fail(`${what}: the field shows the size again`),
      );

  const size = await value();
  assert.match(size, /^\d+$/, 'the size field shows a number');

  await page.hover('#dtSize');
  await still(page);
  assert.ok(await noCross(), 'pointing at the size field shows no ×');
  await page.click('#dtSize');
  await still(page);
  assert.ok(await noCross(), 'typing in it shows no ×');
  assert.strictEqual(await value(), size, 'and it still shows the size');

  // focus selects the number, so Backspace empties the field
  await page.keyboard.press('Backspace');
  assert.strictEqual(await value(), '', 'Backspace empties it');
  await page.keyboard.press('Escape');
  await showsAgain(size, 'Escape');

  await page.click('#dtSize');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await showsAgain(size, 'Enter on an empty field');

  await page.click('#dtSize');
  await page.keyboard.press('Backspace');
  await page.locator('.dv-prose p').first().click();
  await showsAgain(size, 'leaving it empty');

  // a field the × is for keeps it: the font menu's search
  await page.click('.dv-tools .dt-font');
  await page.waitForSelector('#dpFontQ');
  await page.fill('#dpFontQ', 'Fig');
  await page.waitForFunction(() => document.getElementById('clrBtn')?.hidden === false);
  const inField = await page.evaluate(() => {
    const x = document.getElementById('clrBtn')?.getBoundingClientRect(),
      f = document.getElementById('dpFontQ')?.getBoundingClientRect();
    return !!x && !!f && x.left >= f.left && x.right <= f.right;
  });
  assert.ok(inField, 'the font search still has its ×, inside the field');

  // and a text field too narrow for the × beside its words gets none, whatever it is for
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const f = document.createElement('input');
    f.type = 'text';
    f.id = 'narrowField';
    f.value = 'abc';
    f.style.cssText = 'position: fixed; left: 200px; top: 200px; width: 50px; z-index: 99999';
    document.body.append(f);
    Reflect.set(window, '__crossShown', false);
  });
  await page.focus('#narrowField');
  await still(page);
  assert.ok(await noCross(), 'a 50 px text field shows no ×');

  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
for (const [name, settings] of [
  ['Default light', { theme: 'light', lightTheme: 'default' }],
  ['Default dark', { theme: 'dark', darkTheme: 'default' }],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }],
] as const) {
  const look = await launch({ boards: [longDocBoard()], settings });
  try {
    const p = look.page;
    await installPaint(p);
    await p.locator('#cards [data-id="doc"]').dblclick({ position: { x: 12, y: 15 } });
    await p.waitForFunction(() => document.activeElement?.classList.contains('dv-prose') === true);
    await still(p);
    // the number and what it sits on: the field's own fill, or where it has none, the glass the bar is on, at full strength
    const read = () =>
      p.evaluate((): { value: string; ink: Rgb; ground: Rgb; fill: string; room: number; needs: number } => {
        const f = document.getElementById('dtSize');
        if (!(f instanceof HTMLInputElement) || !f.parentElement) throw new Error('no size field');
        const s = getComputedStyle(f);
        const own = window.__paint(s.backgroundColor);
        const probe = document.createElement('i');
        f.parentElement.append(probe);
        probe.style.backgroundColor = 'rgb(from var(--vitre-fill) r g b / 1)';
        const glass = window.__paint(getComputedStyle(probe).backgroundColor);
        probe.remove();
        const [ir = 0, ig = 0, ib = 0] = window.__paint(s.color);
        const [gr = 0, gg = 0, gb = 0] = (own[3] ?? 0) > 0.5 ? own : glass;
        // the width the digits have inside the field's padding, and the width they take in its font
        const ctx = document.createElement('canvas').getContext('2d');
        if (ctx) ctx.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        const room = f.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
        const needs = ctx ? ctx.measureText(f.value).width : Infinity;
        return { value: f.value, ink: [ir, ig, ib], ground: [gr, gg, gb], fill: s.backgroundColor, room, needs };
      });
    const rest = await read();
    await p.click('#dtSize');
    await still(p);
    const focused = await read();
    for (const [when, seen] of [
      ['at rest', rest],
      ['focused', focused],
    ] as const) {
      assert.match(seen.value, /^\d+$/, `${name}, ${when}: the size field shows its number`);
      assert.ok(
        seen.room >= seen.needs,
        `${name}, ${when}: the number needs ${seen.needs.toFixed(1)} px and the field leaves it ${seen.room} px inside its padding`,
      );
      const ratio = contrast(hexOf(seen.ink), hexOf(seen.ground));
      assert.ok(
        ratio >= 4.5,
        `${name}, ${when}: the number is ${hexOf(seen.ink)} on ${hexOf(seen.ground)}, ${ratio.toFixed(2)}:1, needs 4.5:1`,
      );
    }
    assert.strictEqual(focused.fill, rest.fill, `${name}: focus keeps the field's ground`);
    assert.deepStrictEqual(look.errors, [], `${name}: no page errors`);
  } finally {
    await look.close();
  }
}
console.log('SIZE FIELD OK');

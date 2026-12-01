// The doc's text size field always shows its number (#634). The clear button (src/web/ui/clearButton.ts) put its × over
// the digits of this 34 px field, and pressing it left the field blank. Pointing at or typing in the field shows no ×, a
// field emptied by typing shows the size again on Escape, on Enter and when it is left, a search field still gets its ×,
// and a text field too narrow for the × gets none.
import assert from 'node:assert';
import { longDocBoard } from './fixtures/boards.ts';
import { launch } from './support/launch.ts';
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
console.log('SIZE FIELD OK');

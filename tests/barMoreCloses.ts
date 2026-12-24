// A button pressed inside the selection bar's ··· closes it. The bar isn't drawn again while a dropdown is open, so a
// collection's Header and Count, tucked in there in a narrow window, would go on saying what they said before the press.
// The keyboard goes back to ···, and a section's Rename leaves no menu open over the name being typed. The bar takes its
// rows before anything tucks, and brings back what has room, so ··· holds these only on a phone's strip with the window
// zoomed in, where there are fewer pixels still.
import assert from 'node:assert';
import { everyOfflineCard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const l = await launch({ boards: [everyOfflineCard()], open: 'every' });
const { page, app } = l;
const c = checks();
const MORE = '#selbar [data-pop="more"]';

const select = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
  await still(page);
};
const inMore = (sb: string) => page.locator(`#selbar .sb-morebody [data-sb="${sb}"]`);
const openMore = async () => {
  await page.click(MORE);
  await still(page);
};
const says = async (sb: string) => {
  const b = inMore(sb);
  return {
    tip: await b.getAttribute('data-tip'),
    on: await b.evaluate(e => e.classList.contains('on')),
    off: await b.isDisabled(),
  };
};
const open = () => page.locator('#selbar .sb-popw.open').count();

try {
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    win?.setSize(390, 844);
    win?.webContents.setZoomFactor(1.25);
  });
  await page.waitForFunction(() => innerWidth === 312);
  await still(page);

  await c.check('a collection’s Count and Header say their new state', async () => {
    await select('coll');
    assert.strictEqual(await inMore('count').count(), 1, 'Count is in ···, or this checks nothing');
    await openMore();
    assert.deepStrictEqual(await says('count'), { tip: 'Show a count of the cards', on: false, off: false });
    await inMore('count').click();
    await still(page);
    assert.strictEqual(await open(), 0, 'the press closes ···');
    await openMore();
    assert.deepStrictEqual(await says('count'), { tip: 'Hide the count', on: true, off: false });
    await inMore('head').click();
    await still(page);
    await openMore();
    assert.deepStrictEqual(
      [await says('head'), await says('count')],
      [
        { tip: 'Show the header', on: false, off: false },
        { tip: 'Show the header to count its cards', on: false, off: true },
      ],
    );
    await page.keyboard.press('Escape');
  });

  await c.check('the keyboard goes back to ···', async () => {
    await select('coll');
    await page.focus(MORE);
    await page.keyboard.press('Enter');
    await still(page);
    await page.keyboard.press('Tab');
    for (let i = 0; i < 20; i++) {
      const at = await page.evaluate(() => document.activeElement?.getAttribute('data-sb'));
      if (at === 'head') break;
      await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Enter');
    await still(page);
    assert.strictEqual(await open(), 0, 'the press closes ···');
    assert.strictEqual(await page.evaluate(() => document.activeElement?.getAttribute('data-pop')), 'more');
  });

  await c.check('Rename leaves no menu over the name', async () => {
    await select('section');
    assert.strictEqual(await inMore('rensection').count(), 1, 'Rename is in ···, or this checks nothing');
    await openMore();
    await inMore('rensection').click();
    await still(page);
    assert.strictEqual(await open(), 0, 'the press closes ···');
    assert.ok(
      await page.evaluate(
        () => document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable,
      ),
      'and the name is being typed',
    );
  });
} finally {
  await l.close();
}
c.done();
console.log('BAR MORE CLOSES OK');

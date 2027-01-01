// Hidden is the last step of How lively she is: someone who had Myra's character off opens on it, with no character, still
// and in Calmest's muted colours. The other choices bring her back, and the two rows it replaced are gone from Settings.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch, settle } from './support/launch.ts';

const note = { id: 'n1', type: 'note', x: 40, y: 40, w: 220, h: 120, body: 'A note' };
const l = await launch({
  boards: [{ id: 'b', name: 'Board', cards: [note], links: [], tray: [] }],
  settings: { myraChar: false, myraCalm: 'lively' },
  open: 'b',
});
const { page } = l;

const choose = async (p: Page, level: string) => {
  await p.click(`#settings [data-seg="myraCalm"] [data-v="${level}"]`);
  await settle(p);
};
const look = () =>
  page.evaluate(() => {
    const goo = document.getElementById('goo');
    return {
      hidden: document.body.classList.contains('myra-hidden'),
      calm: document.body.classList.contains('myra-calm'),
      muted: window.myraMuted,
      drawn: !!goo && getComputedStyle(goo).display !== 'none',
    };
  });
const colour = () => page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--myra').trim());

const c = checks();
try {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="myra"]');
  await settle(page);

  await c.check('someone who had her hidden opens on Hidden', async () => {
    assert.deepStrictEqual(await look(), { hidden: true, calm: true, muted: true, drawn: false });
    const chosen = await page.$$eval('[data-seg="myraCalm"] [aria-checked="true"]', bs =>
      bs.map(b => b.getAttribute('data-v')),
    );
    assert.deepStrictEqual(chosen, ['hidden']);
  });

  await c.check('her colours are Calmest’s', async () => {
    const hidden = await colour();
    await choose(page, 'calmest');
    assert.strictEqual(await colour(), hidden, 'the same as at Calmest');
    await choose(page, 'lively');
    assert.notStrictEqual(await colour(), hidden, 'and not those at Lively');
  });

  await c.check('Lively brings her back and Hidden hides her again', async () => {
    await choose(page, 'lively');
    const lively = await look();
    assert.deepStrictEqual([lively.hidden, lively.drawn], [false, true], 'at Lively');
    await choose(page, 'hidden');
    const hidden = await look();
    assert.deepStrictEqual([hidden.hidden, hidden.drawn], [true, false], 'at Hidden');
  });

  await c.check('the rows it replaced are gone', async () => {
    assert.strictEqual(await page.locator('[data-set="myraChar"]').count(), 0, 'Show her character');
    assert.strictEqual(await page.locator('[data-seg="chatMax"]').count(), 0, 'How many messages to keep');
  });

  await c.check('no page errors', () => assert.deepStrictEqual(l.errors, []));
} finally {
  await l.close();
}

c.done();
console.log('MYRA HIDDEN OK');

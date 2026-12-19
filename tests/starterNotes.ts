// Every starter board in the template picker shows each of its notes whole: a note keeps the height it is given and cuts
// off what does not fit, so one made too short loses the end of its words or the tag chip under them, or squeezes its
// title onto its body.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const l = await launch();
const { page } = l;
const c = checks();
// The titles of the notes whose words and chip are taller than the note. A note's parts shrink before its words spill, so
// a title that is squeezed into less than its own lines, and drawn over the body under it, counts as cut off too.
const cutOff = () =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#cards .card.note .card-content')]
      .filter(n => n.scrollHeight > n.clientHeight || [...n.children].some(p => p.scrollHeight > p.clientHeight + 1))
      .map(n => `${n.innerText.split('\n')[0]} by ${n.scrollHeight - n.clientHeight} px`),
  );
try {
  const starters = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#tplPick [data-starter]')].map(e => e.dataset.starter ?? ''),
  );
  assert.ok(starters.includes('Flow chart') && starters.length >= 5, 'the picker offers the starter boards');
  for (const name of starters)
    await c.check(`${name} cuts off no note`, async () => {
      await page.evaluate(n => document.querySelector<HTMLElement>(`#tplPick [data-starter="${n}"]`)?.click(), name);
      await page.waitForFunction(n => window.__fenmyr.curBoard().name === n, name);
      await still(page);
      assert.deepStrictEqual(await cutOff(), []);
    });
} finally {
  await l.close();
}
c.done();
console.log('STARTER NOTES OK');

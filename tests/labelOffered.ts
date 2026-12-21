// The selection bar offers Add a label only for a card that shows its label. Every card on the board carries a label,
// and for each one the bar offers, the label must be on screen. Wireframe pieces hide theirs, so the bar must not offer
// it for them (#443). Every Label button the bars offer, a picture's and a link's as a note's, shows the one label icon, and
// a wire's, a word among the words of its bar, shows no other.
import assert from 'node:assert';
import { everyOfflineCard } from './fixtures/boards.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const board = everyOfflineCard();
for (const c of board.cards) Object.assign(c, { tagText: 'Label' });

const l = await launch({ boards: [board], open: 'every' });
const { page } = l;
await still(page);

const LABEL_ICON = 'berry-label';
const wrong: string[] = [];
const offeredFor: string[] = [];
const otherIcon: string[] = [];
for (const c of board.cards) {
  await page.evaluate(id => window.__fenmyr.selectOnly([id]), c.id);
  await still(page);
  const seen = await page.evaluate(id => {
    const button = document.querySelector('#selbar.on [data-sb="label"]'),
      offered = !!button,
      icon = button?.querySelector('svg')?.dataset.ico ?? 'none',
      label = document.querySelector(`.card[data-id="${id}"] .card-label`),
      box = label?.getBoundingClientRect(),
      shown = !!label && !!box && box.width > 0 && box.height > 0 && getComputedStyle(label).visibility !== 'hidden';
    return { offered, shown, icon };
  }, c.id);
  if (seen.offered) offeredFor.push(c.type);
  if (seen.offered && seen.icon !== LABEL_ICON) otherIcon.push(`${c.id} (${c.type}): ${seen.icon}`);
  if (seen.offered && !seen.shown) wrong.push(`${c.id} (${c.type})`);
}

await page.evaluate(() => window.__fenmyr.selectWire('l1'));
await still(page);
const wireIcons = await page.evaluate(() =>
  [...document.querySelectorAll<SVGElement>('#selbar.on [data-wb="label"] svg')].map(s => s.dataset.ico),
);
const wireLabel = await page.locator('#selbar.on [data-wb="label"]').count();

await l.close();
assert.ok(offeredFor.includes('note'), 'a note is still offered a label');
for (const type of ['image', 'link', 'doc', 'section'])
  assert.ok(offeredFor.includes(type), `a ${type} is offered a label, so its button's icon is held`);
assert.deepStrictEqual(otherIcon, [], `these Label buttons show another icon than ${LABEL_ICON}`);
assert.strictEqual(wireLabel, 1, 'a wire has a Label button');
assert.ok(
  wireIcons.every(i => i === LABEL_ICON),
  `a wire's Label button shows no other icon (${wireIcons.join()})`,
);
assert.deepStrictEqual(wrong, [], `the bar offers a label these cards never show: ${wrong.join(', ')}`);
console.log(`labelOffered: ok, ${offeredFor.length} cards offered a label, each shows it`);

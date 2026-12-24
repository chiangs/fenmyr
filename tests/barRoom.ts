// The selection bar where room runs short: its dropdowns near the top of the view, presses on it that belong to it
// rather than to the board, and a window so narrow that the bar is wider than the room between the side panels.
import assert from 'node:assert';
import { openBar } from './support/bar.ts';
import { settle } from './support/launch.ts';

const { l, page, frames, view, select, selectWire, check, done } = await openBar();
const press = async (...keys: string[]) => {
  for (const k of keys) {
    await page.keyboard.press(k);
    await frames();
  }
};
const menuUp = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.row-menu')].some(m => m instanceof HTMLElement && m.checkVisibility()),
  );
const middleOf = async (sel: string) => {
  const b = await page.locator(sel).boundingBox();
  assert.ok(b, `${sel} is on screen`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

await check('a right-click on the bar opens no card menu', async () => {
  await view(500, 400);
  await select(['note']);
  const { x, y } = await middleOf('#selbar [data-ts="bold"]');
  await page.mouse.click(x, y, { button: 'right' });
  await page.waitForTimeout(250);
  assert.ok(!(await menuUp()), 'no menu');
  await press('Escape');
});

await check('a long press on the bar opens no card menu', async () => {
  await view(500, 400);
  await select(['note']);
  const { x, y } = await middleOf('#selbar [data-ts="bold"]');
  await page.evaluate(
    ({ x, y }) => {
      const at = { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch' };
      document.elementFromPoint(x, y)?.dispatchEvent(new PointerEvent('pointerdown', at));
    },
    { x, y },
  );
  await page.waitForTimeout(700);
  await page.evaluate(
    ({ x, y }) =>
      document
        .elementFromPoint(x, y)
        ?.dispatchEvent(
          new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch' }),
        ),
    { x, y },
  );
  assert.ok(!(await menuUp()), 'no menu');
  await press('Escape');
});

// Each dropdown the bar opens, and where it landed: wholly on screen, on which side of its own button (it may cover the
// bar's other rows), and whether it keeps off the card the bar is for.
const dropdowns = async () => {
  const triggers = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#selbar > .sb-row > .sb-set > .sb-g > .sb-popw > [data-pop]')]
      .filter(t => t.checkVisibility() && t.dataset.pop !== 'more')
      .map(t => t.dataset.pop ?? ''),
  );
  assert.ok(triggers.length > 2, `the bar has dropdowns: ${triggers}`);
  const seen = [];
  for (const id of triggers) {
    await page.click(`#selbar [data-pop="${id}"]`);
    await frames();
    seen.push(
      await page.evaluate(id => {
        const pop = document.querySelector(`#selbar [data-popw="${id}"].open > .sb-pop`)?.getBoundingClientRect(),
          trigger = document.querySelector(`#selbar [data-pop="${id}"]`)?.getBoundingClientRect(),
          cards = [...document.querySelectorAll('#cards .card.sel')].map(c => c.getBoundingClientRect());
        if (!pop || !trigger)
          return { id, onScreen: false, below: false, above: false, clear: false, fitsAbove: false };
        return {
          id,
          // room above its own button for it, past the bar's 6 px edge and the 14 px it stands off, and the 12 px margin
          fitsAbove: trigger.top - 6 - 14 - pop.height >= 12,
          onScreen: pop.top >= 0 && pop.bottom <= innerHeight && pop.left >= 0 && pop.right <= innerWidth,
          below: pop.top >= trigger.bottom,
          above: pop.bottom <= trigger.top,
          clear: cards.every(
            c => pop.bottom <= c.top || pop.top >= c.bottom || pop.right <= c.left || pop.left >= c.right,
          ),
        };
      }, id),
    );
    await press('Escape');
  }
  return seen;
};
const barSide = () => page.evaluate(() => ({ ...document.getElementById('selbar')?.dataset }));
const rowsOf = () => page.evaluate(() => document.querySelectorAll('#selbar > .sb-row').length);

await check('with the bar held at the top, its dropdowns open below their buttons, on screen', async () => {
  await view(-1000, 0);
  await select(['tall']);
  assert.strictEqual((await barSide()).stuck, 'top', 'the bar is held at the top');
  for (const d of await dropdowns()) assert.ok(d.onScreen && d.below, `${d.id} drops below: ${JSON.stringify(d)}`);
});

await check('with the bar high above a note, a dropdown with no room above opens below its button', async () => {
  await view(500, 250);
  await select(['note']);
  const at = await barSide();
  assert.ok(at.side === 'above' && !at.stuck, `the bar is above the note: ${JSON.stringify(at)}`);
  const seen = await dropdowns();
  for (const d of seen) assert.ok(d.onScreen && (d.above || d.below), `${d.id} is on screen: ${JSON.stringify(d)}`);
  // the room is counted from the button's own row: one on the lower row has more above it than the bar's top says
  for (const d of seen) assert.ok(!d.fitsAbove || d.above, `${d.id} has room above its button: ${JSON.stringify(d)}`);
  assert.ok(
    seen.some(d => d.above) && seen.some(d => d.below),
    `short ones open above, tall ones below: ${JSON.stringify(seen)}`,
  );
});

// A bar of two rows has its buttons on both, and a dropdown from either keeps off the card when there is room on the far side. Each
// row is a panel with its own 6 px above and below, so a bar of two is 12 px taller than it was, and 12 px more down the window
// is the room it had above it.
for (const [side, y] of [
  ['above', 472],
  ['below', 150],
] as const)
  await check(
    `with room ${side === 'above' ? 'above' : 'below'}, every dropdown from either row of a bar ${side} its card keeps off the card`,
    async () => {
      await view(500, y);
      await select(['note']);
      const at = await barSide();
      assert.ok(at.side === side && !at.stuck, `the bar is ${side} the note: ${JSON.stringify(at)}`);
      assert.strictEqual(await rowsOf(), 2, 'the bar takes two rows');
      const seen = await dropdowns();
      for (const d of seen)
        assert.ok(
          d.onScreen && d.clear && (side === 'above' ? d.above : d.below),
          `${d.id} opens away from the card: ${JSON.stringify(d)}`,
        );
    },
  );

await check('with room above, the tilt box from the lower row of a bar above a note keeps off the note', async () => {
  await view(500, 460);
  await select(['note']);
  await page.click('#selbar [data-sb="tiltpop"]');
  await page.waitForFunction(() => document.getElementById('tiltPop')?.classList.contains('on'));
  const r = await page.evaluate(() => {
    const p = document.getElementById('tiltPop')?.getBoundingClientRect(),
      card = document.querySelector('#cards .card.sel')?.getBoundingClientRect();
    return { bottom: p?.bottom ?? NaN, top: p?.top ?? NaN, cardTop: card?.top ?? NaN };
  });
  assert.ok(r.top >= 0 && r.bottom <= r.cardTop, `above the note and on screen: ${JSON.stringify(r)}`);
  await press('Escape');
});

await check('with the bar held at the top, the tilt box opens below it, on screen', async () => {
  await view(-1000, 0);
  await select(['tall']);
  await page.click('#selbar [data-sb="tiltpop"]');
  await page.waitForTimeout(250);
  const r = await page.evaluate(() => {
    const p = document.getElementById('tiltPop')?.getBoundingClientRect(),
      bar = document.getElementById('selbar')?.getBoundingClientRect();
    return { top: p?.top ?? NaN, bottom: p?.bottom ?? NaN, barBottom: bar?.bottom ?? NaN, h: innerHeight };
  });
  assert.ok(r.top >= r.barBottom && r.bottom <= r.h, `below the bar and on screen: ${JSON.stringify(r)}`);
  await press('Escape');
});

// Every control on the bar is what a click reaches at its middle and near both its ends, not a side panel over it.
const reachable = () =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#selbar button, #selbar .sb-tilt')]
      .filter(b => b.checkVisibility() && !b.closest('.sb-pop'))
      .filter(b => {
        const r = b.getBoundingClientRect(),
          y = r.top + r.height / 2;
        return [r.left + 2, r.left + r.width / 2, r.right - 2].some(
          x => !document.elementFromPoint(x, y)?.closest('#selbar'),
        );
      })
      .map(b => b.dataset.sb ?? b.dataset.pop ?? b.dataset.wb ?? b.textContent?.trim()),
  );

await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(900, 800));
await settle(l.page);
for (const [what, ids, x] of [
  ['three cards', ['note', 'pic', 'wf'], 300],
  ['two shapes', ['s1', 's2'], -1300],
] as const)
  await check(`in a 900 px window, every control on the bar for ${what} can be clicked`, async () => {
    await view(x, 300);
    await select([...ids]);
    assert.deepStrictEqual(await reachable(), [], 'none is under a side panel');
  });
await check('in a 900 px window, every control on a connector’s bar can be clicked', async () => {
  await view(300, -300);
  await selectWire('h');
  assert.deepStrictEqual(await reachable(), [], 'none is under a side panel');
  await press('Escape');
});
await done('BAR ROOM OK');

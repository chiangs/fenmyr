// The keyboard reaches cards (#429): Tab walks them in stacking order and the card it lands on is selected, a far one is
// drawn and brought into view, Escape from typing goes back to the card, and Escape from the selection bar keeps the
// selection it had.
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const note = (id: string, x: number, y: number) => ({ id, type: 'note', x, y, w: 220, h: 120, body: `Card ${id}` });
const l = await launch({
  boards: [
    {
      id: 'k',
      name: 'Keys',
      cards: [note('a', 300, 200), note('b', 600, 200), note('far', 9000, 6000)],
      links: [],
      tray: [],
    },
  ],
  open: 'k',
});
const { page } = l;
const c = checks({ progress: true });

// which card has the focus, and which are selected
const state = () =>
  page.evaluate(() => {
    const a = document.activeElement;
    return {
      focus: a instanceof HTMLElement && a.parentElement?.id === 'cards' ? (a.dataset.id ?? '') : a?.tagName,
      sel: [...document.querySelectorAll<HTMLElement>('#cards > .card.sel')].map(e => e.dataset.id),
    };
  });

try {
  // the board opens fitted to every card, which puts the near ones off the window's edge
  await page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 0, y: 0, z: 1 });
    window.__fenmyr.applyView();
  });
  await quiet(page);
  await c.check(
    'Tab goes from the card the mouse picked to the next card and selects it, and Shift+Tab comes back',
    async () => {
      await page.locator('#cards [data-id="a"]').click();
      await eventually(state, { focus: 'a', sel: ['a'] }, { label: 'after the click' });
      await page.keyboard.press('Tab');
      await eventually(state, { focus: 'b', sel: ['b'] }, { label: 'after Tab' });
      await page.keyboard.press('Shift+Tab');
      await eventually(state, { focus: 'a', sel: ['a'] }, { label: 'after Shift+Tab' });
    },
  );

  await c.check('a card far from the view is drawn, selected and brought into view', async () => {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await eventually(state, { focus: 'far', sel: ['far'] }, { label: 'after two Tabs' });
    await eventually(
      () =>
        page.evaluate(() => {
          const stage = document.getElementById('stage'),
            card = document.querySelector('#cards [data-id="far"]');
          if (!stage || !card) return 'missing';
          const s = stage.getBoundingClientRect(),
            b = card.getBoundingClientRect(),
            x = b.left + b.width / 2,
            y = b.top + b.height / 2;
          return {
            inView: x > s.left && x < s.right && y > s.top && y < s.bottom,
            drawn: !card.hasAttribute('data-offview'),
            scrolled: stage.scrollLeft + stage.scrollTop,
          };
        }),
      { inView: true, drawn: true, scrolled: 0 },
      { label: 'the far card' },
    );
  });

  await c.check('Escape from typing goes back to the card, and a second Escape lets it go', async () => {
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await eventually(state, { focus: 'a', sel: ['a'] }, { label: 'back on a' });
    await quiet(page);
    await page.locator('#cards [data-id="a"] .note-body').dblclick();
    await page.waitForSelector('#cards [data-id="a"].editing');
    await page.keyboard.type('!');
    await page.keyboard.press('Escape');
    await eventually(
      async () => ({ ...(await state()), typing: await page.locator('#cards .card.editing').count() }),
      { focus: 'a', sel: ['a'], typing: 0 },
      { label: 'after Escape from typing' },
    );
    await page.keyboard.press('Escape');
    await eventually(state, { focus: 'BODY', sel: [] }, { label: 'after a second Escape' });
  });

  await c.check(
    'Escape from the selection bar goes back to the card and keeps every card that was selected',
    async () => {
      await page.locator('#cards [data-id="a"]').click();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await eventually(state, { focus: 'a', sel: ['a'] }, { label: 'a by the keyboard' });
      await page.evaluate(() => window.__fenmyr.selectOnly(['a', 'b']));
      await quiet(page);
      await page.keyboard.press('F10');
      await eventually(() => page.evaluate(() => !!document.activeElement?.closest('#selbar')), true, {
        label: 'F10 reaches the bar',
      });
      await page.keyboard.press('Escape');
      await eventually(state, { focus: 'a', sel: ['a', 'b'] }, { label: 'after Escape from the bar' });
    },
  );
  c.done();
} finally {
  await l.close();
}

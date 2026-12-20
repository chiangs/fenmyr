// Keys on a card the keyboard reached (#429): Enter does what a double-click does (types in a note, opens a doc), not on
// a locked card and not while a crop takes Enter, and the menu key or Shift+F10 opens the card's right-click menu on the
// card, starting on its first item, with Escape giving the focus back to the card.
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more = {}) => ({
  id,
  type,
  x,
  y,
  w,
  h,
  r: 0,
  color: 'white',
  ...more,
});
const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Inside the doc' }] }] };
const l = await launch({
  boards: [
    {
      id: 'e',
      name: 'Enter',
      cards: [
        at('n', 'note', 100, 100, 220, 120, { name: '', body: 'Hello' }),
        at('d', 'doc', 420, 100, 240, 52, { text: 'A doc', doc }),
        at('lk', 'note', 760, 100, 220, 120, { name: '', body: 'Locked', locked: true }),
        at('pic', 'image', 100, 360, 260, 220, { src: 'stamps/myra-happy.png' }),
      ],
      links: [],
      tray: [],
    },
  ],
  open: 'e',
});
const { page } = l;
const c = checks({ progress: true });

// focus a card as the keyboard does, which selects it
const reach = async (id: string) => {
  await page.evaluate(id => {
    const el = document.querySelector<HTMLElement>(`#cards > [data-id="${id}"]`);
    el?.focus({ focusVisible: true });
  }, id);
  await quiet(page);
};
const focused = () =>
  page.evaluate(() => {
    const a = document.activeElement;
    if (a instanceof HTMLElement && a.parentElement?.id === 'cards') return `card:${a.dataset.id}`;
    if (a?.closest('#rowMenu'))
      return `menu:${[...document.querySelectorAll('#rowMenu [role^="menuitem"]')].indexOf(a)}`;
    const card = a?.closest<HTMLElement>('#cards > .card');
    if (card && a instanceof HTMLElement && a.isContentEditable) return `typing:${card.dataset.id}`;
    return a?.tagName ?? '';
  });
const typingIn = () => page.locator('#cards > .card.editing').count();

try {
  await page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 0, y: 0, z: 1 });
    window.__fenmyr.applyView();
  });
  await quiet(page);

  await c.check('Enter on a note starts typing in it, and Escape goes back to the card', async () => {
    await reach('n');
    await page.keyboard.press('Enter');
    await eventually(focused, 'typing:n', { label: 'after Enter' });
    await page.keyboard.press('End');
    await page.keyboard.type(' there');
    await page.keyboard.press('Escape');
    await eventually(focused, 'card:n', { label: 'after Escape' });
    await eventually(() => page.locator('#cards [data-id="n"] .note-body').textContent(), 'Hello there', {
      label: "the note's words",
    });
  });

  await c.check('Enter on a doc opens it', async () => {
    await reach('d');
    await page.keyboard.press('Enter');
    await eventually(() => page.locator('#docview.on').count(), 1, { label: 'the doc viewer' });
    await page.click('#dvBack');
    await eventually(() => page.locator('#docview.on').count(), 0, { label: 'the doc viewer after Back to board' });
  });

  await c.check('Enter on a locked card does nothing', async () => {
    await reach('lk');
    await page.keyboard.press('Enter');
    await quiet(page);
    await eventually(async () => [await focused(), await typingIn()], ['card:lk', 0], { label: 'after Enter' });
  });

  await c.check(
    'the menu key opens the card’s menu on it, on its first item, and Escape gives the focus back',
    async () => {
      for (const key of ['ContextMenu', 'Shift+F10']) {
        await reach('n');
        await page.keyboard.press(key);
        await eventually(focused, 'menu:0', { label: `after ${key}` });
        const onCard = await page.evaluate(() => {
          const m = document.getElementById('rowMenu')?.getBoundingClientRect(),
            card = document.querySelector('#cards > [data-id="n"]')?.getBoundingClientRect();
          return (
            !!m && !!card && m.left >= card.left && m.left <= card.right && m.top >= card.top && m.top <= card.bottom
          );
        });
        if (!onCard) throw new Error(`the menu from ${key} did not open on the card`);
        await page.keyboard.press('Escape');
        await eventually(async () => [await focused(), await page.locator('#rowMenu').count()], ['card:n', 0], {
          label: `after Escape from the menu ${key} opened`,
        });
      }
    },
  );

  await c.check('Enter while cropping a picture ends the crop and leaves its label alone', async () => {
    await reach('pic');
    await page.click('#selbar [data-sb="crop"]');
    await page.waitForSelector('#cards [data-id="pic"] .crop-ui');
    await reach('pic');
    await page.keyboard.press('Enter');
    await eventually(
      async () => [await page.locator('#cards [data-id="pic"] .crop-ui').count(), await typingIn()],
      [0, 0],
      { label: 'the crop and the label after Enter' },
    );
  });
  c.done();
} finally {
  await l.close();
}

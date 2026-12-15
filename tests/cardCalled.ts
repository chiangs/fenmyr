// A card's accessible name follows what calls it in the app (#429): typing a new title in a note names the card again
// when the typing ends, and Tab reaches a card under that name. The names themselves are tested with no window, in
// tests/cardNames.ts.
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const note = (id: string, x: number, more: object) => ({
  id,
  type: 'note',
  x,
  y: 100,
  w: 220,
  h: 120,
  r: 0,
  color: 'white',
  title: '',
  body: '',
  ...more,
});
const l = await launch({
  boards: [
    {
      id: 'n',
      name: 'Names',
      cards: [
        note('titled', 100, { color: 'butter', title: 'Launch plan', body: 'What we ship' }),
        note('words', 400, { body: 'Buy milk' }),
      ],
      links: [],
      tray: [],
    },
  ],
  open: 'n',
});
const { page } = l;
const c = checks({ progress: true });
const nameOf = (id: string) => page.locator(`#cards > [data-id="${id}"]`).getAttribute('aria-label');

try {
  await page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 0, y: 0, z: 1 });
    window.__fenmyr.applyView();
  });
  await quiet(page);

  await c.check('typing a new title names the card again', async () => {
    await page.evaluate(() => window.__fenmyr.startEdit('titled', '.note-title'));
    await page.waitForFunction(() => window.__fenmyr.editing === 'titled');
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Roadmap');
    await page.keyboard.press('Escape');
    await eventually(() => nameOf('titled'), 'Note, Cloudberry: Roadmap', { label: 'the name after the rename' });
  });

  await c.check('Tab reaches a card under its name', async () => {
    // Escape from typing left the focus on the card it renamed
    await eventually(() => page.evaluate(() => document.activeElement?.getAttribute('data-id')), 'titled', {
      label: 'the focus before Tab',
    });
    await page.keyboard.press('Tab');
    await eventually(
      () => page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
      'Note, Snow: Buy milk',
      {
        label: 'the focused card',
      },
    );
  });
  c.done();
} finally {
  await l.close();
}

// The board heading is bare while nothing is under it, and wears the panels' frosted glass while a card is: its two glass
// layers (::before blurs the board, ::after is the tinted fill) are drawn at full opacity only then, and fade away again.
// Clear and Lantern show the glass solid, so the covered heading there is opaque, and so is it in a raised look, which draws no
// glass at all and fills the heading with the panel colour. Read as it paints, once the page is still.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 300, w: 400, h: 200, r: 0, color: 'butter', text: 'A note' },
  board = { id: 'b', name: 'Roadmap', cards: [note], links: [], tray: [] };

// the view that has the note well below the heading, and the one that slides it under
const pan = async (page: Page, y: number, covered: boolean) => {
  await page.evaluate(to => {
    const v = window.__fenmyr.view;
    v.x = 300;
    v.y = to;
    v.z = 1;
    window.__fenmyr.applyView(0);
  }, y);
  await page.waitForSelector(covered ? '.top.covered' : '.top:not(.covered)');
  await still(page);
};

// what the heading's two layers draw: the blur behind it, how much of its own fill shows, and how far each is faded in
const layers = (page: Page) =>
  page.evaluate(() => {
    const top = document.querySelector('.top');
    if (!top) throw new Error('no heading');
    const before = getComputedStyle(top, '::before'),
      after = getComputedStyle(top, '::after'),
      [red = 0, , , alpha = 0] = window.__paint(after.backgroundColor);
    return {
      blur: before.backdropFilter,
      blurShown: Number(before.opacity),
      drawn: before.visibility === 'visible' && after.visibility === 'visible',
      alpha,
      red,
      surface: window.__paint(getComputedStyle(document.body).getPropertyValue('--surface').trim())[0] ?? -1,
      // the colour a person chose for the panels in Settings, else the theme's own surface
      panel:
        window.__paint(
          getComputedStyle(document.body).getPropertyValue('--panel').trim() ||
            getComputedStyle(document.body).getPropertyValue('--surface').trim(),
        )[0] ?? -1,
      fillShown: Number(after.opacity),
      plate: getComputedStyle(top).backgroundColor,
    };
  });

// glass is the frosted heading, solid an opaque one the glass makes of itself, raised one the panel colour fills
for (const look of [
  { name: 'Default', settings: { theme: 'light' }, kind: 'raised' },
  { name: 'Default dark', settings: { theme: 'dark' }, kind: 'raised' },
  // a raised heading is filled with the panel colour, so one from Settings tints it with the panels
  {
    name: 'Default with a dark panel colour',
    settings: { theme: 'light', colors: { light: { panel: '#2a2420' }, dark: {} } },
    kind: 'raised',
  },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, kind: 'solid' },
  {
    name: 'Clear with its glass on',
    settings: { theme: 'light', lightTheme: 'clear', solidPanels: false },
    kind: 'glass',
  },
  {
    name: 'Lantern with its glass on',
    settings: { theme: 'dark', darkTheme: 'lantern', solidPanels: false },
    kind: 'glass',
  },
  // a panel colour from Settings tints the panels of a frosted look, and has never tinted the heading
  {
    name: 'Clear with its glass on and a dark panel colour',
    settings: {
      theme: 'light',
      lightTheme: 'clear',
      solidPanels: false,
      colors: { light: { panel: '#2a2420' }, dark: {} },
    },
    kind: 'glass',
  },
] as const) {
  const l = await launch({ boards: [board], open: 'b', settings: look.settings });
  try {
    const { page } = l;
    await installPaint(page);
    await pan(page, 0, false);

    const bare = await layers(page);
    assert.strictEqual(bare.blurShown, 0, `${look.name}: nothing is blurred behind a heading with nothing under it`);
    assert.strictEqual(bare.fillShown, 0, `${look.name}: and it has no fill`);
    assert.strictEqual(bare.drawn, false, `${look.name}: its layers are not drawn at all, so they cost no blur`);

    // slides the note up until its top edge is behind the heading
    await pan(page, -270, true);
    const plate = await layers(page);
    assert.strictEqual(plate.plate, 'rgba(0, 0, 0, 0)', `${look.name}: the heading paints no plate of its own`);
    assert.strictEqual(plate.blurShown, 1, `${look.name}: the blur layer is fully drawn once a card is under it`);
    assert.strictEqual(plate.fillShown, 1, `${look.name}: and so is the fill`);
    assert.strictEqual(plate.drawn, true, `${look.name}: and both are drawn`);
    const fill = look.kind === 'raised' ? plate.panel : plate.surface;
    assert.ok(
      Math.abs(plate.red - fill) <= 1,
      look.kind === 'raised'
        ? `${look.name}: its fill is the panel colour (red ${plate.red}, panel ${plate.panel})`
        : `${look.name}: its fill is the theme's own surface, whatever panel colour is set (red ${plate.red}, surface ${plate.surface})`,
    );
    if (look.kind !== 'glass') {
      assert.strictEqual(plate.blur, 'none', `${look.name}: nothing is blurred behind the solid heading`);
      assert.strictEqual(plate.alpha, 1, `${look.name}: its fill is opaque`);
    } else {
      assert.ok(plate.blur.includes('blur'), `${look.name}: the board is blurred behind the heading (${plate.blur})`);
      assert.ok(
        plate.alpha > 0 && plate.alpha < 1,
        `${look.name}: its fill lets the board through (alpha ${plate.alpha})`,
      );
    }

    await pan(page, 0, false);
    const gone = await layers(page);
    assert.strictEqual(gone.blurShown, 0, `${look.name}: the blur is gone again once the card slides away`);
    assert.strictEqual(gone.fillShown, 0, `${look.name}: and so is the fill`);
    assert.strictEqual(gone.drawn, false, `${look.name}: and they are no longer drawn`);

    assert.deepStrictEqual(l.errors, [], `${look.name}: no page errors`);
  } finally {
    await l.close();
  }
}
console.log('headingGlass ok');

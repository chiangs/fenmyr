// Myra's message box is a well like the others in a raised look. In a dark one a well is washed with the shade at a share, and
// over her chat window's lighter fill that wash painted a lighter, greyer inside than a panel's wells have, so the box is pressed
// into the panel's fill there and its inside is the same pixels as the folder list's. A light look has no wash and keeps the
// box in the chat window's own fill. Read off the painted pixels, since the colours only differ once the layers add up.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { open } from './support/patternKit.ts';
import { still } from './support/settled.ts';
import { look, pixelAt } from './support/sliderProbe.ts';

type Colour = [number, number, number];

// the colour most of a well's inside is painted, 14 px in from its edges, past the shade and the light that fade in over 12
async function inside(page: Page, selector: string): Promise<Colour> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`no ${selector}`);
  const area = { x: box.x + 14, y: box.y + 14, width: box.width - 28, height: box.height - 28 };
  const px = await look(page, area);
  const counts = new Map<string, number>();
  for (let y = Math.ceil(area.y); y < area.y + area.height - 1; y++)
    for (let x = Math.ceil(area.x); x < area.x + area.width - 1; x++) {
      const key = pixelAt(px, x, y).join(',');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  const [most = '0,0,0'] = [...counts].sort((a, b) => b[1] - a[1]).map(([key]) => key);
  const [r = 0, g = 0, b = 0] = most.split(',').map(Number);
  return [r, g, b];
}
const near = (a: Colour, b: Colour) => a.every((v, i) => Math.abs(v - (b[i] ?? 0)) <= 1);

const c = checks();
for (const [name, settings, dark] of [
  ['Default light', { theme: 'light' }, false],
  ['Default dark', { theme: 'dark' }, true],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }, true],
  ['Fog dark', { theme: 'dark', darkTheme: 'fog' }, true],
] as const) {
  const l = await open(settings);
  try {
    await l.page.click('#mPill');
    await l.page.waitForSelector('#mcForm');
    await l.page.mouse.move(700, 120);
    await still(l.page);
    const folders = await inside(l.page, '#boards'),
      box = await inside(l.page, '#mcForm'),
      // the chat window's own fill, in the middle of its empty messages
      chat = await inside(l.page, '#mcList');
    if (dark)
      await c.check(`${name}: her message box's inside is painted as the folder list's is`, () => {
        assert.ok(near(box, folders), `the message box ${box} and the folder list ${folders}`);
      });
    else
      await c.check(`${name}: her message box is the chat window's own fill, with no wash`, () => {
        assert.ok(near(box, chat), `the message box ${box} and the chat window ${chat}`);
        assert.ok(!near(box, folders), 'which is lighter than a panel, as a popup is');
      });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}
c.done();

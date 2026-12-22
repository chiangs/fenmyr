// Settings → Appearance → Cards and grid → Grid size is the shared slider over the presets, with a tick under each and the
// chosen one's name beside it. Moving it with the keys or the pointer redraws the board's grid and the cursor preview at
// the new spacing while it moves, saves the size, and leaves the board's view alone. A saved size opens as it was, and one
// that is not a preset opens as the nearest.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { isRecord } from '../src/shared/model.ts';
import { GRID_SIZES } from '../src/web/canvas/gridTile.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';

const note = { id: 'n', type: 'note', x: 9000, y: 9000, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const SLIDER = '#gridSize [data-gsize]';

const read = (page: Page) =>
  page.evaluate(sel => {
    const grid = document.getElementById('grid'),
      preview = document.getElementById('curPrev'),
      input = document.querySelector<HTMLInputElement>(sel);
    if (!grid || !preview || !input) throw new Error('the grid, the preview or the slider is missing');
    const { view } = window.__fenmyr;
    return {
      board: grid.style.backgroundSize,
      preview: preview.style.getPropertyValue('--gs'),
      saved: JSON.parse(localStorage.getItem('fenmyr:settings') || '{}').gridSize,
      at: input.value,
      spoken: input.getAttribute('aria-valuetext'),
      name: document.querySelector('#gridSize .gsz-name')?.textContent,
      view: [view.x, view.y, view.z],
    };
  }, SLIDER);

// what each preset shows, at zoom 1 on a 1x screen, where the board's tile is the size itself
const shows = (px: number) => {
  const at = GRID_SIZES.findIndex(s => s.px === px),
    name = GRID_SIZES[at]?.name;
  return { board: `${px}px ${px}px`, preview: `${px}px`, saved: px, at: String(at), spoken: `${name}, ${px} px`, name };
};
const without = ({ view: _, ...rest }: Awaited<ReturnType<typeof read>>) => rest;

const open = async (settings: Record<string, unknown>) => {
  const l = await launch({ boards: [board], open: 'b', settings });
  await l.page.evaluate(() => {
    window.__fenmyr.view.z = 1;
    window.__fenmyr.applyView();
  });
  await l.page.click('#gearBtn');
  await l.page.click('#setTabs [data-tab="appearance"]');
  return l;
};

const c = checks();
const l = await open({});
let saved: Record<string, unknown> = {};
try {
  const { page } = l;
  await c.check('the row is the shared slider over the five presets, a tick under each, at Default', async () => {
    const row = await page.evaluate(sel => {
      const input = document.querySelector<HTMLInputElement>(sel);
      return {
        wrapped: input?.parentElement?.classList.contains('slider'),
        range: [input?.min, input?.max, input?.step],
        label: input?.getAttribute('aria-label'),
        ticks: input?.parentElement?.querySelectorAll('.gsz-tick').length,
        heading: input?.closest('.set-row')?.querySelector('b')?.textContent,
      };
    }, SLIDER);
    assert.deepStrictEqual(row, {
      wrapped: true,
      range: ['0', '4', '1'],
      label: 'Grid size',
      ticks: 5,
      heading: 'Grid size',
    });
    assert.deepStrictEqual(without(await read(page)), shows(28), 'Default');
  });

  await c.check(
    'the arrow keys, Home and End move it, redrawing the grid and the preview and saving each step',
    async () => {
      const view = (await read(page)).view;
      await page.focus(SLIDER);
      for (const [key, px] of [
        ['ArrowLeft', 24],
        ['ArrowLeft', 20],
        ['ArrowLeft', 20],
        ['End', 40],
        ['ArrowLeft', 34],
        ['Home', 20],
        ['ArrowRight', 24],
        ['ArrowRight', 28],
        ['ArrowRight', 34],
      ] as const) {
        await page.keyboard.press(key);
        await page.waitForFunction(px => document.getElementById('grid')?.dataset.size === String(px), px);
        const now = await read(page);
        assert.deepStrictEqual(without(now), shows(px), `${key} gives ${px}`);
        assert.deepStrictEqual(now.view, view, `${key} leaves the board's view alone`);
      }
    },
  );

  await c.check('dragging it redraws the grid before the pointer is let go', async () => {
    const box = await page.locator(SLIDER).boundingBox();
    assert.ok(box, 'the slider is on screen');
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width - 3, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, y, { steps: 4 });
    await page.waitForFunction(() => document.getElementById('grid')?.dataset.size === '28');
    assert.deepStrictEqual(without(await read(page)), shows(28), 'halfway is Default');
    await page.mouse.move(box.x + 2, y, { steps: 4 });
    await page.waitForFunction(() => document.getElementById('grid')?.dataset.size === '20');
    assert.deepStrictEqual(without(await read(page)), shows(20), 'the far left is Tight, with the pointer still down');
    await page.mouse.up();
    const kept: unknown = JSON.parse((await page.evaluate(() => localStorage.getItem('fenmyr:settings'))) || '{}');
    if (isRecord(kept)) saved = kept;
  });
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}

for (const [given, px] of [
  ['what was saved', 20],
  [33, 34],
  [25, 24],
  [1000, 40],
  ['wide', 28],
] as const)
  await c.check(`a saved ${given} opens as ${px}`, async () => {
    const settings = given === 'what was saved' ? saved : { gridSize: given };
    const o = await open(settings);
    try {
      const now = await read(o.page);
      assert.deepStrictEqual({ ...without(now), saved: px }, shows(px));
      assert.deepStrictEqual(o.errors, [], 'no page errors');
    } finally {
      await o.close();
    }
  });
c.done();
console.log('gridSize: ok');

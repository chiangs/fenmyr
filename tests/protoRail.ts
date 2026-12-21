// On a prototype board in a raised look the column of widgets folds into a rail of buttons, and the toolbar is its twin
// on the pane's right edge. In Default light and Polar Night: the rail shows five buttons and no widget; each opens its
// widget beside the rail as a popup with a shade and no light, its button chosen; the same button, Escape and a press on
// the board close it, and only one is open at a time; Unsorted's button counts its ideas and Zoom's shows the percentage
// and opens the zoom menu; the toolbar is one column as wide as the rail and level with it; a new card lands just right
// of the rail; the title's pill sits 12 px right of the rail, level with its top, under a popup open from it and clear
// of the selection bar and Find; and switching to Clear closes the popup and brings the column back as it was. In Clear
// on a prototype board, and on a normal board, there is no rail.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', title: 'A note' };
const board: Board = { id: 'b', name: 'B', cards: [note], wires: [], tray: [], view: { x: 300, y: 200, z: 1 } };
const ideas = [
  { id: 't1', type: 'note' as const, x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', body: 'An idea for later' },
  { id: 't2', type: 'note' as const, x: 0, y: 0, w: 220, h: 120, r: 0, color: 'sky', body: 'Show the total first' },
];
const POPS = [
  ['boards', '#side > .box[data-box="boards"]'],
  ['layers', '#side > .box[data-box="layers"]'],
  ['colors', '#side > .box[data-box="colors"]'],
  ['tray', '#tray'],
] as const;

// a prototype board with two ideas in Unsorted
async function openProto(page: Page) {
  await openPrototype(page, freshRepo('fenmyr-rail-').repo);
  await page.evaluate(async ideas => {
    const b = window.__fenmyr.curBoard();
    if (!b) throw new Error('no prototype board');
    await window.Fenmyr.save({ ...b, tray: ideas });
    await window.__fenmyr.openBoard(b.id);
  }, ideas);
  await page.waitForFunction(() => document.getElementById('trayCount')?.textContent === '2');
  await still(page);
}

const box = (page: Page, sel: string) =>
  page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el?.checkVisibility()) return null;
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width };
  }, sel);

// what is open, by the widgets that show and the buttons that say so
const state = (page: Page) =>
  page.evaluate(
    pops => ({
      shown: pops.filter(([, sel]) => document.querySelector(sel)?.checkVisibility()).map(([k]) => k),
      chosen: [...document.querySelectorAll<HTMLElement>('#rail [data-rail]')]
        .filter(b => b.getAttribute('aria-expanded') === 'true')
        .map(b => b.dataset.rail),
    }),
    POPS,
  );

// the popup's shadows, split, and whether what it holds is lifted to the floating fill
const surface = (page: Page, sel: string) =>
  page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!(el instanceof HTMLElement)) throw new Error(`nothing matches ${sel}`);
    const shadow = getComputedStyle(el).boxShadow,
      parts: string[] = [];
    let depth = 0,
      from = 0;
    [...shadow].forEach((ch, i) => {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        parts.push(shadow.slice(from, i).trim());
        from = i + 1;
      }
    });
    parts.push(shadow.slice(from).trim());
    const shadows = parts
      .filter(p => p !== 'none')
      .map(p => {
        const colour = /^\w+\([^)]*\)/.exec(p)?.[0] ?? '';
        const [x = 0, y = 0] = p.slice(colour.length).trim().split(/\s+/).map(Number.parseFloat);
        return { x, y, inset: p.endsWith('inset') };
      });
    const paint = (host: Element, value: string) => {
      const probe = document.createElement('div');
      probe.style.backgroundColor = value;
      host.append(probe);
      const c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return c;
    };
    return { shadows, fill: paint(el, 'var(--raised-fill)'), float: paint(document.body, 'var(--float-fill)') };
  }, sel);

// closes what a check left open, whether it passed or not, so the next starts from a closed rail
let putBack = async () => {};
// the note a check put under the title, which the checks after it select
let covering = '';
const c = checks({ after: () => putBack() });
for (const [look, settings] of [
  ['Default light', { theme: 'light' }],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }],
] as const) {
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, ...settings } });
  const { page } = l;
  putBack = async () => {
    await page.evaluate(() => document.getElementById('rowMenu')?.remove());
    // the zoom menu's button is let go with the menu; a rail that is gone has nothing left to close
    for (const k of (await state(page)).chosen)
      if (k !== 'zoom' && (await box(page, `#rail [data-rail="${k}"]`))) await page.click(`#rail [data-rail="${k}"]`);
    await still(page);
  };
  try {
    await openProto(page);

    await c.check(`${look}: the rail shows its five buttons and no widget shows`, async () => {
      const shown = await page.$$eval('#rail [data-rail]', bs =>
        bs.filter(b => b.checkVisibility()).map(b => (b instanceof HTMLElement ? b.dataset.rail : '')),
      );
      assert.deepStrictEqual(shown, ['boards', 'layers', 'colors', 'tray', 'zoom']);
      assert.deepStrictEqual((await state(page)).shown, [], 'no widget panel shows beside the rail');
      assert.ok(!(await box(page, '#side > .box[data-box="zoom"]')), 'nor does the zoom widget');
    });

    for (const [k, sel] of POPS)
      await c.check(`${look}: ${k} opens beside the rail as a popup, its button chosen`, async () => {
        await page.click(`#rail [data-rail="${k}"]`);
        await still(page);
        assert.deepStrictEqual(await state(page), { shown: [k], chosen: [k] });
        assert.ok(await page.$eval(`#rail [data-rail="${k}"]`, b => b.classList.contains('on')), 'it looks chosen');
        const rail = await box(page, '#rail'),
          pop = await box(page, sel),
          tools = await page.$eval('#tools', el => getComputedStyle(el).zIndex),
          side = await page.$eval('#side', el => getComputedStyle(el).zIndex);
        assert.ok(rail && pop, 'both show');
        assert.ok(Math.abs(pop.l - rail.r - 12) < 1, `it opens 12 px right of the rail (${pop.l} against ${rail.r})`);
        assert.ok(Math.abs(pop.t - rail.t) < 1, `its top is level with the rail's (${pop.t} against ${rail.t})`);
        assert.ok(Number(side) > Number(tools), `it is drawn over the toolbar (${side} over ${tools})`);
        const { shadows, fill, float } = await surface(page, sel);
        assert.deepStrictEqual(
          shadows.filter(s => s.inset || (s.x < 0 && s.y < 0)),
          [],
          'it throws no light, which is a shadow up and to the left or inside',
        );
        assert.ok(
          shadows.some(s => !s.inset && s.x > 0 && s.y > 0),
          'it draws a shade, down and to the right',
        );
        assert.strictEqual(fill, float, 'what it holds is lifted to the floating fill');
        if (k !== 'boards')
          assert.ok(!(await box(page, `${sel} :is(header > .mini, #trayMin)`)), 'its minimise button is hidden');
        await page.click(`#rail [data-rail="${k}"]`);
        await still(page);
        assert.deepStrictEqual(await state(page), { shown: [], chosen: [] }, 'its button closes it again');
      });

    await c.check(`${look}: a widget minimised in the column opens whole`, async () => {
      assert.ok(
        await page.$eval('#side > .box[data-box="layers"]', b => b.classList.contains('min')),
        'Layers starts minimised on a prototype board',
      );
      await page.click('#rail [data-rail="layers"]');
      await still(page);
      assert.ok(await box(page, '#layers'), 'its layers show');
    });

    await c.check(`${look}: only one widget is open at a time`, async () => {
      await page.click('#rail [data-rail="boards"]');
      await page.click('#rail [data-rail="tray"]');
      await still(page);
      assert.deepStrictEqual(await state(page), { shown: ['tray'], chosen: ['tray'] });
    });

    await c.check(`${look}: Escape closes it and puts the focus back on its button`, async () => {
      await page.click('#rail [data-rail="boards"]');
      await page.locator('#homeBtn').focus();
      await page.keyboard.press('Escape');
      await still(page);
      assert.deepStrictEqual(await state(page), { shown: [], chosen: [] });
      assert.strictEqual(await page.evaluate(() => document.activeElement?.getAttribute('data-rail')), 'boards');
    });

    await c.check(`${look}: a press on the board closes it, and a press inside keeps it`, async () => {
      await page.click('#rail [data-rail="layers"]');
      await page.locator('#layers .ly').first().click();
      await still(page);
      assert.deepStrictEqual((await state(page)).shown, ['layers'], 'clicking a layer keeps it open');
      const stage = await box(page, '#stage');
      assert.ok(stage);
      await page.mouse.click(stage.r - 30, stage.b - 120);
      await still(page);
      assert.deepStrictEqual(await state(page), { shown: [], chosen: [] });
    });

    await c.check(`${look}: an idea dragged out of Unsorted lands on the board`, async () => {
      await page.click('#rail [data-rail="tray"]');
      await still(page);
      const item = await box(page, '#trayList .tray-item[data-id="t1"]'),
        stage = await box(page, '#stage');
      assert.ok(item && stage);
      await page.mouse.move(item.l + 20, item.t + 10);
      await page.mouse.down();
      await page.mouse.move(stage.r - 60, stage.b - 150, { steps: 8 });
      await page.mouse.up();
      await page.waitForFunction(() => !!document.querySelector('#cards [data-id="t1"]'));
      await page.waitForFunction(() => document.getElementById('railCount')?.textContent === '1');
    });

    await c.check(`${look}: Unsorted's button counts its ideas`, async () => {
      assert.deepStrictEqual(await page.$eval('#railCount', b => [b.checkVisibility(), b.textContent]), [
        true,
        await page.$eval('#trayCount', b => b.textContent),
      ]);
    });

    await c.check(`${look}: Zoom's button shows the percentage and opens the zoom menu`, async () => {
      await page.click('#railZoom');
      await page.waitForSelector('#rowMenu.zoom-menu');
      const menu = await box(page, '#rowMenu'),
        rail = await box(page, '#rail');
      assert.ok(menu && rail && menu.l >= rail.r, 'it opens beside the rail');
      assert.strictEqual(
        await page.$eval('#railZoom', b => b.getAttribute('aria-expanded')),
        'true',
        'its button says so',
      );
      await page.locator('#rowMenu button', { hasText: /^50%/ }).click();
      await page.waitForFunction(() => document.getElementById('zoom')?.textContent === '50%');
      assert.strictEqual(await page.$eval('#railZoom', b => b.textContent), '50%', 'its button follows the zoom');
    });

    await c.check(`${look}: the toolbar is one column as wide as the rail, level with its top`, async () => {
      const rail = await box(page, '#rail'),
        tools = await box(page, '#tools'),
        lefts = await page.$$eval('#tools > button', bs => [
          ...new Set(bs.filter(b => b.checkVisibility()).map(b => Math.round(b.getBoundingClientRect().left))),
        ]);
      assert.ok(rail && tools);
      assert.strictEqual(lefts.length, 1, `its tools are in one column (${lefts})`);
      assert.ok(Math.abs(tools.w - rail.w) < 0.5, `as wide as the rail (${tools.w} against ${rail.w})`);
      assert.ok(Math.abs(tools.t - rail.t) < 0.5, `level with its top (${tools.t} against ${rail.t})`);
    });

    await c.check(`${look}: a new card lands just right of the rail`, async () => {
      const id = await page.evaluate(() => window.__fenmyr.newNote());
      await page.keyboard.press('Escape');
      await still(page);
      const card = await box(page, `#cards [data-id="${id}"]`),
        rail = await box(page, '#rail');
      assert.ok(card && rail);
      assert.ok(
        card.l > rail.r && card.l < rail.r + 200,
        `it starts at ${card.l}, just right of the rail at ${rail.r}`,
      );
    });

    await c.check(`${look}: the title's pill sits 12 px right of the rail, level with its top`, async () => {
      // a note dragged under the title draws its pill: the first lands in the middle, the second where the title is
      const first = await page.evaluate(() => window.__fenmyr.newNote());
      await page.keyboard.press('Escape');
      await still(page);
      const at = await box(page, `#cards [data-id="${first}"]`),
        title = await box(page, '.top'),
        z = Number.parseFloat((await page.$eval('#zoom', el => el.textContent)) ?? '') / 100;
      assert.ok(at && title && z);
      covering = await page.evaluate(
        ([x, y]) => window.__fenmyr.newNote(x, y),
        [(title.l - at.l) / z, (title.t - at.t) / z],
      );
      await page.keyboard.press('Escape');
      await page.waitForSelector('.top.covered');
      await still(page);
      const pill = await box(page, '.top'),
        rail = await box(page, '#rail');
      assert.ok(pill && rail);
      assert.ok(Math.abs(pill.l - rail.r - 12) < 1, `12 px right of the rail (${pill.l} against ${rail.r})`);
      assert.ok(Math.abs(pill.t - rail.t) < 1, `level with its top (${pill.t} against ${rail.t})`);
    });

    await c.check(`${look}: a popup open from the rail is drawn over the title`, async () => {
      await page.click('#rail [data-rail="boards"]');
      await still(page);
      const over = await page.evaluate(() => {
        const r = document.querySelector('.top')?.getBoundingClientRect();
        if (!r) return null;
        return !!document.elementFromPoint(r.left + 30, r.top + 20)?.closest('#side > .rail-pop');
      });
      assert.strictEqual(over, true, 'the popup is on top where the two meet');
    });

    await c.check(`${look}: the selection bar and Find keep clear of the title`, async () => {
      await page.evaluate(id => window.__fenmyr.selectOnly([id]), covering);
      await page.waitForFunction(() => document.getElementById('selbar')?.checkVisibility());
      await still(page);
      const title = await box(page, '.top'),
        bar = await box(page, '#selbar');
      assert.ok(title && bar);
      assert.ok(bar.t >= title.b || bar.l >= title.r, `the selection bar (${bar.l}, ${bar.t}) is clear of it`);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+f');
      await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
      await still(page);
      await page.fill('#mcInput', '/find note');
      await page.press('#mcInput', 'Enter');
      await page.waitForFunction(() => document.getElementById('findBar')?.checkVisibility());
      await still(page);
      const find = await box(page, '#findBar');
      assert.ok(find);
      assert.ok(find.t >= title.b || find.l >= title.r, `Find's bar (${find.l}, ${find.t}) is clear of it`);
      await page.keyboard.press('Escape');
      await still(page);
    });

    await c.check(`${look}: switching to Clear closes it and brings the column back as it was`, async () => {
      await page.click('#rail [data-rail="boards"]');
      await page.click('#gearBtn');
      await page.waitForSelector('#settings.on .set-panel');
      await page.click('#setTabs [data-tab="appearance"]');
      await page.click('#settings [data-seg="theme"] [data-v="light"]');
      await page.click('#themeLight [data-v="clear"]');
      await page.click('#setClose');
      await still(page);
      assert.ok(!(await box(page, '#rail')), 'the rail is gone');
      assert.strictEqual(await page.$$eval('.rail-pop', ps => ps.length), 0, 'nothing is left open');
      assert.ok(await box(page, '#side > .box[data-box="boards"]'), 'the column is back');
      assert.ok(!(await box(page, '#layers')), 'with Layers still minimised');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    putBack = async () => {};
    await l.close();
  }
}

for (const [where, proto] of [
  ['Clear on a prototype board', true],
  ['Default light on a normal board', false],
] as const) {
  const l = await launch({
    boards: [board],
    open: 'b',
    settings: proto ? { keys: false, theme: 'light', lightTheme: 'clear' } : { keys: false, theme: 'light' },
  });
  try {
    if (proto) await openProto(l.page);
    await still(l.page);
    await c.check(`${where}: no rail, and the column as before`, async () => {
      assert.ok(!(await box(l.page, '#rail')), 'no rail');
      assert.ok(await box(l.page, '#side > .box[data-box="boards"]'), 'the board list shows in the column');
      assert.ok(await box(l.page, '#tray'), 'and Unsorted');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}
c.done();
console.log('PROTO RAIL OK');

// The Wireframe panel is gone, and what an upgrade brings with it still loads: a saved layout, settings, minimised
// boxes, folds and a toolbar order from before load with Unsorted alone on the right, no migration and no page
// errors. Unsorted moved left stays left. Settings has no Wireframe row, Ctrl+\ hides the chrome, and the update bar
// centres between the board's name and Unsorted.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

// the toolbar order a person saved before the Wireframe button existed
const OLD_ORDER = ['pointer', 'note', 'vnote', 'doc', 'todo', 'title', 'coll', 'canvas', 'link', 'image', 'audio'];
const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', text: 'A note' };
const board = { id: 'b', name: 'Upgrade', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const c = checks();
const { check: run } = c;

const l = await launch({
  boards: [board],
  open: 'b',
  settings: {
    layout: { left: ['layers', 'colors'], right: ['design', 'tray'] },
    wDesign: false,
    panelH: { design: 300 },
    toolbar: { order: OLD_ORDER, hidden: [] },
  },
});
const { page } = l;
try {
  await l.app.context().addInitScript(() => {
    try {
      localStorage.setItem('fenmyr:boxes', JSON.stringify({ design: true }));
      localStorage.setItem('fenmyr:protoBoxes', JSON.stringify({ design: true }));
      localStorage.setItem('fenmyr:dzOpen', JSON.stringify({ layouts: true, basics: false }));
    } catch {}
  });
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  await still(page);

  await run(
    'a layout, settings, boxes and folds naming the panel load with Unsorted and Zoom on the right',
    async () => {
      const s = await page.evaluate(() => ({
        panel: !!document.getElementById('design'),
        // the widgets: the rail each column folds into is not one
        right: [...(document.getElementById('sideR')?.children ?? [])]
          .filter(e => !e.classList.contains('rail'))
          .map(e => (e instanceof HTMLElement && e.dataset.box) || e.id),
        left: [...(document.getElementById('side')?.children ?? [])]
          .filter(e => !e.classList.contains('rail'))
          .map(e => (e instanceof HTMLElement && e.dataset.box) || e.id),
        unsorted: !!document.getElementById('tray')?.checkVisibility(),
      }));
      assert.deepStrictEqual(
        s,
        { panel: false, right: ['tray', 'zoom'], left: ['boards', 'layers', 'colors'], unsorted: true },
        'no panel, and Unsorted showing on the right with Zoom under it',
      );
    },
  );

  await run('a toolbar order saved before the Wireframe button gets it after Canvas', async () => {
    assert.strictEqual(
      await page.evaluate(() =>
        document.querySelector('#tools [data-add="frame"]')?.previousElementSibling?.getAttribute('data-add'),
      ),
      'canvas',
    );
  });

  await run('Settings → Layout → Widgets has no Wireframe row, and the next save forgets wDesign', async () => {
    await page.click('#gearBtn');
    await page.waitForFunction(() => !!document.querySelector('#settings.on'));
    await still(page);
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll('#settings [data-set^="w"]')].map(i => i.getAttribute('data-set')),
    );
    assert.ok(!rows.includes('wDesign'), `no Wireframe switch among ${rows.join(', ')}`);
    assert.ok(rows.includes('wTray'), 'Unsorted keeps its switch');
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__fenmyr.applyToolbar());
    await page.click('#tools [data-add="note"]');
    await page.keyboard.press('Escape');
    await still(page);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}'));
    assert.ok(saved && typeof saved === 'object' && !('wDesign' in saved), 'wDesign is not saved again');
  });

  await run('Ctrl+\\ hides every panel and brings them back, with no panel to hide', async () => {
    await page.keyboard.press('Control+Backslash');
    await page.waitForFunction(() => document.body.classList.contains('clean'));
    await still(page);
    const hidden = await page.evaluate(() => ({
      clean: document.body.classList.contains('clean'),
      unsorted: getComputedStyle(document.getElementById('sideR') ?? document.body).visibility,
    }));
    assert.deepStrictEqual(hidden, { clean: true, unsorted: 'hidden' }, 'just the board');
    await page.keyboard.press('Control+Backslash');
    await page.waitForFunction(() => !document.body.classList.contains('clean'));
    await still(page);
    assert.ok(!(await page.evaluate(() => document.body.classList.contains('clean'))), 'and back');
  });

  await run("the update bar centres between the board's name and Unsorted", async () => {
    // shown, placed and measured in one step: the app's own update check, finding nothing, hides the bar again when it
    // ends, and its entrance moves it only up and down, so its centre is final at once, once the lag run's delay is off it
    if (process.env.FENMYR_MOTION_DELAY)
      await page.addStyleTag({ content: '#upBar { transition-delay: 0s !important; }' });
    const r = await page.evaluate(() => {
      const bar = document.getElementById('upBar');
      if (!bar) return null;
      bar.hidden = false;
      dispatchEvent(new Event('resize'));
      const b = bar.getBoundingClientRect(),
        top = document.querySelector('.top')?.getBoundingClientRect(),
        tray = document.getElementById('tray')?.getBoundingClientRect(),
        out = top && tray && { mid: (b.left + b.right) / 2, want: (top.right + 20 + tray.left - 20) / 2 };
      bar.hidden = true;
      return out;
    });
    assert.ok(r && Math.abs(r.mid - r.want) <= 1, `centred: ${JSON.stringify(r)}`);
  });

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
} finally {
  await l.close();
}

// a layout from before with Unsorted moved to the left keeps it there, leaving the right column empty
const left = await launch({
  boards: [board],
  open: 'b',
  settings: { layout: { left: ['layers', 'tray', 'colors'], right: ['design'] } },
});
try {
  await run('a saved layout with Unsorted on the left keeps it there', async () => {
    const s = await left.page.evaluate(() => ({
      left: [...(document.getElementById('side')?.children ?? [])]
        .filter(e => !e.classList.contains('rail'))
        .map(e => (e instanceof HTMLElement && e.dataset.box) || e.id),
      right: [...(document.getElementById('sideR')?.children ?? [])]
        .filter(e => !e.classList.contains('rail'))
        .map(e => (e instanceof HTMLElement ? e.dataset.box : '')),
    }));
    assert.deepStrictEqual(
      s,
      { left: ['boards', 'layers', 'tray', 'colors'], right: ['zoom'] },
      'Zoom is alone on the right',
    );
  });
  assert.deepStrictEqual(left.errors, [], 'no errors on the page');
} finally {
  await left.close();
}

c.done();
console.log('panelGone: ok');

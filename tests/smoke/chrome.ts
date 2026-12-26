import fs from 'node:fs';
import path from 'node:path';
import { still } from '../support/settled.ts';
import { landedHome, openPicker, type Smoke, until } from './kit.ts';

// shortcut labels are written with the Mac symbols and read Ctrl+ here (so a Mac shows ⌘); Ctrl+, opens Settings even while typing
export async function shortcutLabels(t: Smoke) {
  const { page } = t;
  const keys = await page.evaluate(() =>
      window.__t
        .all('#keys kbd, #cleanBack kbd')
        .map(k => k.textContent)
        .join(' | '),
    ),
    src = fs.readFileSync(path.join(import.meta.dirname, '../../web/index.html'), 'utf8');
  await page.click('#capInput', { force: true }).catch(() => {});
  await page.evaluate(() => {
    const i = document.createElement('input');
    i.id = 'tmpTyping';
    document.body.appendChild(i);
    i.focus();
  });
  await page.keyboard.press('Control+,');
  await until(t, () => window.__t.el('#settings').classList.contains('on'));
  const opened = await page.evaluate(() => window.__t.el('#settings').classList.contains('on'));
  await page.keyboard.press('Escape');
  await until(t, () => !window.__t.el('#settings').classList.contains('on'));
  await page.evaluate(() => document.getElementById('tmpTyping')?.remove());
  t.checkAll('keysMac', {
    read: /Ctrl\+K/.test(keys) && /Ctrl\+\\/.test(keys),
    // the hints at the bottom left name the key that folds both sides, and Find's is in Settings and the shortcuts page
    foldHint: /Alt\+B/.test(keys) && !/Ctrl\+F/.test(keys),
    sourceMac: !/<kbd>Ctrl/.test(src) && /<kbd>⌘K<\/kbd>/.test(src),
    settingsKey: opened,
  });
}

const ID_OF: Record<string, string> = { Alpha: 'oa', Bravo: 'ob', Charlie: 'oc' };

// dragging a board between two rows puts it there (and the order is kept in the folders file, not in the boards)
export async function boardOrder(t: Smoke) {
  const { page } = t;
  await page.evaluate(async () => {
    for (const [id, name] of [
      ['oa', 'Alpha'],
      ['ob', 'Bravo'],
      ['oc', 'Charlie'],
    ])
      await Fenmyr.save({ id: id ?? '', name, folder: 'of', cards: [], wires: [] });
    await Fenmyr.saveFolders({ projects: [], folders: [{ id: 'of', name: 'Order folder', open: true }] });
    await window.__fenmyr.refreshBoards();
  });
  const names = () => page.evaluate(() => window.__fenmyr.boardsOf('of'));
  // The drag is fired in the page: Playwright's real drag sometimes loses the race with Chromium's own drag start on a
  // slow machine, and the drag that never ends then swallows every later click in the run.
  const drag = async (from: string, to: string, y: number) => {
    await page.evaluate(
      ([from, to, y]) => {
        const row = (n: string) =>
            [...document.querySelectorAll<HTMLElement>('.board-row')].find(r => r.textContent?.includes(n)),
          src = row(from),
          dst = row(to);
        if (!src || !dst) throw new Error(`no row for ${from} or ${to}`);
        const r = dst.getBoundingClientRect(),
          dataTransfer = new DataTransfer(),
          at = { bubbles: true, cancelable: true, dataTransfer, clientX: r.left + 40, clientY: r.top + y };
        src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer }));
        dst.dispatchEvent(new DragEvent('dragover', at));
        dst.dispatchEvent(new DragEvent('drop', at));
        src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer }));
      },
      [from, to, y] as const,
    );
  };
  // with no order saved yet the newest board comes first, so the expectations follow whatever order this is
  const before = await names(),
    [first = '', middle = '', last = ''] = before;
  // the folders file, where the order is kept: the order of the folder's boards by id
  const saved = () =>
    page.evaluate(async () => {
      const l: unknown = await Fenmyr.folders(),
        order = l && typeof l === 'object' && 'order' in l ? l.order : undefined,
        of = order && typeof order === 'object' && 'of' in order ? order.of : [];
      return JSON.stringify(of);
    });
  // the sidebar lists them in the new order, and the order is in the file
  const sorted = async (order: string[]) => {
    const want = JSON.stringify(order.map(n => ID_OF[n]));
    for (let i = 0; i < 100 && (await saved()) !== want; i++) await page.evaluate(() => window.__t.frames());
    await until(t, o => window.__fenmyr.boardsOf('of').join() === o, order.join());
  };
  await drag(last, first, 3); // onto the top edge: just before it
  await sorted([last, first, middle]);
  const after = await names(),
    kept = await saved();
  await drag(first, middle, 26); // onto the bottom edge: just after it
  await sorted([last, middle, first]);
  const after2 = await names();
  t.checkAll('boardOrder', {
    before: before.length === 3,
    toTop: after.join() === [last, first, middle].join(),
    after: after2.join() === [last, middle, first].join(),
    saved: kept === JSON.stringify([last, first, middle].map(n => ID_OF[n])),
  });
  await page.evaluate(async () => {
    for (const id of ['oa', 'ob', 'oc']) await Fenmyr.remove(id);
    await Fenmyr.saveFolders({ projects: [], folders: [] });
    await window.__fenmyr.refreshBoards();
  });
}

// toolbar popups close on a click anywhere else (shapes, stamps, templates), the zoom and ··· menus too, and Esc closes a menu
export async function popups(t: Smoke) {
  const { page } = t,
    on = (id: string) => page.evaluate(i => window.__t.el(`#${i}`).classList.contains('on'), id),
    menuOpen = () => page.evaluate(() => !!document.getElementById('rowMenu')),
    res: Record<string, boolean> = {};
  for (const [tool, pick] of [
    ['shape', 'shapePick'],
    ['tpl', 'tplPick'],
    ['stamp', 'stampWheel'],
  ] as const) {
    await page.locator(`#tools > [data-add="${tool}"]`).click();
    await until(t, id => window.__t.el(`#${id}`).classList.contains('on'), pick);
    const was = await on(pick);
    await page.mouse.click(700, 420);
    await until(t, id => !window.__t.el(`#${id}`).classList.contains('on'), pick);
    res[tool] = was && !(await on(pick));
  }
  await page.locator('#zoom').click();
  await until(t, () => document.getElementById('rowMenu'));
  await still(page);
  const menu = await menuOpen();
  await page.mouse.click(700, 420);
  await until(t, () => !document.getElementById('rowMenu'));
  const gone = !(await menuOpen());
  await page.locator('#zoom').click();
  await until(t, () => document.getElementById('rowMenu'));
  await page.keyboard.press('Escape');
  await until(t, () => !document.getElementById('rowMenu'));
  t.checkAll('popups', { ...res, zoomMenu: menu && gone, escMenu: !(await menuOpen()) });
}

// at the window edge and over the top-left strip the system cursor comes back (and the app's own cursor steps aside); anywhere else it is the app's own
export async function cursorEdge(t: Smoke) {
  const { page } = t;
  // `edge`: the system's cursor is to come back, and the app's own to step aside
  const at = async (px: number, py: number, edge: boolean) => {
    await page.mouse.move(px + 2, py + 2);
    await page.mouse.move(px, py);
    await until(
      t,
      edge => {
        const body = document.body.classList.contains('cur-edge'),
          hidden = window.__t.el('body > .mcur').classList.contains('hide');
        return !!edge === body && !!edge === hidden;
      },
      edge ? 1 : 0,
    );
    return page.evaluate(() => ({
      edge: document.body.classList.contains('cur-edge'),
      hidden: window.__t.el('body > .mcur').classList.contains('hide'),
    }));
  };
  const corner = await at(4, 4, true),
    strip = await at(150, 20, true),
    board = await at(700, 420, false),
    side = await at(1436, 400, true);
  await page.mouse.move(700, 420);
  t.checkAll('cursorEdge', {
    fancy: await page.evaluate(() => document.body.classList.contains('fancy-cursor')),
    corner: corner.edge && corner.hidden,
    strip: strip.edge && strip.hidden,
    side: side.edge && side.hidden,
    board: !board.edge && !board.hidden,
  });
}

// search and text fields get a clear (x) button; the picker's search stays visible while its grid scrolls
export async function clearButtons(t: Smoke) {
  const { page } = t,
    vis = () => page.evaluate(() => !document.getElementById('clrBtn')?.hidden && !!document.getElementById('clrBtn')),
    pieces = () => page.evaluate(() => window.__t.all('#pkGrid [data-kw]').filter(b => b.offsetParent).length);
  await page.keyboard.press('Escape');
  const before = await page.evaluate(async () => {
    const M = window.__fenmyr,
      n = M.board.cards.length;
    await M.applyMyra({ say: 'ok', screens: [{ name: 'Clear', device: 'iPhone', items: [{ piece: 'Heading' }] }] });
    return n;
  });
  await openPicker(t);
  await page.locator('#pkSearch').click();
  await until(t, () => document.activeElement?.id === 'pkSearch');
  const empty = await vis();
  await page.keyboard.type('box');
  await until(t, () => !window.__t.el('#clrBtn').hidden);
  const shown = await vis(),
    hits = await pieces();
  await page.locator('#clrBtn').click();
  await until(t, n => window.__t.all('#pkGrid [data-kw]').filter(b => b.offsetParent).length > Number(n), hits);
  const value = await page.evaluate(() => window.__t.input('#pkSearch').value),
    focus = await page.evaluate(() => document.activeElement?.id === 'pkSearch'),
    after = await pieces();
  const sticky = await page.evaluate(async () => {
    const T = window.__t,
      grid = T.el('#pkGrid'),
      top = T.el('#pkSearch').getBoundingClientRect().top;
    grid.scrollTop = 400;
    await T.frames();
    const res = {
      scrolled: grid.scrollTop > 100,
      still: Math.abs(T.el('#pkSearch').getBoundingClientRect().top - top) < 1,
    };
    grid.scrollTop = 0;
    return res;
  });
  await page.keyboard.press('Escape');
  await page.evaluate(n => {
    const M = window.__fenmyr;
    M.board.cards.length = n;
    M.selectOnly([]);
    M.renderAll();
  }, before);
  await page.locator('#mcInput').evaluate(el => {
    el.closest('.m-chat')?.classList.add('on');
  });
  await page.mouse.move(5, 400);
  await page.keyboard.press('Escape');
  t.checkAll('clearBtn', {
    hiddenWhenEmpty: !empty,
    showsWithText: shown,
    clears: value === '' && focus && after > hits,
    sticky: sticky.scrolled && sticky.still,
  });
}

// the height grips: the pointer shows the system's resize cursor over them, and the bar swells into a peak on hover
export async function heightGrips(t: Smoke) {
  const { page } = t;
  // her open chat, and she when perched in its header, sit over the right of the board, where the card's resize
  // corner can be; earlier checks close the chat by its class alone, which leaves her perched
  await page.evaluate(() => {
    if (window.__t.el('#myra').classList.contains('chat')) window.__t.click('#mcClose');
    if (window.__fenmyr.perched()) window.__fenmyr.perchGoo(false);
    // an empty Unsorted is shorter than its least height, which is what the first drag below is about
    window.__fenmyr.board.tray.length = 0;
    window.__fenmyr.renderTray();
  });
  await landedHome(t);
  await still(page);
  const g = await page.locator('.rz-grip').first().boundingBox(),
    h = () =>
      page.evaluate(() => {
        const p = document.querySelector('.rz-grip path');
        return p instanceof SVGGraphicsElement ? p.getBBox().height : 0;
      }),
    cursorClass = (c: string) => page.evaluate(c => window.__t.el('body > .mcur').classList.contains(c), c);
  if (!g) throw new Error('no height grip');
  const rest = await h();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  // still() watches boxes, not an SVG path's shape, so it can end before the late (--lag) peak starts: wait for the shape
  await page
    .waitForFunction(
      rest => {
        const p = document.querySelector('.rz-grip path');
        return p instanceof SVGGraphicsElement && p.getBBox().height > rest + 5;
      },
      rest,
      { timeout: 3000 },
    )
    .catch(() => {});
  const hot = await h(),
    own = await cursorClass('rsz');
  await page.mouse.move(5, 400);
  await still(page);
  // The panel reads its height back at once, to see whether the height asked for fits, and a change started late
  // (tools/run-tests.ts --lag) would answer with the old height, so the drag would stay where it was.
  if (process.env.FENMYR_MOTION_DELAY)
    await page.addStyleTag({ content: '#boards, #layers, #trayList { transition-delay: 0s !important; }' });
  const grip = page.locator('.rz-grip[data-panel="tray"]'),
    drag = async (dy: number, steps: number) => {
      const b = await grip.boundingBox();
      if (!b) throw new Error('no Unsorted grip');
      await page.mouse.move(b.x + b.width / 2, b.y + 6);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + 6 + dy, { steps });
      await still(page);
      return b;
    };
  // an empty Unsorted is shorter than its least height, so the first drag sizes it and the next one is followed
  await drag(120, 6);
  await page.mouse.up();
  const sized = await page.evaluate(() => window.__t.el('#tray').classList.contains('sized')),
    d0 = await drag(30, 5),
    d1 = await grip.boundingBox();
  await page.mouse.up();
  await drag(760, 12);
  await page.mouse.up();
  const trayIn = await page.evaluate(() => {
    const b = window.__t.el('#tray').getBoundingClientRect();
    return b.height >= 140 && b.bottom <= innerHeight;
  });
  await grip.dblclick(); // (double-click gives the height back to automatic)
  await page.mouse.move(5, 400);
  await still(page);
  // the card resize corner, shown on its own: the pointer turns into a diagonal resize cursor over it
  // over the bare board at 700, 420, wherever the last selection left it
  const was = await page.evaluate(() => {
    const rh = window.__t.el('#rh'),
      was = rh.getAttribute('style'),
      { x, y, z } = window.__fenmyr.view,
      s = window.__t.el('#stage').getBoundingClientRect();
    rh.style.cssText += `;display:block;z-index:2147480000;left:${(700 - s.left - x) / z}px;top:${(420 - s.top - y) / z}px`;
    return was;
  });
  const rb = await page.evaluate(() => {
    const b = window.__t.el('#rh').getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await page.mouse.move(rb.x - 3, rb.y - 3);
  await page.mouse.move(rb.x, rb.y);
  await page.mouse.move(rb.x + 1, rb.y);
  await until(t, () => {
    const c = window.__t.el('body > .mcur');
    return c.classList.contains('rsz') && c.style.getPropertyValue('--rz') === '-45deg';
  });
  const cornerCursor = await page.evaluate(() => {
    const c = window.__t.el('body > .mcur');
    return c.classList.contains('rsz') && c.style.getPropertyValue('--rz') === '-45deg';
  });
  await page.evaluate(was => {
    const rh = window.__t.el('#rh');
    if (was === null) rh.removeAttribute('style');
    else rh.setAttribute('style', was);
  }, was);
  await page.mouse.move(5, 400);
  // the same for the way back: still() can end before a late (--lag) return to rest has finished
  await page
    .waitForFunction(
      rest => {
        const p = document.querySelector('.rz-grip path');
        return p instanceof SVGGraphicsElement && Math.abs(p.getBBox().height - rest) < 0.5;
      },
      rest,
      { timeout: 3000 },
    )
    .catch(() => {});
  t.checkAll('grip', {
    cursor: own,
    cornerCursor,
    peaks: hot > rest + 5,
    settles: Math.abs((await h()) - rest) < 0.5,
    follows: !!d1 && Math.abs(d1.y - d0.y - 30) < 3,
    sized,
    unsortedStays: trayIn,
  });
}

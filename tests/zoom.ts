// Zoom: Ctrl + mouse wheel moves one even step per notch, a touchpad pinch stays smooth, Ctrl+0 resets to 100%,
// and the percentage opens the zoom menu (the quick sizes, then in, out, 100%, fit) with Ctrl shortcuts.
//   node tests/zoom.ts

import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { nearestEmptySpot } from '../src/web/canvas/emptySpot.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { collectPolicyViolations, HEADLESS, TEST_RUN } from './support/launch.ts';
import { noOllama } from './support/noOllama.ts';
import { NO_REAL_CLAUDE } from './support/noRealClaude.ts';
import { still } from './support/settled.ts';

const size = { w: 100, h: 100 },
  centre = { x: 0, y: 0 };
assert.deepStrictEqual(nearestEmptySpot(size, centre, []), { x: -50, y: -50 });
const block = { x: -100, y: -100, w: 200, h: 200 };
assert.deepStrictEqual(nearestEmptySpot(size, { x: 20, y: 0 }, [block]), { x: 160, y: -50 });
assert.deepStrictEqual(nearestEmptySpot(size, { x: 0, y: 90 }, [block]), { x: -50, y: 160 });

(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-zoom-'));
  noOllama(data);
  const app = await electron.launch({
    args: [path.join(import.meta.dirname, '..'), '--no-sandbox', TEST_RUN, ...HEADLESS],
    env: { ...process.env, ...NO_REAL_CLAUDE, XDG_DATA_HOME: data, HOME: data },
  });
  const page = await app.firstWindow(),
    errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  collectPolicyViolations(page, errors);

  // Reads until the value is `want` and gives back the last read, so a check below names what it was instead.
  const reads = <T>(read: () => Promise<T>, want: T): Promise<T> =>
    eventually(read, want, { timeout: 5000 }).catch(() => read());
  const pct = () => page.evaluate(() => document.getElementById('zoom')?.textContent ?? '');
  const pctReads = (want: string) => reads(pct, want);
  // No motion, the board no longer marked as moving (300 ms after the last change of view, 520 after a fit's slide) and
  // the slide's transition taken off the board, so the next change of view lands at once.
  const viewAtRest = async () => {
    await page.waitForFunction(
      () =>
        !document.getElementById('stage')?.classList.contains('moving') &&
        !document.getElementById('world')?.style.transition,
    );
    await still(page);
  };

  // first run: setup opens, and Skip setup closes it, adds the demo project and opens Start here, fitted
  await page.getByText('Skip setup').click();
  await page.waitForFunction(() => {
    const open = window.__fenmyr?.curBoard();
    return !!open && open.name === 'Start here' && window.__fenmyr.demoProjectId() !== null;
  });
  await viewAtRest();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+0');
  await viewAtRest();
  const reset = await pctReads('100%');
  // the wheel pans up and down; Shift + wheel pans sideways
  const pan = await (async () => {
    const at = () =>
      page.evaluate((): [number, number] => {
        const w = document.getElementById('world'),
          m = new DOMMatrix(w ? getComputedStyle(w).transform : 'none');
        return [Math.round(m.e), Math.round(m.f)];
      });
    await page.mouse.move(700, 400);
    const p0 = await at();
    await page.mouse.wheel(0, 100);
    const p1 = await reads<[number, number]>(at, [p0[0], p0[1] - 100]);
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, 100);
    const p2 = await reads<[number, number]>(at, [p1[0] - 100, p1[1]]);
    await page.keyboard.up('Shift');
    return { wheel: [p1[0] - p0[0], p1[1] - p0[1]], shift: [p2[0] - p1[0], p2[1] - p1[1]] };
  })();
  await viewAtRest();
  // a mouse wheel: Ctrl held, one notch at a time (Chromium on Linux reports ~120px per notch)
  const NOTCHES = [-120, -120, -120, 120, 120, 120, 120],
    LADDER = ['110%', '125%', '150%', '125%', '110%', '100%', '90%'];
  await page.mouse.move(700, 400);
  await page.keyboard.down('Control');
  const steps: string[] = [];
  for (const [i, dy] of NOTCHES.entries()) {
    await page.mouse.wheel(0, dy);
    steps.push(await pctReads(LADDER[i] ?? ''));
  }
  await page.keyboard.up('Control');
  // A high-resolution wheel: small events that add up to one notch, 45 px. A notch counts only the events that come within
  // 250 ms of each other, and three sent one by one from here could be that far apart on a loaded runner, so the page
  // sends them at once. Ctrl is held on the real keyboard, as a person holds it, which is what tells them from a pinch.
  await page.keyboard.press('Control+0');
  await viewAtRest();
  await page.keyboard.down('Control');
  await page.evaluate(() => {
    const under = document.elementFromPoint(700, 400);
    if (!under || !document.getElementById('stage')?.contains(under))
      throw new Error('the board is not under 700, 400');
    for (let i = 0; i < 3; i++)
      under.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -15,
          deltaMode: WheelEvent.DOM_DELTA_PIXEL,
          ctrlKey: true,
          clientX: 700,
          clientY: 400,
          bubbles: true,
          cancelable: true,
        }),
      );
  });
  const hires = await pctReads('110%');
  await page.keyboard.up('Control');
  // a touchpad pinch: ctrl + wheel without Ctrl held, small deltas
  await page.keyboard.press('Control+0');
  await viewAtRest();
  await page.evaluate(() => {
    const s = document.getElementById('stage');
    for (let i = 0; i < 3; i++)
      s?.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -4,
          ctrlKey: true,
          clientX: 700,
          clientY: 400,
          bubbles: true,
          cancelable: true,
        }),
      );
  });
  const pinch = await pctReads('113%');
  // a big pinch flick can't jump: at most 5% per event (113% × e^0.05 ≈ 119%)
  await page.evaluate(() => {
    document.getElementById('stage')?.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -300,
        ctrlKey: true,
        clientX: 700,
        clientY: 400,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  const flick = await pctReads('119%');
  await viewAtRest();
  // the percentage opens the zoom menu; "Zoom to 100%" goes back
  await page.click('#zoom');
  await page.locator('#rowMenu button', { hasText: 'Zoom to 100%' }).waitFor();
  await still(page);
  // a separator reads as '-', so the groups' order and the line between them are both in what is compared
  const menu = await page.evaluate(() =>
    [...document.querySelectorAll('#rowMenu > *')].map(b =>
      b.getAttribute('role') === 'separator' ? '-' : (b.textContent ?? '').replace(/\s+/g, ' ').trim(),
    ),
  );
  await page.locator('#rowMenu button', { hasText: 'Zoom to 100%' }).click();
  await viewAtRest();
  const click = await pctReads('100%');
  // Ctrl + = steps along the same ladder as the wheel
  await page.keyboard.press('Control+=');
  await viewAtRest();
  const plus = await pctReads('110%');
  // a fit that ends zoomed in must not overshoot when the board swaps to real zoom as it settles
  const fitId = await page.evaluate(() => {
    const H = window.__fenmyr,
      id = H.newNote();
    H.selectOnly([]);
    Object.assign(H.view, { z: 0.5 });
    H.applyView();
    return id;
  });
  await viewAtRest();
  const fitPeak = await page.evaluate(async id => {
    const H = window.__fenmyr,
      c = H.board.cards.find(k => k.id === id);
    if (!c) throw new Error('no new note');
    const el = document.querySelector(`.card[data-id="${c.id}"]`),
      stage = document.getElementById('stage'),
      world = document.getElementById('world'),
      widths: number[] = [];
    // every frame from the fit until the board is at rest, and two after it, so the width it settles at is the last
    await new Promise<void>(done => {
      const end = performance.now() + 5000;
      let after = 0;
      const tick = () => {
        widths.push(el?.getBoundingClientRect().width ?? 0);
        const rest = !stage?.classList.contains('moving') && !world?.style.transition;
        after = rest ? after + 1 : 0;
        if (after > 2 || performance.now() > end) done();
        else requestAnimationFrame(tick);
      };
      H.fit([c], 20);
      requestAnimationFrame(tick);
    });
    return { peak: Math.max(...widths), end: widths.at(-1) ?? 0, z: H.view.z };
  }, fitId);
  // words stay exactly where they are when the board settles after a zoom
  const noteId = await page.evaluate(() => {
    const H = window.__fenmyr;
    const id = H.newNote(),
      c = H.board.cards.find(k => k.id === id);
    if (!c) throw new Error('no new note');
    if (c.type === 'note') c.body = 'The quick brown fox\nsecond line of words';
    c.r = 0;
    H.renderCard(c);
    H.selectOnly([]);
    return id;
  });
  await viewAtRest();
  // where the note's words are; given a zoom, it zooms there first and reads them straight after, while the board is
  // still marked as moving
  const words = (z?: number) =>
    page.evaluate(
      ({ id, z }) => {
        const H = window.__fenmyr,
          c = H.board.cards.find(k => k.id === id);
        if (!c) throw new Error('no new note');
        if (z !== undefined) {
          Object.assign(H.view, { z, x: 300 - c.x * z, y: 100 - c.y * z });
          H.applyView();
        }
        const body = document.querySelector(`.card[data-id="${id}"] .card-content`),
          range = document.createRange();
        if (body) range.selectNodeContents(body);
        const { top, left } = range.getBoundingClientRect();
        return { top, left };
      },
      { id: noteId, z },
    );
  const shifts: number[] = [];
  for (const z of [1.25, 2, 3]) {
    const moving = await words(z);
    await viewAtRest();
    const settled = await words();
    shifts.push(Math.max(Math.abs(settled.top - moving.top), Math.abs(settled.left - moving.left)));
  }
  const textShift = {
    px: Math.max(...shifts),
    realZoom: await page.evaluate(() => document.getElementById('world')?.style.zoom),
  };
  // Templates land in the nearest empty space around the middle of the view, and the view moves only if they'd be off screen.
  const template = {
    id: 'T',
    name: 'T',
    mode: 'add',
    cards: [{ id: 'a', type: 'note', x: 500, y: 700, w: 200, h: 120, color: 'white', text: 'x', r: 0 }],
    links: [],
  };
  // what placing did, read once the view and the new cards are at rest
  const measure = async (place: () => Promise<unknown>) => {
    const before = await page.evaluate(() => ({
      ids: window.__fenmyr.board.cards.map(c => c.id),
      from: { ...window.__fenmyr.view },
    }));
    await place();
    await viewAtRest();
    return page.evaluate(({ ids, from }) => {
      const H = window.__fenmyr,
        was = new Set(ids),
        made = H.board.cards.filter(c => !was.has(c.id)),
        others = H.board.cards.filter(c => was.has(c.id)),
        overlaps = made.some(m =>
          others.some(o => o.x < m.x + m.w && m.x < o.x + o.w && o.y < m.y + m.h && m.y < o.y + o.h),
        ),
        stage = document.getElementById('stage')?.getBoundingClientRect() ?? new DOMRect(),
        rects = made.map(
          c => document.querySelector(`.card[data-id="${c.id}"]`)?.getBoundingClientRect() ?? new DOMRect(),
        ),
        onScreen = rects.every(
          r => r.left >= stage.left && r.right <= stage.right && r.top >= stage.top && r.bottom <= stage.bottom,
        ),
        viewMoved = from.x !== H.view.x || from.y !== H.view.y || from.z !== H.view.z;
      return { count: made.length, overlaps, onScreen, viewMoved, zoomedIn: H.view.z > from.z, x: made[0]?.x };
    }, before);
  };
  const setView = async (view: { x: number; y: number; z: number }) => {
    await page.evaluate(view => {
      Object.assign(window.__fenmyr.view, view);
      window.__fenmyr.applyView();
    }, view);
    await viewAtRest();
  };
  // Plenty of room: an empty board's worth of space in view, so nothing moves.
  await page.evaluate(() => {
    const H = window.__fenmyr;
    for (const c of H.board.cards) c.x -= 9000;
    H.renderAll();
  });
  await setView({ x: 0, y: 0, z: 0.5 });
  const room = await measure(() => page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), template));
  // The same through the built-in templates, which are placed by different code.
  const builtIn = await measure(async () => {
    await page.locator('#tools [data-add="tpl"]').dispatchEvent('click');
    await page.locator('#tplPick.on [data-tpl="kanban"]').dispatchEvent('click');
  });
  // Something huge fills the view: the template has to go off screen, so the view follows without zooming in.
  await page.evaluate(() => {
    const H = window.__fenmyr;
    const wallId = H.newNote(),
      wall = H.board.cards.find(k => k.id === wallId);
    if (!wall) throw new Error('no new note');
    Object.assign(wall, { x: -4000, y: -4000, w: 8000, h: 8000 });
    H.renderCard(wall);
    H.selectOnly([]);
  });
  await setView({ x: 0, y: 0, z: 0.8 });
  const follow = await measure(() => page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), template));
  const placed = { room, builtIn, follow };

  const r = { reset, pan, steps, hires, pinch, flick, menu, click, plus, fitPeak, textShift, placed, errors };
  await page.screenshot({ path: path.join(data, 'zoom.png'), clip: { x: 250, y: 800, width: 900, height: 100 } });
  console.log(JSON.stringify(r), '\n  toolbar:', path.join(data, 'zoom.png'));
  await app.close();

  const c = checks();
  await c.check('Ctrl+0 resets to 100%', () => assert.strictEqual(reset, '100%'));
  await c.check('the wheel pans up and down, Shift + wheel sideways', () =>
    assert.deepStrictEqual(pan, { wheel: [0, -100], shift: [-100, 0] }),
  );
  await c.check('steps: each Ctrl + wheel notch moves one step along the ladder', () =>
    assert.deepStrictEqual(steps, LADDER),
  );
  await c.check('hires: small Ctrl + wheel events add up to one notch', () => assert.strictEqual(hires, '110%'));
  await c.check('a touchpad pinch zooms smoothly', () => assert.strictEqual(pinch, '113%'));
  await c.check('a big pinch flick zooms at most 5% per event', () => assert.strictEqual(flick, '119%'));
  await c.check('the zoom menu lists the quick sizes, then in, out, 100% and fit, with Ctrl shortcuts', () => {
    assert.deepStrictEqual(
      menu.map(item => item.replace(/ (Ctrl|Shift)\S*$| ✓$/, '')),
      ['50%', '100%', '200%', '-', 'Zoom in', 'Zoom out', 'Zoom to 100%', 'Zoom to fit'],
    );
    assert.ok(menu.includes('Zoom in Ctrl++'), 'Zoom in names Ctrl++');
    assert.ok(menu.includes('Zoom to 100% Ctrl+0'), 'Zoom to 100% names Ctrl+0');
    assert.ok(!menu.join().includes('⌘'), 'no ⌘ on Linux');
  });
  await c.check('Zoom to 100% in the menu goes back to 100%', () => assert.strictEqual(click, '100%'));
  await c.check('Ctrl + = steps along the same ladder', () => assert.strictEqual(plus, '110%'));
  await c.check('a fit that ends zoomed in does not overshoot', () => {
    assert.ok(fitPeak.z > 1.02, `the fit ends zoomed in (${fitPeak.z})`);
    assert.ok(fitPeak.peak < fitPeak.end * 1.02, `peak ${fitPeak.peak} against ${fitPeak.end} at the end`);
  });
  await c.check('words stay where they are when the board settles after a zoom', () => {
    assert.ok(textShift.px < 0.01, `the words moved ${textShift.px} px`);
    assert.strictEqual(textShift.realZoom, '');
  });
  await c.check('a template with room lands in view and the view stays', () =>
    assert.deepStrictEqual(
      { count: room.count, overlaps: room.overlaps, onScreen: room.onScreen, viewMoved: room.viewMoved },
      { count: 1, overlaps: false, onScreen: true, viewMoved: false },
    ),
  );
  await c.check('a built-in template lands without overlapping', () => {
    assert.ok(builtIn.count > 1, `${builtIn.count} cards placed`);
    assert.ok(!builtIn.overlaps, 'it overlaps a card');
  });
  await c.check('a template with no room in view moves the view to it without zooming in', () =>
    assert.deepStrictEqual(
      {
        count: follow.count,
        overlaps: follow.overlaps,
        onScreen: follow.onScreen,
        viewMoved: follow.viewMoved,
        zoomedIn: follow.zoomedIn,
      },
      { count: 1, overlaps: false, onScreen: true, viewMoved: true, zoomedIn: false },
    ),
  );
  await c.check('no page errors', () => assert.deepStrictEqual(errors, []));
  c.done();
  console.log('ZOOM OK');
})().catch(e => {
  console.error(e);
  process.exit(1);
});

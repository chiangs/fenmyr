// The selection bar in the real app. First what it did before it floated: the typing state and F10, the crop bar, the
// size fields following a drag, and the phone strip. Then where it floats, for a selection and a connector, and that it steps aside
// during a drag, resize, pan or zoom.
import assert from 'node:assert';
import { type Edges, near, openBar } from './support/bar.ts';
import { still } from './support/settled.ts';

const {
  l,
  page,
  frames,
  view,
  select,
  selectWire,
  barUp,
  cardOf,
  focused,
  shape: shapeNow,
  check,
  done,
} = await openBar();
const shape = async (id = '') => {
  await still(page);
  return shapeNow(id);
};
const barText = () =>
  page.evaluate(() => [...document.querySelectorAll('#selbar.on > .sb-row > *')].map(e => e.textContent?.trim() ?? ''));

await view(300, 300);
const body = page.locator('#cards [data-id="note"] .note-body');
await body.click();
await barUp();
await still(page);
await body.dblclick();
await page.waitForFunction(() => window.__fenmyr.editing === 'note');
await page.waitForFunction(() => document.querySelector('#selbar.typing [data-fmt="bullets"]')?.checkVisibility());
await page.keyboard.press('F10');
assert.strictEqual(await focused(), 'bar:bold', 'while a note is typed in, F10 moves to the bar, on Bold');
await page.keyboard.press('Escape');
assert.strictEqual(await focused(), 'note', 'and Escape goes back to the note');
assert.strictEqual(await page.evaluate(() => window.__fenmyr.editing), 'note', 'still typed in');
await page.keyboard.press('Escape');
await frames();

await select(['pic']);
const picBefore = await cardOf('pic');
await page.click('#selbar [data-sb="crop"]');
await page.waitForSelector('#selbar [data-crop="done"]');
assert.deepStrictEqual(await barText(), ['Crop', 'Cancel', 'Reset', 'Done'], 'cropping, the bar is the crop bar');
await page.click('#selbar [data-crop="cancel"]');
await page.waitForSelector('#selbar [data-sb="crop"]');
assert.deepStrictEqual(await cardOf('pic'), picBefore, 'Cancel leaves the picture as it was');

await view(-300, 300);
await select(['wf']);
const xField = () => page.evaluate(() => document.querySelector<HTMLInputElement>('#selbar [data-size="x"]')?.value);
assert.strictEqual(await xField(), '800', "a wireframe box fills the bar's Size and place");
const wf = await page.locator('#cards [data-id="wf"]').boundingBox();
assert.ok(wf, 'the box is on screen');
await page.mouse.move(wf.x + wf.width / 2, wf.y + wf.height / 2);
await page.mouse.down();
await page.mouse.move(wf.x + wf.width / 2 + 60, wf.y + wf.height / 2, { steps: 6 });
await page.mouse.up();
await frames();
const moved = await cardOf('wf');
assert.ok(moved && moved.x !== 800, 'the box moved');
assert.strictEqual(await xField(), String(Math.round(moved.x)), 'and its X follows the drag');
await page.keyboard.press('Escape');
await frames();

// The bar's top and opacity on every frame from now until it is read, so a jump or a snap shows between two frames.
const watchBar = () =>
  page.evaluateHandle(() => {
    const bar = document.getElementById('selbar'),
      seen: { shown: boolean; top: number; opacity: number }[] = [],
      // each opacity transition that starts, and whether the bar was stepping aside: a fade shorter than a frame on a
      // busy machine shows no sample between 1 and 0, but its transition still starts
      fades: ('out' | 'in')[] = [];
    let live = true;
    bar?.addEventListener('transitionrun', e => {
      if (live && e.target === bar && e.propertyName === 'opacity')
        fades.push(bar.classList.contains('paused') ? 'out' : 'in');
    });
    const frame = () => {
      if (!live || !bar) return;
      seen.push({
        shown: bar.checkVisibility(),
        top: bar.getBoundingClientRect().top,
        opacity: Number(getComputedStyle(bar).opacity),
      });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    return {
      seen,
      fades,
      stop: () => {
        live = false;
      },
    };
  });
const stopWatching = (h: Awaited<ReturnType<typeof watchBar>>) =>
  h.evaluate(w => {
    w.stop();
    return w.seen;
  });
// frames of the bar to read after the button is let go, enough to see it move if it were going to
const FRAMES_AFTER = 10;
const barGone = () =>
  page.waitForFunction(() => !document.getElementById('selbar')?.checkVisibility({ opacityProperty: true }));

const top = (s: { card: Edges | null; dot: Edges | null }) => Math.min(s.card?.t ?? NaN, s.dot?.t ?? Infinity);
// 12 px over the selection, or over its turn dot when it has one
const above = async (id: string) => {
  await barUp();
  const s = await shape(id);
  assert.ok(!s.inDock && s.tools, 'the bar is not in the bottom bar, and the tools stay');
  assert.ok(s.shown, 'the bar is up');
  near(s.bar?.b, top(s) - 12, 'its bottom');
  assert.ok(s.bar && s.card && s.bar.l < s.card.r && s.bar.r > s.card.l, 'it is over the selection');
};
// the title's bar takes two rows, which need more room above it than one
for (const [id, y] of [
  ['title', 460],
  ['note', 400],
] as const)
  await check(`a ${id}'s bar floats above it`, async () => {
    await view(500, y);
    await select([id]);
    await above(id);
  });
await check('near the top of the view the bar flips below', async () => {
  await view(500, (await shape()).header + 30);
  await select(['note']);
  const s = await shape('note');
  near(s.bar?.t, (s.card?.b ?? NaN) + 12, 'its top');
});
await check('a selection taller than the view keeps the bar at the top', async () => {
  await view(-1000, 0);
  await select(['tall']);
  const s = await shape('tall');
  near(s.bar?.t, s.header + 12, 'its top');
});
await check('the bar stays clear of the side widgets', async () => {
  await view(100, 400);
  await select(['note']);
  const s = await shape('note');
  near(s.bar?.l, s.leftWidgets + 12, 'its left');
  near(s.bar?.b, top(s) - 12, 'its bottom');
});

const steps = { steps: 8 };
const gestures: [string, (x: number, y: number) => Promise<void>, () => Promise<void>][] = [
  [
    'drag',
    async (x, y) => {
      await page.mouse.move(x + 60, y + 50);
      await page.mouse.down();
      await page.mouse.move(x + 140, y + 110, steps);
    },
    () => page.mouse.up(),
  ],
  [
    'resize',
    async () => {
      const rh = await page.locator('#rh').boundingBox();
      assert.ok(rh, 'the resize corner is up');
      await page.mouse.move(rh.x + rh.width / 2, rh.y + rh.height / 2);
      await page.mouse.down();
      await page.mouse.move(rh.x + 60, rh.y + 40, steps);
    },
    () => page.mouse.up(),
  ],
  [
    'pan',
    async () => {
      await page.keyboard.down('Space');
      await page.mouse.move(800, 700);
      await page.mouse.down();
      await page.mouse.move(740, 660, steps);
    },
    async () => {
      await page.mouse.up();
      await page.keyboard.up('Space');
    },
  ],
  [
    'zoom',
    async () => {
      await page.mouse.move(800, 700);
      await page.keyboard.down('Control');
      // a notch keeps the view moving for 300 ms, and a delayed fade can take longer than that to begin, so the
      // notches go on, one way and back, until the bar has faded out
      for (let notch = 0; notch < 60; notch++) {
        await page.mouse.wheel(0, notch % 2 ? 120 : -120);
        await frames();
        if (!(await page.evaluate(() => document.getElementById('selbar')?.checkVisibility({ opacityProperty: true }))))
          break;
      }
    },
    () => page.keyboard.up('Control'),
  ],
];
for (const [name, start, end] of gestures)
  await check(`the bar fades out for a ${name} and back in over the note`, async () => {
    await view(500, 400);
    await select(['note']);
    await barUp();
    await still(page);
    const watch = await watchBar();
    await start(500, 400);
    await barGone();
    await end();
    await still(page);
    await barUp();
    const fades = await watch.evaluate(w => w.fades),
      seen = (await stopWatching(watch)).map(s => s.opacity).join(' ');
    assert.deepStrictEqual(fades, ['out', 'in'], `it fades out, not snaps, and fades back in: ${seen}`);
    await above('note');
  });

await check('pressing a note, its bar stays where it came up when the button is let go', async () => {
  await view(500, 400);
  await select([]);
  const { card } = await shape('note');
  assert.ok(card, 'the note is on screen');
  const watch = await watchBar();
  await page.mouse.move((card.l + card.r) / 2, (card.t + card.b) / 2);
  await page.mouse.down();
  await barUp();
  await still(page);
  const released = await watch.evaluate(w => w.seen.length);
  await page.mouse.up();
  await still(page);
  // How many frames the page paints after the release depends on how fast it paints: the card's knob fades for 150 ms,
  // a dozen frames or a few, and one stalled frame ends the wait for it early. So the test waits for the frames it
  // reads, not for the time they take.
  await page.waitForFunction(([w, from, n]) => w.seen.slice(from).filter(s => s.shown).length >= n, [
    watch,
    released,
    FRAMES_AFTER,
  ] as const);
  const seen = await stopWatching(watch),
    held = seen.slice(0, released).filter(s => s.shown),
    tops = seen.filter(s => s.shown).map(s => s.top);
  assert.ok(held.length > 0, 'the bar came up while the button was down');
  assert.deepStrictEqual([...new Set(tops.map(Math.round))].length, 1, `it moved: ${[...new Set(tops)].join(' ')}`);
  await above('note');
});
await check('starting to type in a note does not move its bar', async () => {
  await view(500, 400);
  await select(['note']);
  const before = (await shape('note')).bar?.t ?? NaN;
  await page.locator('#cards [data-id="note"] .note-body').dblclick();
  await page.waitForFunction(() => window.__fenmyr.editing === 'note');
  await frames();
  const during = (await shape('note')).bar?.t;
  await page.keyboard.press('Escape');
  await frames();
  near(during, before, 'its top');
});

const middle = (id: string) =>
  page.evaluate(id => {
    const r = document.querySelector(`.w-hit[data-wire="${id}"]`)?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }, id);
await check('a level connector has its bar above its middle', async () => {
  await view(400, -300);
  await selectWire('h');
  const s = await shape(),
    m = await middle('h');
  near(s.bar?.b, (m?.y ?? NaN) - 12, 'its bottom');
  near(((s.bar?.l ?? 0) + (s.bar?.r ?? 0)) / 2, m?.x ?? NaN, 'its middle');
});
await check('an upright connector has its bar beside its middle', async () => {
  // with the room left of the connector for the whole bar, Kind and Words and all
  await view(100, -300);
  await selectWire('v');
  const s = await shape(),
    m = await middle('v');
  near(s.bar?.r, (m?.x ?? NaN) - 12, 'its right');
  near(((s.bar?.t ?? 0) + (s.bar?.b ?? 0)) / 2, m?.y ?? NaN, 'its middle');
});
await check('an upright connector by the left widgets has its bar on its other side', async () => {
  await view(-560, -300);
  await selectWire('v');
  const s = await shape(),
    m = await middle('v');
  near(s.bar?.l, (m?.x ?? NaN) + 12, 'its left');
});
await page.keyboard.press('Escape');

await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(600, 900));
await page.waitForFunction(() => innerWidth === 600 && innerHeight === 900);
await still(page);
await view(100, 300);
await select(['note']);
await still(page);
const strip = await page.evaluate(() => {
  const bar = document.getElementById('selbar')?.getBoundingClientRect(),
    hub = document.getElementById('hub');
  return {
    phone: document.body.classList.contains('phone'),
    centred: Math.abs((bar?.left ?? 0) - (innerWidth - (bar?.right ?? 0))) <= 1,
    bottom: Math.round(innerHeight - (bar?.bottom ?? 0)),
    hub: !!hub?.checkVisibility(),
  };
});
assert.deepStrictEqual(
  strip,
  { phone: true, centred: true, bottom: 10, hub: false },
  'on a phone the bar is a strip at the bottom, in place of the hub',
);
await check('on a phone the strip stays through a drag', async () => {
  const note = await page.locator('#cards [data-id="note"]').boundingBox(),
    x0 = (await cardOf('note'))?.x;
  assert.ok(note, 'the note is on screen');
  await page.mouse.move(note.x + 30, note.y + 30);
  await page.mouse.down();
  await page.mouse.move(note.x + 80, note.y + 60, steps);
  assert.notStrictEqual((await cardOf('note'))?.x, x0, 'the note is moving');
  assert.ok((await shape()).shown, 'the strip is still up');
});
await select([]);
assert.ok(
  await page.evaluate(() => document.getElementById('hub')?.checkVisibility()),
  'deselecting brings the hub back',
);
await done('CONTEXT BAR OK');

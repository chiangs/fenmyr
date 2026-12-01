// Drawing and find in the real app. First what they did in the bottom bar: the pens, a stroke, a size, Done and
// Escape; Ctrl+F through Myra's box, stepping through matches, closing, and a draft in her box; drawing on a phone.
// Then that drawing sits 12 px left of the tools, level with them, find 12 px over the bottom bar in its middle, and
// the tools and the bottom bar stay as they were.
import assert from 'node:assert';
import { type Edges, near, openBar } from './support/bar.ts';
import { still } from './support/settled.ts';

const { l, page, frames, view, select, shape, check, done } = await openBar();
const CHANGES_AT_ONCE = '#myra.chat #mChat, #myra.chat #mChat *';
if (process.env.FENMYR_MOTION_DELAY)
  await page.addStyleTag({ content: `${CHANGES_AT_ONCE} { transition-delay: 0s !important; }` });
const seen = (sel: string) => page.evaluate(sel => !!document.querySelector(sel)?.checkVisibility(), sel);
const text = (sel: string) => page.evaluate(sel => document.querySelector(sel)?.textContent?.trim() ?? '', sel);
const inks = () => page.evaluate(() => window.__fenmyr.curBoard()?.cards.filter(c => c.type === 'drawing').length ?? 0);
const pointerOn = () => seen('#tools [data-add="pointer"].on');

await view(-3000, 0);
await page.keyboard.press('p');
await frames();
assert.ok(await seen('#drawbar'), 'P puts up the drawing bar');
assert.ok(await seen('#drawbar [data-pen="pen"].on'), 'with the pen in hand');
assert.ok(!(await pointerOn()), 'and the Select tool goes out');
await page.click('#drawbar [data-pen="marker"]');
assert.ok(await seen('#drawbar [data-pen="marker"].on'), 'a click picks the marker');
const before = await inks();
await page.mouse.move(600, 400);
await page.mouse.down();
await page.mouse.move(760, 460, { steps: 10 });
await page.mouse.up();
assert.strictEqual(await inks(), before + 1, 'a stroke on the board leaves a drawing');
const size = Number(await text('#dbsVal'));
await page.keyboard.press(']');
assert.ok(Number(await text('#dbsVal')) > size, '] makes the pen bigger');
await page.focus('#dbsInput');
await page.keyboard.press('End');
assert.strictEqual(
  Number(await text('#dbsVal')),
  40,
  'End on the size slider takes the marker to the top of its range',
);
await page.keyboard.press('Home');
assert.strictEqual(Number(await text('#dbsVal')), 2, 'and Home to the bottom');
await page.click('#drawbar [data-db="done"]');
await frames();
assert.ok(!(await seen('#drawbar')), 'Done takes the drawing bar down');
assert.ok(await pointerOn(), 'and the Select tool lights again');
await page.keyboard.press('p');
await page.focus('#dbsInput');
await page.keyboard.press('p');
await frames();
assert.ok(
  !(await seen('#drawbar')),
  'P stops drawing with the size slider in focus, as it does anywhere but a text box',
);
await page.keyboard.press('p');
await page.keyboard.press('Escape');
await frames();
assert.ok(!(await seen('#drawbar')), 'Escape stops drawing too');

const findState = () =>
  page.evaluate(() => ({
    shown: !!document.getElementById('findBar')?.checkVisibility(),
    count: document.getElementById('fbCount')?.textContent ?? '',
    focus: document.activeElement?.id,
    selected: [...window.__fenmyr.sel],
  }));
await view(300, 300);
await page.keyboard.press('Control+f');
assert.deepStrictEqual(
  await page.evaluate(() => ({
    chat: !!document.getElementById('myra')?.classList.contains('chat'),
    box: document.querySelector<HTMLTextAreaElement>('#mcInput')?.value,
    focus: document.activeElement?.id,
  })),
  { chat: true, box: '/find ', focus: 'mcInput' },
  'Ctrl+F opens Myra’s chat ready to search',
);
await page.keyboard.type('a');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.getElementById('findBar')?.checkVisibility());
let f = await findState();
assert.deepStrictEqual([f.count, f.focus], ['1 of 4', 'fbQ'], 'sending it puts up the find bar on the first match');
await page.click('#fbNext');
assert.strictEqual((await findState()).count, '2 of 4', 'Next steps on');
await page.click('#fbPrev');
assert.strictEqual((await findState()).count, '1 of 4', 'Previous steps back');
await page.click('#fbNext');
await page.click('#fbX');
f = await findState();
assert.ok(!f.shown, 'the close button takes the find bar down');
assert.strictEqual(f.selected.length, 1, 'and selects the match it was on');

await page.click('#mPill');
await page.fill('#mcInput', 'a draft');
await page.keyboard.press('Control+f');
await still(page);
f = await findState();
assert.ok(f.shown && f.focus === 'fbQ', 'with a draft in Myra’s box, Ctrl+F opens the find bar on its own');
assert.strictEqual(
  await page.evaluate(() => document.querySelector<HTMLTextAreaElement>('#mcInput')?.value),
  'a draft',
  'and the draft stays',
);
await page.keyboard.press('Escape');
assert.ok(!(await findState()).shown, 'Escape closes it');
await page.evaluate(() => {
  const box = document.querySelector<HTMLTextAreaElement>('#mcInput');
  if (box) box.value = '';
});

const edges = () =>
  page.evaluate(() => {
    const box = (id: string) => {
      const el = document.getElementById(id);
      if (!el?.checkVisibility()) return null;
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    return {
      dock: box('dock'),
      toolsBox: box('tools'),
      tools: !!document.getElementById('tools')?.checkVisibility(),
      inDock: !!document.querySelector('#dock #drawbar, #dock #findBar'),
      draw: box('drawbar'),
      find: box('findBar'),
      bar: box('selbar'),
      rightWidgets: Math.min(
        ...[...(document.getElementById('sideR')?.children ?? [])]
          .filter(c => c.checkVisibility())
          .map(c => c.getBoundingClientRect().left),
      ),
    };
  });
const middle = (e: Edges | null) => (e ? (e.l + e.r) / 2 : NaN);
const openFind = async (q: string) => {
  await page.keyboard.press('Control+f');
  await page.keyboard.type(q);
  await page.keyboard.press('Enter');
  // it slides in, so it is measured once it is still
  await page.waitForFunction(() => {
    const bar = document.getElementById('findBar');
    return bar?.checkVisibility() && !bar.getAnimations().length;
  });
  await frames();
};
const stopAll = async () => {
  await page.evaluate(() => {
    document.getElementById('fbX')?.click();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  if (await seen('#drawbar')) await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await frames();
};
// the bottom bar and the tools as they are with no mode on; drawing must leave them so, and sit 12 px left of the
// tools, level with them
const sitsBeside = async (width: number) => {
  const plain = await edges();
  return async () => {
    const s = await edges(),
      up = s.draw,
      tools = plain.toolsBox;
    assert.deepStrictEqual([s.dock, s.toolsBox], [plain.dock, tools], 'the bottom bar and the tools stay as they were');
    assert.ok(!s.inDock, 'the bar is not in the bottom bar');
    assert.ok(up && tools, 'the bar and the tools are up');
    near(up.r, tools.l - 12, `at ${width} px, its right`);
    assert.ok(up.t < tools.b && up.b > tools.t, `at ${width} px, it is level with the tools`);
  };
};
// find sits 12 px over the bottom bar, in its middle, and leaves it and the tools as they were
const sitsAbove = async (width: number) => {
  const plain = await edges();
  return async () => {
    const s = await edges();
    assert.deepStrictEqual([s.dock, s.toolsBox], [plain.dock, plain.toolsBox], 'the bottom bar and the tools stay');
    assert.ok(!s.inDock, 'the bar is not in the bottom bar');
    assert.ok(s.find && plain.dock, 'the find bar and the bottom bar are up');
    near(s.find.b, plain.dock.t - 12, `at ${width} px, its bottom`);
    near(middle(s.find), middle(plain.dock), `at ${width} px, its middle`);
  };
};
const setWidth = async (w: number) => {
  await l.app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0]?.setSize(w, 900), w);
  await page.waitForFunction(w => innerWidth === w, w);
  await still(page);
};
const [width0] = await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getSize() ?? [0]);

await view(-3000, 0);
await check('drawing leaves the bottom bar and the tools as they are, and sits left of the tools', async () => {
  const then = await sitsBeside(width0 ?? 0);
  await page.keyboard.press('p');
  await frames();
  await then();
});
await stopAll();
await check('while drawing the Draw button is lit, and picking another tool stops drawing', async () => {
  await page.keyboard.press('p');
  await frames();
  assert.ok(await seen('#tools [data-add="draw"].on'), 'the Draw button is lit');
  await page.evaluate(() => document.querySelector<HTMLElement>('#tools [data-add="note"]')?.click());
  await frames();
  assert.ok(!(await seen('#drawbar')), 'picking Note stops drawing');
});
await stopAll();
// A and I wait on the microphone and the file dialog, so they are left out
for (const key of ['n', 't', 'c', 'g', 'r', 'x', 'd', 'l', 'Shift+V']) {
  await check(`${key} picks up its tool and stops drawing, as the toolbar does`, async () => {
    await page.keyboard.press('p');
    await frames();
    await page.keyboard.press(key);
    await frames();
    assert.ok(!(await seen('#drawbar')), 'the drawing bar goes down');
  });
  await stopAll();
}
await check('after P then N, a press on the board makes no ink', async () => {
  await page.keyboard.press('p');
  await page.keyboard.press('n');
  const before = await inks();
  await page.mouse.move(600, 400);
  await page.mouse.down();
  await page.mouse.move(700, 440, { steps: 6 });
  await page.mouse.up();
  await frames();
  assert.strictEqual(await inks(), before, 'no drawing is left');
});
await stopAll();
await check('Home puts drawing down', async () => {
  await page.keyboard.press('p');
  await page.evaluate(() => window.__fenmyr.openHome());
  await frames();
  assert.ok(!(await seen('#drawbar')), 'Home has no drawing bar');
  await page.click('#homeClose');
  await page.waitForFunction(() => !document.getElementById('stage')?.classList.contains('at-home'));
  await frames();
  assert.ok(!(await seen('#drawbar')), 'and the board comes back without it');
});
await stopAll();
await view(-3000, 0);
for (const width of [1100, width0 ?? 0]) {
  await setWidth(width);
  await check(
    `at ${width} px, find leaves the bottom bar and the tools as they are, and sits just above the bar`,
    async () => {
      const then = await sitsAbove(width);
      await openFind('a');
      await then();
    },
  );
  await stopAll();
}
await check('drawing and find on together: drawing left of the tools, find just above the bottom bar', async () => {
  const plain = await edges();
  await openFind('a');
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await page.keyboard.press('p');
  await frames();
  const { draw, find, dock, toolsBox } = await edges();
  assert.ok(draw && find && dock && toolsBox, 'both are up');
  assert.deepStrictEqual(dock, plain.dock, 'the bottom bar keeps its shape');
  near(draw.r, toolsBox.l - 12, 'drawing’s right');
  near(find.b, dock.t - 12, 'find’s bottom');
});
await stopAll();
await check('Myra’s chat keeps clear of the find bar', async () => {
  await openFind('a');
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
  await still(page);
  const clear = await page.evaluate(() => {
    const c = document.getElementById('mChat')?.getBoundingClientRect(),
      f = document.getElementById('findBar')?.getBoundingClientRect();
    return !!c && !!f && (c.bottom <= f.top || c.top >= f.bottom || c.left >= f.right || c.right <= f.left);
  });
  assert.ok(clear, 'her chat is below the find bar or beside it');
});
await stopAll();
await check('a selection’s bar keeps above the find bar', async () => {
  await openFind('a');
  const { find } = await edges(),
    top = (await shape()).header + 22,
    bottom = (find?.t ?? NaN) - 30,
    z = (bottom - top) / 140;
  // too near the top for its bar above it, and low enough that a bar below it would cover the find bar
  await view(400, top, z);
  await select(['note']);
  const { bar } = await edges();
  assert.ok(bar && find && bar.b <= find.t - 11, `the bar ends at ${bar?.b}, over the find bar at ${find?.t}`);
});
await stopAll();
await select([]);

await setWidth(600);
await page.evaluate(() => window.__fenmyr.selectOnly([]));
await page.keyboard.press('p');
await frames();
const strip = await page.evaluate(() => {
  const bar = document.getElementById('drawbar')?.getBoundingClientRect();
  return {
    phone: document.body.classList.contains('phone'),
    wide: (bar?.width ?? 0) >= innerWidth - 24,
    bottom: Math.round(innerHeight - (bar?.bottom ?? 0)),
    hub: !!document.getElementById('hub')?.checkVisibility(),
  };
});
assert.deepStrictEqual(
  strip,
  { phone: true, wide: true, bottom: 10, hub: false },
  'on a phone drawing is a strip at the bottom, in place of the hub',
);
await page.keyboard.press('Escape');
await frames();
assert.ok(await seen('#hub'), 'stopping brings the hub back');
await done('MODE BAR OK');

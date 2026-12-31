// The switch (#653). A handle 12 px across when off, 16 when on and 20 while it is pressed, on or off; a check that stays
// centred on the handle, at rest and pressed, in Default and Polar Night with Glass panels, which draw it as every theme that
// is not raised does; in the raised look (#1041) a disc 28 px across, on or off, and 25 while it is pressed, with the check on
// it as in every look and the accent's fill drawn by the track's own background; a click on a row's words that changes the
// setting and one on a disabled switch that doesn't; and no animation at all under Calm. The check is a second pseudo element
// that shares the handle's box, so a rule that gave it a position of its own would show here as a check off the handle's centre.
import assert from 'node:assert';
import type { CDPSession, Page } from 'playwright';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { rect, still } from './support/settled.ts';

const ROW = '#settings section[data-tab="myra"]';
const OFF = `${ROW} .tgl[data-set="greet"]`;
const ON = `${ROW} .tgl[data-set="emoji"]`;
const GLASS_SIZE = { off: 12, on: 16, pressed: 20 };
// the disc fills the track's height, so a press draws it in
const RAISED_SIZE = { off: 28, on: 28, pressed: 25 };
const CLOSE = 0.5;

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const LOOKS = [
  { name: 'Default', raised: true, size: RAISED_SIZE, settings: { theme: 'light', lightTheme: 'default' } },
  { name: 'Polar Night', raised: true, size: RAISED_SIZE, settings: { theme: 'dark', darkTheme: 'polar-night' } },
  {
    name: 'Default with Glass panels',
    raised: false,
    size: GLASS_SIZE,
    settings: { theme: 'light', lightTheme: 'default', glassPanels: true },
  },
  {
    name: 'Polar Night with Glass panels',
    raised: false,
    size: GLASS_SIZE,
    settings: { theme: 'dark', darkTheme: 'polar-night', glassPanels: true },
  },
];

async function openMyra(page: Page) {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="myra"]');
  await still(page);
}

// the rendered size of the handle (::after) and of the check (::before): a box of the pressed size, scaled
const sizes = (page: Page, selector: string) =>
  page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`no ${sel}`);
    const of = (pseudo: string) => {
      const s = getComputedStyle(el, pseudo);
      const scale = s.scale === 'none' ? 1 : Number.parseFloat(s.scale);
      return { w: Number.parseFloat(s.width) * scale, h: Number.parseFloat(s.height) * scale };
    };
    return { handle: of('::after'), check: of('::before') };
  }, selector);

// :active forced from outside the page, as tools/dark-sweep.ts forces :hover. The state is cleared through the node id it
// was set on: asking for the document again hands out new ids and leaves the old state standing.
const forced = new WeakMap<Page, { cdp: CDPSession; nodes: Map<string, number> }>();
async function press(page: Page, selector: string, down: boolean) {
  let held = forced.get(page);
  if (!held) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    held = { cdp, nodes: new Map() };
    forced.set(page, held);
  }
  let nodeId = held.nodes.get(selector);
  if (nodeId === undefined) {
    const { root } = await held.cdp.send('DOM.getDocument', { depth: 0 });
    nodeId = (await held.cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })).nodeId;
    held.nodes.set(selector, nodeId);
  }
  await held.cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: down ? ['active'] : [] });
}

// Chrome snaps a scaled handle and check to pixels on their own, so a switch that lands at some fractions of a pixel draws
// its pressed check up to 0.9 px off centre. Which fraction it lands at depends on the rows above it, so it is put on a
// whole pixel before it is measured.
async function onWholePixel(page: Page, selector: string) {
  // a row further down the tab is out of the picture until it is scrolled to
  await page.locator(selector).scrollIntoViewIfNeeded();
  const { y } = await rect(page, selector);
  await page.addStyleTag({ content: `${ROW} { position: relative; top: ${Math.round(y) - y}px; }` });
  await still(page);
}

type Seen = { handle: [number, number]; check: [number, number]; handleSize: number; checkInk: number };

// Takes a picture of the switch and says where the handle's middle is and where the check's is. Each pixel is a mix of
// the track, the handle and the check; the weights are worked out from the three colours, so an edge pixel counts for
// the part of it that is the handle. The handle's middle is the centroid of its disc, check included. The check's is the
// middle of its bounding box: the mark itself is not symmetric, so the centroid of its ink sits a little low by design.
async function look(page: Page, selector: string, radius: number | null): Promise<Seen> {
  const box = await rect(page, selector);
  const pad = 4,
    clipX = Math.floor(box.x) - pad,
    clipY = Math.floor(box.y) - pad;
  const png = (
    await page.screenshot({
      clip: {
        x: clipX,
        y: clipY,
        width: Math.ceil(box.width) + 2 * pad + 1,
        height: Math.ceil(box.height) + 2 * pad + 1,
      },
    })
  ).toString('base64');
  return page.evaluate(
    async ([sel, png, cx, cy, radius]) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`no ${sel}`);
      const rgb = (css: string): [number, number, number] => {
        const [r = 0, g = 0, b = 0] = window.__paint(`rgb(from ${css} r g b / 1)`);
        return [r, g, b];
      };
      const track = rgb(getComputedStyle(el).backgroundColor),
        handle = rgb(getComputedStyle(el, '::after').backgroundColor),
        check = rgb(getComputedStyle(el, '::before').backgroundColor);
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const cv = document.createElement('canvas');
      cv.width = img.width;
      cv.height = img.height;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('no canvas to read the screenshot with');
      ctx.drawImage(img, 0, 0);
      const { data, width, height } = ctx.getImageData(0, 0, cv.width, cv.height);
      // pixel - track = u (handle - track) + v (check - track), by least squares. A raised handle is the track's own colour, so
      // there the check is told from the handle by its colour alone, and the handle is the disc it moves in
      const a = handle.map((c, i) => c - (track[i] ?? 0)),
        b = check.map((c, i) => c - (track[i] ?? 0)),
        sameColour = a.every(x => Math.abs(x) < 6);
      const aa = a.reduce((s, x) => s + x * x, 0),
        bb = b.reduce((s, x) => s + x * x, 0),
        ab = a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0),
        det = aa * bb - ab * ab;
      const weights = new Float64Array(width * height * 2);
      for (let i = 0; i < width * height; i++) {
        const d = [0, 1, 2].map(k => (data[i * 4 + k] ?? 0) - (track[k] ?? 0));
        const pa = d.reduce((s, x, k) => s + x * (a[k] ?? 0), 0),
          pb = d.reduce((s, x, k) => s + x * (b[k] ?? 0), 0);
        const u = sameColour ? 1 : Math.max(0, (pa * bb - pb * ab) / det),
          v = sameColour ? Math.max(0, Math.min(1, pb / bb)) : Math.max(0, (pb * aa - pa * ab) / det);
        // only the disc the on handle moves in: outside it the track's own edge and the panel behind it would count
        const inside = Math.hypot((i % width) + 0.5 - cx, Math.floor(i / width) + 0.5 - cy) <= radius;
        weights[i * 2] = inside ? Math.min(1, u + v) : 0;
        weights[i * 2 + 1] = inside ? Math.min(1, v) : 0;
      }
      let sum = 0,
        sx = 0,
        sy = 0;
      const colMax = new Float64Array(width),
        rowMax = new Float64Array(height);
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const w = weights[(y * width + x) * 2] ?? 0,
            k = weights[(y * width + x) * 2 + 1] ?? 0;
          sum += w;
          sx += w * (x + 0.5);
          sy += w * (y + 0.5);
          colMax[x] = Math.max(colMax[x] ?? 0, k);
          rowMax[y] = Math.max(rowMax[y] ?? 0, k);
        }
      // where the ink starts and ends along a line of pixels, to a fraction of a pixel
      const span = (max: Float64Array): [number, number] => {
        const present = [...max].map((m, i) => (m > 0.05 ? i : -1)).filter(i => i >= 0);
        const first = present[0] ?? 0,
          last = present[present.length - 1] ?? 0;
        return [first + 1 - Math.min(1, max[first] ?? 0), last + Math.min(1, max[last] ?? 0)];
      };
      const [x0, x1] = span(colMax),
        [y0, y1] = span(rowMax);
      return {
        handle: [sx / sum, sy / sum] satisfies [number, number],
        check: [(x0 + x1) / 2, (y0 + y1) / 2] satisfies [number, number],
        handleSize: Math.sqrt((4 * sum) / Math.PI),
        checkInk: (x1 - x0) * (y1 - y0),
      };
    },
    [
      selector,
      png,
      box.x + box.width - box.height / 2 - clipX,
      box.y + box.height / 2 - clipY,
      radius ?? box.height / 2 - 1,
    ] as const,
  );
}

for (const l of LOOKS) {
  const app = await launch({
    boards: [board],
    open: 'b',
    // the tests start with motion off; this is the real switch, which moves
    settings: { ...l.settings, motion: true, emoji: true, greet: false },
  });
  const { page } = app;
  try {
    await installPaint(page);
    await openMyra(page);
    await onWholePixel(page, ON);

    // sizes: 12 off, 16 on, and 20 pressed whichever it is, or in the raised look 28 either way and 25 pressed, the check on a
    // handle of the same size in both
    const SIZE = l.size;
    for (const [name, selector, rest] of [
      ['off', OFF, SIZE.off],
      ['on', ON, SIZE.on],
    ] as const) {
      await still(page);
      const at = await sizes(page, selector);
      assert(
        Math.abs(at.handle.w - rest) < 0.05 && Math.abs(at.handle.h - rest) < 0.05,
        `${l.name}: handle ${name} is ${rest}, not ${at.handle.w} by ${at.handle.h}`,
      );
      assert(
        Math.abs(at.check.w - rest) < 0.05,
        `${l.name}: the check rides on a handle of the same size when ${name}`,
      );
      await press(page, selector, true);
      await still(page);
      const down = await sizes(page, selector);
      assert(
        Math.abs(down.handle.w - SIZE.pressed) < 0.05 && Math.abs(down.handle.h - SIZE.pressed) < 0.05,
        `${l.name}: handle ${name} pressed is ${SIZE.pressed}, not ${down.handle.w} by ${down.handle.h}`,
      );
      assert(
        Math.abs(down.check.w - SIZE.pressed) < 0.05,
        `${l.name}: the check grows with the handle when ${name} is pressed`,
      );
      await press(page, selector, false);
      await still(page);
    }

    // the check is centred on the handle, at rest and pressed
    for (const down of [false, true]) {
      if (down) await press(page, ON, true);
      await still(page);
      const want = down ? SIZE.pressed : SIZE.on;
      // a raised disc is 28 px in a 32 px track, whose fill shows round it, so only the disc itself is read
      const seen = await look(page, ON, l.raised ? want / 2 - 1.5 : null);
      const what = `${l.name}, on ${down ? 'pressed' : 'at rest'}`;
      assert(seen.checkInk > 20, `${what}: the check is drawn (${seen.checkInk.toFixed(1)} px of ink box)`);
      // a raised handle is the track's own colour, so there is no handle in the picture to measure: the sizes above say it
      if (!l.raised)
        assert(
          Math.abs(seen.handleSize - want) < 1.2,
          `${what}: the picture shows a handle of ${want} px (${seen.handleSize.toFixed(1)})`,
        );
      const dx = seen.check[0] - seen.handle[0],
        dy = seen.check[1] - seen.handle[1];
      assert(
        Math.abs(dx) <= CLOSE && Math.abs(dy) <= CLOSE,
        `${what}: the check is centred on the handle (off by ${dx.toFixed(2)}, ${dy.toFixed(2)} px)`,
      );
      if (down) await press(page, ON, false);
    }

    // a click on a row's words changes the setting; one on a disabled switch does not
    const checked = (selector: string) =>
      page.evaluate(sel => document.querySelector<HTMLInputElement>(sel)?.checked, selector);
    const saved = (key: string) =>
      page.evaluate(k => JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}')[k], key);
    const words = page.locator(`${ROW} label.set-row`, { hasText: 'Say hi when I open the app' }).locator('b');
    assert.strictEqual(await checked(OFF), false, `${l.name}: it starts off`);
    await words.click();
    assert.strictEqual(await checked(OFF), true, `${l.name}: clicking the words turns it on`);
    assert.strictEqual(await saved('greet'), true, `${l.name}: and the setting is saved`);
    await page.evaluate(sel => {
      const el = document.querySelector<HTMLInputElement>(sel);
      if (el) el.disabled = true;
    }, OFF);
    // Playwright won't click what is disabled, a label's words included, so this is a real click at the words
    const at = await words.boundingBox();
    assert(at, `${l.name}: the words are on the page`);
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await page.locator(OFF).click({ force: true });
    assert.strictEqual(await checked(OFF), true, `${l.name}: a disabled switch does not change when clicked`);
    assert.strictEqual(await saved('greet'), true, `${l.name}: nor does its setting`);
    const disabled = await page.evaluate(sel => {
      const el = document.querySelector(sel);
      return el ? { opacity: getComputedStyle(el).opacity, cursor: getComputedStyle(el).cursor } : null;
    }, OFF);
    assert.deepStrictEqual(
      disabled,
      { opacity: '0.38', cursor: 'default' },
      `${l.name}: a disabled switch is dimmed and not a button`,
    );

    // the toolbar list's switch sits in a div, not a label, and answers its own click
    await page.click('#setTabs [data-tab="layout"]');
    await still(page);
    const own = '#settings .tbe-row .tgl';
    const before = await checked(own);
    await page.locator(own).first().click();
    assert.strictEqual(await checked(own), !before, `${l.name}: the toolbar list's switch answers its own click`);
    assert.deepStrictEqual(app.errors, [], `${l.name}: no page errors`);
  } finally {
    await app.close();
  }
}

// Calm: with the board's motion off, a switch starts no animation, on its track, its handle or its check. The same
// click with motion on does, which shows the count is looking at the right things.
const animations = (page: Page, selector: string) =>
  page.evaluate(async sel => {
    const el = document.querySelector<HTMLInputElement>(sel);
    if (!el) throw new Error(`no ${sel}`);
    el.click();
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    return document.getAnimations().filter(a => a.effect instanceof KeyframeEffect && a.effect.target === el).length;
  }, selector);
for (const motion of [true, false]) {
  const app = await launch({ boards: [board], open: 'b', settings: { motion, emoji: true, greet: false } });
  try {
    await openMyra(app.page);
    const n = await animations(app.page, OFF);
    if (motion) assert(n > 0, 'with motion on, turning a switch on starts animations (so the count means something)');
    else assert.strictEqual(n, 0, `with Calm on, turning a switch on starts no animation (${n} running)`);
    await still(app.page);
    const calm = await animations(app.page, ON);
    if (!motion)
      assert.strictEqual(calm, 0, `with Calm on, turning a switch off starts no animation (${calm} running)`);
  } finally {
    await app.close();
  }
}
console.log('SWITCH OK');

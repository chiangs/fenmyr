// Work on a board must not make the page lay out again in the middle of itself. A read of the page's geometry after a
// write to it (a card's box asked for after its neighbour was moved) makes the browser stop and lay the whole page out
// on the spot, and again for the frame; done on every pointer move or every key, it is most of what a drag or a note costs.
// A layout forced inside the page's own handlers is counted here, apart from the one layout each frame makes anyway:
//   - a drag moves cards without reading the tray or a card's size after it has moved them
//   - typing in a note inside a collection measures all its cards with one layout, not one each
//   - a shut Layers list is not rebuilt on every key, and is right when it is opened
import assert from 'node:assert';
import type { Page } from 'playwright';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { startTrace, type TraceEvent } from './support/trace.ts';

declare global {
  interface Window {
    layersChanged: number;
  }
}

const note = (id: string, x: number, y: number, text: string, more: Record<string, unknown> = {}) => ({
  id,
  type: 'note',
  x,
  y,
  w: 220,
  h: 120,
  r: 0,
  color: 'white',
  text,
  ...more,
});
// six notes of different lengths in a collection, so a layout that measures each of them one at a time is plain to see
const WORDS = [
  'One short line',
  'A note with enough words in it to wrap onto a second line when it is as wide as a collection makes it',
  'Short again',
  'Another long one that goes on and on and on, so that it wraps onto two lines and perhaps a third as well',
  'Two words',
  'The last of the six, with a few more words than the one before it',
];
const inside = WORDS.map((text, i) => note(`k${i}`, 800, 400 + i * 130, text, { w: 260 }));
const board = {
  id: 'b',
  name: 'b',
  cards: [
    // a bigTitle's box is as wide and tall as its words draw, which only the page knows: the card the snap has to read
    { id: 'title', type: 'bigTitle', x: 0, y: 0, w: 300, h: 20, r: 0, color: 'white', text: 'A big title' },
    note('free', 700, 60, 'Drag me'),
    note('beside', 300, 300, 'A neighbour'),
    {
      id: 'co',
      type: 'collection',
      x: 800,
      y: 300,
      w: 288,
      h: 400,
      r: 0,
      color: 'white',
      name: 'Six notes',
      kids: inside.map(c => c.id),
      cols: 1,
    },
    ...inside,
  ],
  links: [],
  tray: [note('t', 0, 0, 'In Unsorted')],
  view: { x: 160, y: 140, z: 1 },
};

const MOVES = 24;
const TYPED = 'lorem ipsum dolor sit amet';

// Stamps the trace at the start and end of every event of a kind, on the page's own clock: the bubbling listener on the
// window is added after the app's, so it runs after them
const stampEvents = (page: Page, type: string) =>
  page.evaluate(type => {
    addEventListener(type, () => console.timeStamp(`${type} in`), true);
    addEventListener(type, () => console.timeStamp(`${type} out`));
  }, type);

// Layouts that began inside a handler of that event, not in the frame that follows it
function forcedIn(events: TraceEvent[], type: string) {
  let open = false,
    forced = 0,
    seen = 0;
  for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
    if (e.name === 'TimeStamp' && e.detail === `${type} in`) {
      open = true;
      seen++;
    } else if (e.name === 'TimeStamp' && e.detail === `${type} out`) open = false;
    else if (open && e.name === 'Layout') forced++;
  }
  return { forced, seen };
}

// a frame has been drawn: a pointer is read once a frame, and a key is typed a few times a second, so each reaches the
// page with its layout up to date
const frame = (page: Page) =>
  page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const centre = (page: Page, selector: string) =>
  page.evaluate(sel => {
    const r = document.querySelector(sel)?.getBoundingClientRect();
    if (!r) throw new Error(`no ${sel}`);
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, selector);
const cardAt = (page: Page, id: string) =>
  page.evaluate(id => {
    const c = window.__fenmyr.curBoard().cards.find(k => k.id === id);
    return c ? { x: c.x, y: c.y, w: c.w, h: c.h } : null;
  }, id);
// the live view: the board's own is only brought up to date when it is saved
const zoom = (page: Page) => page.evaluate(() => window.__fenmyr.view.z);
const guideLines = (page: Page) => page.evaluate(() => document.querySelectorAll('#guides line').length);
const trayLit = (page: Page) => page.evaluate(() => document.getElementById('tray')?.classList.contains('drop'));

// Drags a card by a distance in board units, in steps, and stops with the button still down
async function dragBy(page: Page, id: string, dx: number, dy: number, steps = 8) {
  const [from, z] = [await centre(page, `#cards [data-id="${id}"]`), await zoom(page)];
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + (dx * z * i) / steps, from.y + (dy * z * i) / steps);
    await frame(page);
  }
}

// What a collection's cards are drawn at when each is let grow to its words, one at a time as the layout once did
const drawnHeights = (page: Page) =>
  page.evaluate(() =>
    window.__fenmyr
      .curBoard()
      .cards.filter(c => c.type === 'note' && c.id.startsWith('k'))
      .map(c => {
        const el = document.querySelector<HTMLElement>(`#cards [data-id="${c.id}"]`);
        const body = el?.querySelector<HTMLElement>('.card-content');
        if (!el || !body) throw new Error(`${c.id} is not drawn`);
        const was = el.style.height;
        el.style.height = 'auto';
        body.style.height = 'auto';
        const alone = Math.max(64, body.offsetHeight);
        el.style.height = was;
        body.style.height = '';
        return { id: c.id, stored: c.h, alone, y: c.y };
      }),
  );

const l = await launch({ boards: [board], open: 'b' });
const { page, app } = l;
try {
  await still(page);
  const cdp = await app.context().newCDPSession(page);
  await stampEvents(page, 'pointermove');
  await stampEvents(page, 'input');

  // the collection starts out laid out as each card measures alone, in a stack
  const first = await drawnHeights(page);
  for (const k of first) assert.strictEqual(k.stored, k.alone, `${k.id} starts out as tall as it is drawn`);
  const gaps = first.slice(1).map((k, i) => k.y - (first[i]?.y ?? 0) - (first[i]?.stored ?? 0));
  assert.ok(
    gaps.every(g => g === gaps[0] && g > 0),
    `its cards sit one below the other, a gap apart: ${gaps}`,
  );

  // ---- a drag moves cards without a layout of its own ----
  const edge = await cardAt(page, 'beside');
  const at = await cardAt(page, 'free');
  assert.ok(edge && at, 'the cards are on the board');
  // three units past the neighbour's right edge, level with nothing else
  await dragBy(page, 'free', edge.x + edge.w + 3 - at.x, 0, 2);
  await frame(page);
  const drag = await startTrace(cdp);
  const here = await centre(page, '#cards [data-id="free"]');
  const z = await zoom(page);
  for (let i = 1; i <= MOVES; i++) {
    // wiggles about the spot, which stays within the snap's reach, so the guides are drawn and cleared as it goes
    await page.mouse.move(here.x + (i % 2) * z, here.y + (i % 3) * z);
    await frame(page);
  }
  const dragged = forcedIn(await drag.stop(), 'pointermove');
  assert.ok(dragged.seen >= MOVES, `the trace saw the moves (${dragged.seen} of ${MOVES})`);
  assert.strictEqual(dragged.forced, 0, `a drag forces no layout: ${dragged.forced} in ${dragged.seen} moves`);
  assert.ok((await guideLines(page)) > 0, 'a card near a neighbour shows the pink guide');
  await page.mouse.up();
  await still(page);
  assert.strictEqual(await guideLines(page), 0, 'the guide goes when the card is let go');
  const snapped = await cardAt(page, 'free');
  assert.ok(
    snapped && Math.abs(snapped.x - (edge.x + edge.w)) < 0.01,
    `it snapped to the neighbour's edge: ${snapped?.x} for ${edge.x + edge.w}`,
  );

  // it snaps to a bigTitle as tall as the page draws it, whatever height the board has for it
  const title = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('#cards [data-id="title"]');
    const c = window.__fenmyr.curBoard().cards.find(k => k.id === 'title');
    if (!c) throw new Error('no title');
    c.h = 10;
    return { bottom: c.y + (el?.offsetHeight ?? 0), stored: c.y + c.h };
  });
  assert.notStrictEqual(title.bottom, title.stored, 'the title is drawn taller than the board says, for this to tell');
  const now = await cardAt(page, 'free');
  assert.ok(now);
  // two units under it, and clear of every other edge
  await dragBy(page, 'free', 600 - now.x, title.bottom + 2 - now.y, 2);
  await page.mouse.up();
  await still(page);
  const under = await cardAt(page, 'free');
  assert.ok(
    under && Math.abs(under.y - title.bottom) < 0.01,
    `it snapped to the title as it is drawn: ${under?.y} for ${title.bottom}`,
  );

  // a card over Unsorted lights it up and goes in when let go; one over the board does neither
  const back = await cardAt(page, 'free');
  assert.ok(back);
  const tray = await centre(page, '#tray');
  await dragBy(page, 'free', 0, 0, 1);
  assert.ok(!(await trayLit(page)), 'Unsorted is not lit while the card is over the board');
  await page.mouse.move(tray.x, tray.y, { steps: 6 });
  await frame(page);
  assert.ok(await trayLit(page), 'Unsorted lights up under the card');
  await page.mouse.up();
  await still(page);
  const where = await page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return { cards: b.cards.map(c => c.id), tray: b.tray.map(c => c.id) };
  });
  assert.ok(!where.cards.includes('free') && where.tray.includes('free'), 'the card went into Unsorted');
  assert.ok(!(await trayLit(page)), 'and Unsorted is not lit once it has');

  // ---- typing in a note in a collection, with Layers shut ----
  const row = '#layers .ly[data-key="k0"] .ly-n';
  await page.locator('.box[data-box="layers"] .mini').click();
  const saved = await page.evaluate(() => document.getElementById('layerCount')?.textContent);
  await page.evaluate(() => {
    window.layersChanged = 0;
    new MutationObserver(records => {
      window.layersChanged += records.length;
    }).observe(document.getElementById('layers') ?? document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
  });
  await page.locator('#cards [data-id="k0"] .note-body').dblclick();
  await page.waitForFunction(() => window.__fenmyr.editing === 'k0');
  await page.keyboard.press('End');
  await frame(page);
  const typing = await startTrace(cdp);
  for (const ch of TYPED) {
    await page.keyboard.press(ch === ' ' ? 'Space' : ch);
    await frame(page);
  }
  const typed = forcedIn(await typing.stop(), 'input');
  assert.ok(typed.seen >= TYPED.length, `the trace saw the keys (${typed.seen} of ${TYPED.length})`);
  // the typing itself leaves the page to lay out, which the first thing to look at it pays for; the cards' measuring is
  // one more, whatever their number
  assert.ok(
    typed.forced <= 2 * typed.seen,
    `a key forces at most two layouts, not one for each card: ${typed.forced} in ${typed.seen} keys`,
  );
  assert.strictEqual(
    await page.evaluate(() => window.layersChanged),
    0,
    'a shut Layers list is not rebuilt as a note is typed in',
  );
  assert.strictEqual(
    await page.evaluate(() => document.getElementById('layerCount')?.textContent),
    saved,
    'its count stays',
  );

  // the stack is as it would be had each card been measured alone
  await still(page);
  const typedIn = await drawnHeights(page);
  for (const k of typedIn) assert.strictEqual(k.stored, k.alone, `${k.id} is as tall as it is drawn after typing`);
  const tall = typedIn.find(k => k.id === 'k0');
  assert.ok(tall && tall.stored > (first.find(k => k.id === 'k0')?.stored ?? 0), 'the note grew as it wrapped');
  const stacked = typedIn.slice(1).map((k, i) => k.y - (typedIn[i]?.y ?? 0) - (typedIn[i]?.stored ?? 0));
  assert.deepStrictEqual(stacked, gaps, 'the cards below it moved down by as much as it grew');

  // opening it shows what was typed, and as it is typed from then on
  await page.locator('.box[data-box="layers"] .mini').click();
  await page.waitForFunction(
    ([sel, words]) => document.querySelector(sel ?? '')?.textContent?.endsWith(words ?? ''),
    [row, TYPED],
  );
  await page.evaluate(() => {
    window.layersChanged = 0;
  });
  await page.locator('#cards [data-id="k0"] .note-body').dblclick();
  await page.waitForFunction(() => window.__fenmyr.editing === 'k0');
  await page.keyboard.press('End');
  await page.keyboard.type('!!');
  await page.waitForFunction(sel => document.querySelector(sel ?? '')?.textContent?.endsWith('!!'), row);
  assert.ok(await page.evaluate(() => window.layersChanged > 0), 'an open Layers list follows what is typed');

  // and the count in its title follows the cards while it is shut
  await page.keyboard.press('Escape');
  await page.locator('.box[data-box="layers"] .mini').click();
  await page.locator('#cards [data-id="beside"] .note-body').click();
  await page.keyboard.press('Delete');
  await page.waitForFunction(n => document.getElementById('layerCount')?.textContent !== n, saved);
  assert.strictEqual(
    await page.evaluate(() => document.getElementById('layerCount')?.textContent),
    String(Number(saved) - 1),
    'the count in its title follows a card taken away',
  );
  await page.locator('.box[data-box="layers"] .mini').click();
  await page.waitForFunction(() => !document.querySelector('#layers .ly[data-key="beside"]'));

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('workLayouts: ok');
} finally {
  await l.close();
}

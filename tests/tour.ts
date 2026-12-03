// The tour on today's layouts: every step that shows rings a visible element, its card sits inside the window and clear
// of the ring, and the counter counts the steps that show. At three window sizes, on a phone, on a prototype board,
// with Unsorted in the left column, with Templates and Wireframe switched off, and while panels change mid-step. Each
// try-it is done for real.
import assert from 'node:assert';
import type { ElectronApplication, Page } from 'playwright';
import { TOUR } from '../src/web/app/tourSteps.ts';
import { type Launched, launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';

const ALL = TOUR.map(s => s.id);
const SELS = Object.fromEntries(TOUR.map(s => [s.id, [s.el, s.fallback ?? null] as const]));
type Box = { x: number; y: number; w: number; h: number };
type Look = {
  on: boolean;
  id: string;
  counter: string;
  text: string;
  tryShown: boolean;
  tryText: string;
  ring: Box | null;
  card: Box;
  target: Box | null;
  targetId: string;
  dim: boolean;
  W: number;
  H: number;
};

const failed: string[] = [];
const check = async (name: string, f: () => Promise<void>) => {
  try {
    await f();
    console.log(`ok  ${name}`);
  } catch (e) {
    failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    console.log(`FAIL  ${name}`);
  }
};

const look = (page: Page): Promise<Look> =>
  page.evaluate(sels => {
    const el = (id: string) => {
      const e = document.getElementById(id);
      if (!e) throw new Error(`no #${id}`);
      return e;
    };
    const box = (e: Element) => {
      const r = e.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    };
    // the app's own rule: a box inside the window, and checkVisibility
    const seen = (e: Element) => {
      const r = e.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        r.right > 0 &&
        r.bottom > 0 &&
        r.left < innerWidth &&
        r.top < innerHeight &&
        e.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      );
    };
    const find = (sel: string | null) => (sel ? ([...document.querySelectorAll(sel)].find(seen) ?? null) : null);
    const card = el('coachCard'),
      ring = el('coachRing'),
      id = card.dataset.step ?? '',
      [own, fallback] = sels[id] ?? [null, null],
      t = find(own) ?? find(fallback);
    return {
      on: el('coach').classList.contains('on'),
      id,
      counter: el('coachStep').textContent ?? '',
      text: el('coachText').textContent ?? '',
      tryShown: el('coachTry').style.display !== 'none',
      tryText: el('coachTry').textContent ?? '',
      ring: ring.hidden ? null : box(ring),
      card: box(card),
      target: t ? box(t) : null,
      targetId: t?.id ?? '',
      dim: el('coach').classList.contains('dim'),
      W: innerWidth,
      H: innerHeight,
    };
  }, SELS);

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const near = (a: number, b: number) => Math.abs(a - b) < 1.5;

/** What every step that shows must be: ringing a seen element if it has a target, inside the window, clear of the ring. */
function sound(m: Look, k: number, n: number) {
  const at = `step ${m.id} (${m.counter})`;
  assert.strictEqual(m.counter, `${k + 1} of ${n}`, `${at}: the counter counts the steps that show`);
  if (SELS[m.id]?.[0] !== null) {
    assert.ok(m.target, `${at}: its target or fallback is seen`);
    assert.ok(m.ring, `${at}: the ring shows`);
    assert.ok(
      near(m.ring.x, m.target.x - 8) && near(m.ring.y, m.target.y - 8) && near(m.ring.w, m.target.w + 16),
      `${at}: the ring sits on its target, ${JSON.stringify(m.ring)} on ${JSON.stringify(m.target)}`,
    );
    assert.ok(!overlaps(m.card, m.ring), `${at}: the card ${JSON.stringify(m.card)} is clear of the ring`);
    assert.ok(!m.dim, `${at}: not dimmed`);
  } else assert.ok(!m.ring && m.dim, `${at}: a centred card has no ring`);
  const c = m.card;
  assert.ok(
    c.x >= 15.5 && c.y >= 15.5 && c.x + c.w <= m.W - 15.5 && c.y + c.h <= m.H - 15.5,
    `${at}: the card ${JSON.stringify(c)} is inside the ${m.W}×${m.H} window`,
  );
}

const startTour = async (page: Page) => {
  await page.evaluate(() => window.__fenmyr.startTour());
  await page.waitForFunction(() => !!document.getElementById('coachCard')?.dataset.step);
  await still(page);
};
const stepChange = async (page: Page, from: string) => {
  await page.waitForFunction(
    from =>
      document.getElementById('coachCard')?.dataset.step !== from ||
      !document.getElementById('coach')?.classList.contains('on'),
    from,
  );
  await still(page);
};
const next = async (page: Page) => {
  const from = (await look(page)).id;
  await page.click('#coachNext');
  await stepChange(page, from);
};
const toStep = async (page: Page, id: string) => {
  await startTour(page);
  for (let i = 0; i < TOUR.length && (await look(page)).id !== id; i++) await next(page);
  assert.strictEqual((await look(page)).id, id, `the tour reached ${id}`);
};
const endTour = async (page: Page) => {
  if ((await look(page)).on) await page.click('#coachSkip');
  await page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));
};

/** Walks the tour with Continue, checks each step, and returns the ids of the steps it showed. */
async function walk(page: Page): Promise<Look[]> {
  await startTour(page);
  const seen: Look[] = [];
  for (let i = 0; i < TOUR.length + 2; i++) {
    const m = await look(page);
    if (!m.on) break;
    seen.push(m);
    await next(page);
  }
  assert.ok(!(await look(page)).on, 'Continue on the last step ends the tour');
  seen.forEach((m, k) => {
    sound(m, k, seen.length);
  });
  return seen;
}

async function size(app: ElectronApplication, page: Page, w: number, h: number) {
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]?.setContentSize(s.w, s.h), { w, h });
  await page.waitForFunction(s => innerWidth === s.w && innerHeight === s.h, { w, h });
  await still(page);
}

async function using(l: Launched, f: (page: Page, app: ElectronApplication) => Promise<void>) {
  try {
    await f(l.page, l.app);
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}
const ids = (seen: Look[]) => seen.map(m => m.id);
const box = async (page: Page, sel: string) => {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error(`${sel} has no box`);
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};
// a spot on the bare board, clear of the panels and the tour's card
const bare = (page: Page) =>
  page.evaluate(() => {
    const card = document.getElementById('coachCard')?.getBoundingClientRect();
    for (let y = innerHeight - 140; y > 120; y -= 30)
      for (let x = 300; x < innerWidth - 300; x += 30) {
        const off = card && x > card.left - 20 && x < card.right + 20 && y > card.top - 20 && y < card.bottom + 20;
        if (!off && ['grid', 'stage', 'world', 'cards'].includes(document.elementFromPoint(x, y)?.id ?? ''))
          return { x, y };
      }
    throw new Error('no bare spot on the board');
  });
const nice = async (page: Page, from: string) => {
  await page.waitForFunction(() => document.getElementById('coachTry')?.textContent === 'Nice! ✦');
  await stepChange(page, from);
};

await using(await launch(), async (page, app) => {
  for (const [w, h] of [
    [1440, 900],
    [1000, 720],
    [900, 520],
  ] as const)
    await check(`default layout at ${w}×${h}: every step shows`, async () => {
      await size(app, page, w, h);
      assert.deepStrictEqual(ids(await walk(page)), ALL);
    });

  await size(app, page, 1440, 900);
  await check('Unsorted minimised during its step: the ring shrinks to it and the try-it line hides', async () => {
    await toStep(page, 'unsorted');
    assert.ok((await look(page)).tryShown, 'the try-it shows while ideas are in sight');
    await page.click('#trayMin');
    await page.waitForFunction(() => document.getElementById('coachTry')?.style.display === 'none');
    await still(page);
    const m = await look(page),
      tray = await box(page, '#tray');
    assert.ok(tray.h < 120, `Unsorted is minimised to ${tray.h} px`);
    assert.ok(m.ring && near(m.ring.h, tray.h + 16) && near(m.ring.y, tray.y - 8), `ring ${JSON.stringify(m.ring)}`);
    assert.ok(!m.tryShown, 'no try-it line');
    await page.click('#trayMin');
    await page.waitForFunction(() => document.getElementById('coachTry')?.style.display !== 'none');
    await endTour(page);
  });

  await check('Ctrl+\\ during step 1: the tour moves to the next step whose target is seen', async () => {
    await startTour(page);
    assert.strictEqual((await look(page)).id, 'tools');
    await page.keyboard.press('Control+\\');
    await stepChange(page, 'tools');
    const m = await look(page);
    assert.strictEqual(m.id, 'capture', 'the centred capture step');
    assert.strictEqual(m.counter, '1 of 1', 'the only step left that shows');
    await page.keyboard.press('Control+\\');
    await page.waitForFunction(() => !document.body.classList.contains('clean'));
    await still(page);
    await endTour(page);
  });

  await check('each try-it done for real moves on after "Nice! ✦"', async () => {
    await startTour(page);
    const spot = await bare(page);
    await page.mouse.dblclick(spot.x, spot.y);
    await nice(page, 'tools');
    // the new note is open for typing: leave it, and the tour's keys are the tour's again
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.card.editing'));
    assert.ok((await look(page)).on, 'Esc out of the note keeps the tour');
    if ((await look(page)).id === 'templates') await next(page);
    assert.strictEqual((await look(page)).id, 'capture');
    await page.keyboard.press('Control+k');
    await page.waitForFunction(() => document.getElementById('capInput')?.checkVisibility());
    await page.keyboard.type('Tour idea');
    await page.keyboard.press('Enter');
    await nice(page, 'capture');
    assert.strictEqual((await look(page)).id, 'unsorted');
    const item = await box(page, '#trayList .tray-item'),
      to = await bare(page);
    await page.mouse.move(item.x + item.w / 2, item.y + item.h / 2);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 20 });
    await page.mouse.up();
    await nice(page, 'unsorted');
    await next(page);
    assert.strictEqual((await look(page)).id, 'wireframe');
    const w = await bare(page);
    await page.mouse.move(w.x, w.y);
    await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
    await page.keyboard.press('w');
    await page.mouse.down();
    await page.mouse.move(w.x + 200, w.y + 150, { steps: 10 });
    await page.mouse.up();
    await nice(page, 'wireframe');
    assert.strictEqual((await look(page)).id, 'myra');
    await endTour(page);
  });

  await check('640×800, the phone layout: no step rings nothing, and the tour ends cleanly', async () => {
    await size(app, page, 640, 800);
    await page.waitForFunction(() => document.body.classList.contains('phone'));
    await still(page);
    const seen = await walk(page);
    // the panels are in closed sheets, so only the centred capture step is left
    assert.ok(ids(seen).includes('capture'), 'the capture step shows');
  });
});

await check('Unsorted in the left column: its card sits right of the panel', async () => {
  await using(
    await launch({ settings: { layout: { left: ['tray', 'layers', 'colors'], right: ['zoom'] } } }),
    async page => {
      const seen = await walk(page);
      assert.deepStrictEqual(ids(seen), ALL);
      const m = seen.find(s => s.id === 'unsorted');
      assert.ok(m?.ring && m.target && m.target.x < 300, 'Unsorted is on the left');
      assert.ok(
        m.card.x >= m.ring.x + m.ring.w,
        `the card ${JSON.stringify(m.card)} is right of ${JSON.stringify(m.ring)}`,
      );
    },
  );
});

await check('Templates and Wireframe switched off: their steps are skipped, and the counter agrees', async () => {
  await using(await launch({ settings: { toolbar: { order: [], hidden: ['tpl', 'frame'] } } }), async page => {
    const seen = await walk(page);
    assert.deepStrictEqual(
      ids(seen),
      ALL.filter(id => id !== 'templates' && id !== 'wireframe'),
    );
    assert.strictEqual(seen.at(-1)?.counter, '6 of 6');
  });
});

await check('a board with nothing in Unsorted: the Unsorted step shows no try-it line', async () => {
  const empty = {
    id: 'e',
    name: 'Empty',
    cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', body: 'One note' }],
    wires: [],
    tray: [],
    view: { x: 0, y: 0, z: 1 },
  };
  await using(await launch({ boards: [empty], open: 'e' }), async page => {
    await toStep(page, 'capture');
    await next(page);
    const m = await look(page);
    assert.strictEqual(m.id, 'unsorted');
    assert.ok(!m.tryShown, `no try-it line, but "${m.tryText}"`);
  });
});

await check(
  'a prototype board: Templates and Wireframe ring ···, Myra is skipped, no card covers its target',
  async () => {
    await using(await launch({ claude: true }), async (page, app) => {
      await size(app, page, 1440, 900);
      await openPrototype(page, freshRepo('fenmyr-tour-').repo);
      await page.waitForFunction(() => document.body.classList.contains('proto'));
      await still(page);
      const seen = await walk(page);
      assert.deepStrictEqual(
        ids(seen),
        ALL.filter(id => id !== 'myra'),
      );
      for (const id of ['templates', 'wireframe'])
        assert.strictEqual(seen.find(s => s.id === id)?.targetId, 'tbMore', `${id} rings ···`);
      for (const id of ['tools', 'unsorted']) {
        const m = seen.find(s => s.id === id);
        assert.ok(m?.target && !overlaps(m.card, m.target), `${id}: the card is off its target`);
      }
    });
  },
);

if (failed.length) {
  console.error(failed.join('\n'));
  process.exit(1);
}
console.log('TOUR OK');

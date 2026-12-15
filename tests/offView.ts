// Cards more than a window from what the window shows are not drawn (data-offview, which the stylesheet makes
// visibility: hidden), and come back as the view moves near them. Nothing a person does may land on one that is hidden:
// Find's glide shows every card it passes, a selected or edited card is drawn wherever it is, and a picture of the window
// draws them all.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { bigBoard } from './fixtures/boards.ts';
import { cardsAtOnce } from './support/cardsAtOnce.ts';
import { checks } from './support/checks.ts';
import { launch, settle } from './support/launch.ts';
import { still } from './support/settled.ts';

declare global {
  interface Window {
    __sampled: () => { holes: string[]; samples: number; moved: boolean };
  }
}

// 25 columns of 260 and 16 rows of 220, so the board is 6500 wide and 3500 high: at zoom 1 in a 1440 by 900 window most of
// it is more than a window away. c393 is a plain note at x 4680, y 3300, and the only one with its word.
const FAR = 'c393';
const WORD = 'zqfarword';
const big = bigBoard(400, 0);
const one = big.cards.find(c => c.id === FAR);
assert.ok(one, 'the fixture has the far note');
one.text = `The ${WORD} is only on this note`;
const huge = { ...bigBoard(2000, 0), id: 'huge', name: 'Huge board' };

const l = await launch({ boards: [big, huge], open: 'big' });
const { page } = l;
await cardsAtOnce(page);

const view = (x: number, y: number, z = 1) =>
  page.evaluate(
    ({ x, y, z }) => {
      const v = window.__fenmyr.view;
      Object.assign(v, { x, y, z });
      window.__fenmyr.applyView();
    },
    { x, y, z },
  );

// each card: whether it is marked, and whether its box meets the window
type Row = { id: string; off: boolean; on: boolean };
const rows = (): Promise<Row[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#cards .card')].map(el => {
      const r = el.getBoundingClientRect();
      return {
        id: el.dataset.id ?? '',
        off: el.hasAttribute('data-offview'),
        on: r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight,
      };
    }),
  );
const offOf = async (id: string) => (await rows()).find(r => r.id === id)?.off;
const offCount = (p: Page = page) => p.evaluate(() => document.querySelectorAll('#cards .card[data-offview]').length);
// at rest: the view's last step is 300 ms old and its recount has run
const rest = () => settle(page);

// what the wide board shows, near the top left at zoom 1
await view(40, 40);
await rest();

// each check starts from there, whatever the one before left: Find open, a card selected or edited, hiding off
const c = checks({
  after: async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      window.__fenmyr.setOffView(true);
      window.__fenmyr.selectOnly([]);
    });
    await view(40, 40);
    await rest();
  },
});

await c.check('cards far from the window are marked and none that meets it is', async () => {
  const all = await rows();
  const off = all.filter(r => r.off),
    seen = all.filter(r => r.on);
  assert.ok(seen.length > 10, `some cards are in the window (${seen.length})`);
  assert.ok(off.length > 100, `many are marked (${off.length} of ${all.length})`);
  assert.deepStrictEqual(
    seen.filter(r => r.off).map(r => r.id),
    [],
    'a card whose box meets the window is drawn',
  );
  assert.strictEqual(await offOf(FAR), true, 'the far note is not drawn');
});

await c.check('panning far hides the cards left behind and draws the ones the window comes to', async () => {
  await view(-5800, -2700);
  await rest();
  const all = await rows();
  assert.strictEqual(all.find(r => r.id === 'c0')?.off, true, 'the card at the old place is not drawn');
  assert.strictEqual(all.find(r => r.id === FAR)?.off, false, 'the note the window came to is drawn');
  assert.deepStrictEqual(
    all.filter(r => r.on && r.off).map(r => r.id),
    [],
    'nothing in the window is hidden',
  );
  await view(40, 40);
  await rest();
  assert.strictEqual(await offOf('c0'), false, 'and back at the start the first card is drawn again');
  assert.strictEqual(await offOf(FAR), true, 'the far one is not');
});

await c.check(
  'Find on a word only a far note has draws every card the glide passes, and the note at the end',
  async () => {
    // Every few milliseconds, between two frames, look at which cards are in the window as it is drawn and which of them
    // are hidden. A card in the window and hidden is a hole in the picture; a window that never moved would prove nothing.
    await page.evaluate(() => {
      const seen = { holes: new Set<string>(), samples: 0, moved: false, first: '' };
      const look = () => {
        const here: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>('#cards .card')) {
          const r = el.getBoundingClientRect();
          if (r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight) {
            here.push(el.dataset.id ?? '');
            if (el.hasAttribute('data-offview')) seen.holes.add(el.dataset.id ?? '');
          }
        }
        seen.samples++;
        const key = here.join();
        seen.first ||= key;
        if (key !== seen.first) seen.moved = true;
      };
      let live = true;
      const loop = () => {
        if (!live) return;
        look();
        setTimeout(loop, 0);
      };
      loop();
      window.__sampled = () => {
        live = false;
        return { holes: [...seen.holes], samples: seen.samples, moved: seen.moved };
      };
    });
    await page.keyboard.press('Control+f');
    await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
    await page.fill('#mcInput', `/find ${WORD}`);
    await page.press('#mcInput', 'Enter');
    await page.waitForFunction(() => document.getElementById('findBar')?.checkVisibility());
    await still(page);
    await rest();
    const seen = await page.evaluate(() => window.__sampled());
    assert.ok(
      seen.samples > 20 && seen.moved,
      `the glide was watched (${seen.samples} looks, window moved: ${seen.moved})`,
    );
    assert.deepStrictEqual(seen.holes, [], 'no card was in the window and hidden at any look');
    const end = await page.evaluate(id => {
      const el = document.querySelector(`#cards [data-id="${id}"]`);
      return { off: el?.hasAttribute('data-offview'), cur: el?.classList.contains('find-cur') };
    }, FAR);
    assert.deepStrictEqual(
      end,
      { off: false, cur: true },
      'the note it found is drawn and outlined where the glide ends',
    );
    // Escape leaves the note it was on selected
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    await still(page);
    await view(40, 40);
    await rest();
  },
);

await c.check('a far card that is selected is drawn at once', async () => {
  assert.strictEqual(await offOf(FAR), true, 'it starts hidden');
  await page.evaluate(id => window.__fenmyr.selectOnly([id]), FAR);
  assert.strictEqual(await offOf(FAR), false, 'it is drawn the moment it is selected');
  await view(60, 60);
  await rest();
  assert.strictEqual(await offOf(FAR), false, 'and stays drawn while the view moves about and it is selected');
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await view(40, 40);
  await rest();
  assert.strictEqual(await offOf(FAR), true, 'it is hidden again once it is not selected and the view moves');
});

await c.check('editing a far card draws it, gives it the focus and keeps both while the view moves', async () => {
  assert.strictEqual(await offOf(FAR), true, 'it starts hidden');
  const focused = () =>
    page.evaluate(() => {
      const card = document.activeElement?.closest('#cards .card');
      return card instanceof HTMLElement ? (card.dataset.id ?? null) : null;
    });
  await page.evaluate(id => window.__fenmyr.startEdit(id), FAR);
  assert.strictEqual(await focused(), FAR, 'the focus is in the card');
  assert.strictEqual(await offOf(FAR), false, 'it is drawn');
  await view(80, 80);
  await rest();
  assert.strictEqual(await focused(), FAR, 'the focus stays after the view moves');
  assert.strictEqual(await offOf(FAR), false, 'and so does the card');
  // Escape from typing goes back to the card, which keeps it drawn while it has the focus, and a second one lets it go
  await page.keyboard.press('Escape');
  await still(page);
  await page.keyboard.press('Escape');
  await view(40, 40);
  await rest();
  assert.strictEqual(await offOf(FAR), true, 'once it is left it is hidden like the rest');
});

await c.check('a picture of the window draws every card, and the marks come back after it', async () => {
  const before = await offCount();
  assert.ok(before > 100, `cards are marked before it (${before})`);
  const taken = await page.evaluate(async () => {
    const marked = () => document.querySelectorAll('#cards .card[data-offview]').length;
    const during: number[] = [];
    let live = true;
    const watch = async () => {
      while (live) {
        if (document.body.classList.contains('picturing')) during.push(marked());
        await new Promise(r => requestAnimationFrame(r));
      }
    };
    const watching = watch();
    try {
      await window.Fenmyr.captureArea({ x: 0, y: 0, w: 40, h: 30 });
    } finally {
      live = false;
    }
    await watching;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { during, after: marked() };
  });
  assert.ok(taken.during.length > 0, 'the picture was taken with the window marked as picturing');
  assert.deepStrictEqual(
    taken.during.filter(n => n !== 0),
    [],
    'no card is marked while the picture is taken',
  );
  assert.strictEqual(taken.after, before, 'the same cards are marked again after it');
});

await c.check('turning hiding off draws every card and turning it on hides the far ones again', async () => {
  const before = await offCount();
  await page.evaluate(() => window.__fenmyr.setOffView(false));
  assert.strictEqual(await offCount(), 0, 'with it off no card is marked');
  await view(60, 60);
  await rest();
  assert.strictEqual(await offCount(), 0, 'and moving the view marks none');
  await page.evaluate(() => window.__fenmyr.setOffView(true));
  await view(40, 40);
  await rest();
  assert.strictEqual(await offCount(), before, 'with it on again the same cards are marked');
});

// A pass over the board: one that changes nothing, and one that flips most cards (the view jumps from one end to the other).
const time = (p: Page) =>
  p.evaluate(() => {
    const hook = window.__fenmyr,
      v = hook.view,
      home = { ...v };
    const per = (n: number, work: (i: number) => void) => {
      const t0 = performance.now();
      for (let i = 0; i < n; i++) work(i);
      return (performance.now() - t0) / n;
    };
    // the best of five runs, so a stray pause of the machine doesn't count
    const best = (work: (i: number) => void) => Math.min(...Array.from({ length: 5 }, () => per(100, work)));
    hook.recountOffView();
    const steady = best(() => hook.recountOffView());
    const flip = best(i => {
      Object.assign(v, i % 2 ? { x: -5800, y: -2700 } : { x: 40, y: 40 });
      hook.recountOffView();
    });
    Object.assign(v, home);
    hook.recountOffView();
    return { steady, flip };
  });

await c.check('a pass over 400 cards takes under 1 ms', async () => {
  const t = await time(page);
  assert.ok(
    t.steady < 1 && t.flip < 1,
    `a pass that changes nothing took ${t.steady.toFixed(3)} ms, one that flips most ${t.flip.toFixed(3)}`,
  );
});

await c.check('a pass over 2000 cards takes under 3 ms', async () => {
  await page.evaluate(() => window.__fenmyr.openBoard('huge'));
  await page.waitForFunction(() => document.querySelectorAll('#cards .card').length >= 2000);
  await settle(page);
  await view(40, 40);
  await rest();
  const t = await time(page);
  assert.ok(
    t.steady < 3 && t.flip < 3,
    `a pass that changes nothing took ${t.steady.toFixed(3)} ms, one that flips most ${t.flip.toFixed(3)}`,
  );
});

c.done();
await l.close();

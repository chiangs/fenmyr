// Asked to glide somewhere while it is still gliding elsewhere, the view comes to rest where it was last asked to go:
// from the Layers panel, from Find, whose count names the match in view, and from the zoom keys (#1335). Both asks are
// made inside one call to the page, no frame or two frames apart, so they land well inside a glide without a sleep.

import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const note = (id: string, x: number, y: number) => ({ id, type: 'note', x, y, w: 220, h: 120, body: `Match ${id}` });
const cards = [note('near', 40, 40), note('other', -4000, 3000), note('far', 4000, 3000)];
// on screen from the start, and just off its right edge; neither has the word Find is asked for
const seen = { ...note('seen', 600, 300), body: 'Seen' };
const edge = { ...note('edge', 1500, 300), body: 'Edge' };
const board = {
  id: 'b',
  name: 'Glides',
  cards: [...cards, seen, edge],
  links: [],
  tray: [],
  view: { x: 0, y: 0, z: 1 },
};
const l = await launch({ boards: [board], open: 'b', settings: { motion: true } });
const { page } = l;
const c = checks({ progress: true });

type View = { x: number; y: number; z: number };
type Ask = { click: string } | { key: string } | { focus: string };
const layer = (id: string): Ask => ({ click: `#layers > .ly[data-key="${id}"]` });
const focus = (id: string): Ask => ({ focus: `.card[data-id="${id}"]` });
const next: Ask = { click: '#fbNext' };
const prev: Ask = { click: '#fbPrev' };

const view = () => page.evaluate(() => ({ ...window.__fenmyr.view }));
const same = (p: View, q: View) =>
  Math.abs(p.x - q.x) < 0.01 && Math.abs(p.y - q.y) < 0.01 && Math.abs(p.z - q.z) < 0.0001;
const restsOn = async (want: View) => {
  const at = await view();
  assert.ok(same(at, want), `the view rests at ${JSON.stringify(at)}, not at ${JSON.stringify(want)}`);
};
const home = async () => {
  await page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 0, y: 0, z: 1 });
    window.__fenmyr.applyView();
  });
  await quiet(page);
};

// Asks for each in turn, `gap` frames apart, and waits for the view to rest. A glide that had ended before the next ask
// would pass whatever the code does, so that fails here.
async function ask(asks: Ask[], gap = 0, rest = true) {
  const under = await page.evaluate(
    async ({ asks, gap }) => {
      const under: number[] = [];
      for (const [i, a] of asks.entries()) {
        if (i) {
          for (let n = 0; n < gap; n++) await new Promise(r => requestAnimationFrame(r));
          under.push(window.__fenmyr.scriptMoving().length);
        }
        if ('key' in a) {
          document.body.dispatchEvent(
            new KeyboardEvent('keydown', { key: a.key, ctrlKey: true, bubbles: true, cancelable: true }),
          );
          continue;
        }
        const at = 'focus' in a ? a.focus : a.click,
          el = document.querySelector(at);
        if (!(el instanceof HTMLElement)) throw new Error(`nothing at ${at}`);
        if ('focus' in a) el.focus();
        else el.click();
      }
      return under;
    },
    { asks, gap },
  );
  assert.ok(
    under.every(n => n > 0),
    'the first glide had already ended when the next was asked for',
  );
  if (!rest) return;
  await quiet(page);
  const left = await page.evaluate(() => ({
    moving: document.getElementById('stage')?.classList.contains('moving'),
    scripts: window.__fenmyr.scriptMoving(),
  }));
  assert.deepStrictEqual(left, { moving: false, scripts: [] }, 'nothing is left moving');
}
const alone = async (a: Ask) => {
  await ask([a]);
  return view();
};

await quiet(page);
await home();
const onFar = await alone(layer('far'));
await home();
const onOther = await alone(layer('other'));

for (const gap of [0, 2]) {
  await c.check(`picking a second layer ${gap} frames after the first rests on the second`, async () => {
    assert.ok(!same(onFar, onOther), 'the two layers rest apart');
    await home();
    await ask([layer('far'), layer('other')], gap);
    await restsOn(onOther);
  });
}

await c.check('zooming in and straight back rests where it was, and nothing is left moving', async () => {
  await home();
  const before = await view();
  await ask([{ key: '=' }, { key: '0' }]);
  await restsOn(before);
});

await c.check('picking a layer that is on screen, before the glide to another moves it, stays with it', async () => {
  await home();
  const before = await view();
  await ask([layer('far'), layer('seen')]);
  await restsOn(before);
});

await c.check('picking the same layer again as its card comes into view still brings it to the middle', async () => {
  await home();
  const before = await view();
  const onEdge = await alone(layer('edge'));
  assert.ok(!same(before, onEdge), 'the card was off screen');
  await home();
  await ask([layer('edge')], 0, false);
  const under = await page.evaluate(async right => {
    while (right + window.__fenmyr.view.x > innerWidth - 60) await new Promise(r => requestAnimationFrame(r));
    const under = window.__fenmyr.scriptMoving().length;
    document.querySelector<HTMLElement>('#layers > .ly[data-key="edge"]')?.click();
    return under;
  }, edge.x + edge.w);
  assert.ok(under > 0, 'the glide had already ended when the layer was picked again');
  await quiet(page);
  await restsOn(onEdge);
});

await c.check('a card on screen that the keyboard reaches during a glide to another stays in view', async () => {
  await home();
  const before = await view();
  await page.keyboard.press('Tab'); // from here on a focus counts as the keyboard's
  await ask([focus('near')]);
  await home();
  await ask([focus('edge'), focus('seen')]);
  await restsOn(before);
});

await page.keyboard.press('Control+f');
await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
await page.fill('#mcInput', '/find Match');
await page.press('#mcInput', 'Enter');
await page.waitForSelector('#findBar:not([hidden])');
await quiet(page);
const count = () => page.textContent('#fbCount');
const first = await view();
await alone(next);
const third = await alone(next);
// back on the first match, whatever the check before left
const again = async () => {
  await home();
  await page.fill('#fbQ', '');
  await page.fill('#fbQ', 'Match');
  await quiet(page);
  assert.strictEqual(await count(), '1 of 3');
  await restsOn(first);
};

for (const gap of [0, 2]) {
  await c.check(`Find's next, then previous ${gap} frames later, rests on the first match`, async () => {
    await again();
    await ask([next, prev], gap);
    assert.strictEqual(await count(), '1 of 3');
    await restsOn(first);
  });
  await c.check(`Find's next twice, ${gap} frames apart, rests on the third match`, async () => {
    assert.ok(!same(first, third), 'the first and third matches rest apart');
    await again();
    await ask([next, next], gap);
    assert.strictEqual(await count(), '3 of 3');
    await restsOn(third);
  });
}

await l.close();
c.done();

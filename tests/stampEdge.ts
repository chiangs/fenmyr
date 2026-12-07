// A stamp's white edge and shadow are a stack of filters, and the compositor redoes a filter on every frame that anything
// inside the filtered element moves. A filter on the moving picture itself would draw it soft (a filtered layer is not
// sampled nearest-neighbour as it moves), so a stamp whose picture moves carries the filter on a copy of the picture that
// moves with it, and the sharp picture sits on top. This checks that nothing filtered has something moving inside it, that
// the copy and the picture stay together as they move, that the picture is unfiltered and not covered, and that a stamp that
// spins (its shadow would turn with it) and every stamp with Motion off are filtered whole, as they always were.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { launch } from './support/launch.ts';

const WAYS = ['wiggle', 'hop', 'shake', 'float', 'pulse', 'squish', 'spin'];
const stamp = (id: string, x: number, more: Record<string, unknown>) => ({
  id,
  type: 'stamp',
  x,
  y: 40,
  w: 90,
  h: 90,
  r: 0,
  color: 'white',
  ...more,
});
const cards = [
  ...WAYS.map((mv, i) => stamp(`mv-${mv}`, i * 120, { src: 'stamps/myra-love.png', mv })),
  // a way of moving the stylesheet has no animation for, which is drawn still
  stamp('unknown', 840, { src: 'stamps/myra-love.png', mv: 'jump' }),
  stamp('emoji', 960, { emoji: '🙂' }),
];
const board = { id: 'edge', name: 'Edge', cards, links: [], tray: [], view: { x: 60, y: 60, z: 1 } };

type Filtered = { what: string; own: number; below: number };
type Picture = { filtered: boolean; own: number };
type Look = { filtered: Filtered[]; pictures: Picture[] };
// the elements of a stamp that carry a filter, each with the animations on it and on what is inside it
const look = (page: Page, id: string) =>
  page.evaluate((cardId): Look => {
    const st = document.querySelector(`#cards [data-id="${cardId}"] .st`);
    if (!st) throw new Error(`no stamp ${cardId}`);
    const filtered = [st, ...st.querySelectorAll('*')]
      .filter(e => getComputedStyle(e).filter !== 'none')
      .map(e => {
        const own = e.getAnimations().length;
        return {
          what: `${e.localName}${[...e.classList].map(c => `.${c}`).join('')}`,
          own,
          below: e.getAnimations({ subtree: true }).length - own,
        };
      });
    const pictures = [...st.querySelectorAll('img')]
      .filter(e => e.getClientRects().length)
      .map(e => ({ filtered: getComputedStyle(e).filter !== 'none', own: e.getAnimations().length }));
    return { filtered, pictures };
  }, id);

const pauseAt = (page: Page, name: string, part: number) =>
  page.evaluate(
    ([n, at]) => {
      for (const a of document.getAnimations()) {
        const t = a.effect?.getComputedTiming();
        if (a instanceof CSSAnimation && a.animationName === n && t) {
          a.pause();
          a.currentTime = Number(t.delay) + Number(at) * Number(t.duration);
        }
      }
    },
    [name, part] as const,
  );

// the two pictures of a moving stamp: the one that carries the filter, and the sharp one on top
const pair = (page: Page, id: string) =>
  page.evaluate(cardId => {
    const imgs = [...document.querySelectorAll(`#cards [data-id="${cardId}"] .st img`)];
    const copy = imgs.find(e => getComputedStyle(e).filter !== 'none');
    const sharp = imgs.find(e => e !== copy);
    if (!copy || !sharp) return null;
    const box = (e: Element) => {
      const r = e.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    };
    return { copy: box(copy), sharp: box(sharp) };
  }, id);

// how much of the middle of a stamp is the picture and not the white of its edge, read from a screenshot
const inkShare = async (page: Page, id: string) => {
  const rect = await page.evaluate(cardId => {
    const r = document.querySelector(`#cards [data-id="${cardId}"] .st`)?.getBoundingClientRect();
    return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
  }, id);
  assert(rect, `stamp ${id} is on the board`);
  const png = await page.screenshot({ clip: rect });
  return page.evaluate(async b64 => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d');
    if (!ctx) return 0;
    ctx.drawImage(img, 0, 0);
    const [x0, y0] = [Math.round(c.width * 0.35), Math.round(c.height * 0.35)];
    const [w, h] = [Math.round(c.width * 0.3), Math.round(c.height * 0.3)];
    const px = ctx.getImageData(x0, y0, w, h).data;
    let ink = 0;
    for (let i = 0; i < px.length; i += 4) if (Math.min(px[i] ?? 255, px[i + 1] ?? 255, px[i + 2] ?? 255) < 200) ink++;
    return ink / (w * h);
  }, png.toString('base64'));
};

const running = (page: Page, name: string) =>
  page.waitForFunction(
    n => document.getAnimations().some(a => a instanceof CSSAnimation && a.animationName === n),
    name,
  );

// Motion on
{
  const l = await launch({ boards: [board], open: 'edge', settings: { motion: true, tilt: true } });
  const { page } = l;
  await running(page, 'mv-pulse');
  for (const way of WAYS.filter(w => w !== 'spin')) {
    const { filtered, pictures } = await look(page, `mv-${way}`);
    assert(filtered.length > 0, `${way}: the stamp still has its edge and shadow`);
    for (const f of filtered) {
      assert.strictEqual(
        f.below,
        0,
        `${way}: ${f.what} is filtered and something moves inside it, so it is redone every frame`,
      );
      assert(f.own > 0, `${way}: ${f.what} carries the filter and moves with the picture`);
    }
    // a filtered picture is drawn soft as it moves, so the sharp one is not the one with the filter
    assert.deepStrictEqual(
      pictures.map(p => [p.filtered, p.own > 0]).sort(),
      [
        [false, true],
        [true, true],
      ],
      `${way}: the picture moves unfiltered, and a filtered copy of it moves behind it`,
    );
  }

  // a spinning picture would turn the shadow with it: that stamp is filtered whole, the picture turning inside
  const spin = await look(page, 'mv-spin');
  assert.deepStrictEqual(
    spin.filtered.map(f => [f.what, f.own > 0]),
    [['div.st', false]],
    'a spinning stamp is filtered whole, and what is filtered does not itself turn',
  );
  assert.strictEqual(spin.pictures.length, 1, 'a spinning stamp has no copy');

  // the copy and the picture stay together as they move, so the edge follows the picture's outline
  await pauseAt(page, 'mv-pulse', 0);
  const rest = await pair(page, 'mv-pulse');
  for (const [way, part] of [
    ['pulse', 0.5],
    ['squish', 0.4],
    ['wiggle', 0.25],
    ['hop', 0.4],
  ] as const) {
    await pauseAt(page, `mv-${way}`, part);
    const both = await pair(page, `mv-${way}`);
    assert(both, `${way}: has a picture and its copy`);
    for (const [i, v] of both.copy.entries())
      assert(
        Math.abs(v - (both.sharp[i] ?? NaN)) < 0.01,
        `${way}: the copy is where the picture is (${both.copy} against ${both.sharp})`,
      );
    if (way === 'pulse')
      assert(
        Math.abs((both.copy[2] ?? 0) / (rest?.copy[2] ?? NaN) - 1.14) < 0.01,
        'at the top of its pulse the picture and its edge are 1.14 times as large as at the start',
      );
  }

  // an emoji stamp has no picture to copy. Its glyph's colours depend on the machine's fonts (CI's has no colour emoji),
  // so it is checked by what it holds, not by its pixels
  assert.strictEqual(
    await page.locator('#cards [data-id="emoji"] .st img').count(),
    0,
    'emoji: an emoji stamp has no copy of a picture',
  );
  // the picture is not covered by its copy, moving, still or of a motion nothing draws
  for (const id of ['mv-pulse', 'mv-squish', 'unknown'])
    assert(
      (await inkShare(page, id)) > 0.5,
      `${id}: the middle of the stamp is its picture, not the white of its edge`,
    );
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  await l.close();
}

// Motion off: nothing moves, and every stamp is filtered whole, drawn as it always was
{
  const l = await launch({ boards: [board], open: 'edge', settings: { motion: false, tilt: true } });
  const { page } = l;
  await page.waitForFunction(() => document.querySelector('#cards [data-id="mv-pulse"] .st'));
  for (const way of WAYS) {
    const { filtered, pictures } = await look(page, `mv-${way}`);
    assert.deepStrictEqual(
      filtered.map(f => [f.what, f.own, f.below]),
      [['div.st', 0, 0]],
      `${way}: with Motion off the stamp is filtered whole and nothing in it moves`,
    );
    assert.strictEqual(pictures.length, 1, `${way}: with Motion off the copy is not drawn`);
  }
  for (const id of ['mv-pulse', 'unknown'])
    assert((await inkShare(page, id)) > 0.5, `${id}: with Motion off the middle of the stamp is its picture`);
  await l.close();
}
console.log('stampEdge ok');

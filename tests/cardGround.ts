// In a raised look a card resting on a section with a colour is shaded from that section's fill, by the raised look's own
// formulas in either finish, instead of from the board's colour, in a light look and a dark one: the innermost section with a colour wins, a white
// or a sketch section is no ground, a card dragged in takes its new ground once it is let go, and one on a section that is given
// another colour follows it. Clear draws every card from the board's colour as before.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { FINISHES, type Finish, shadeFormula } from './support/finishShade.ts';
import { type Board, type Launched, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { type Rect, rect, still } from './support/settled.ts';

type Pixel = [number, number, number, number];
// the shade close in, and the wide soft layer of it
type Shade = { lo: Pixel; soft: Pixel };

const note = (id: string, x: number, y: number) => ({
  id,
  type: 'note',
  x,
  y,
  w: 220,
  h: 120,
  r: 0,
  color: 'white',
  text: id,
});
const section = (id: string, x: number, y: number, w: number, h: number, color: string, more = {}) => ({
  id,
  type: 'section',
  x,
  y,
  w,
  h,
  name: id,
  color,
  ...more,
});
const board: Board = {
  id: 'b',
  name: 'B',
  cards: [
    section('butter', 0, 0, 800, 600, 'butter'),
    section('white', 0, 800, 600, 400, 'white'),
    section('sketch', 700, 800, 600, 400, 'butter', { look: 'sketch' }),
    section('outer', 1400, 0, 1000, 1000, 'mint'),
    section('inner', 1460, 80, 500, 400, 'sky'),
    note('in', 80, 120),
    note('out', 900, 120),
    note('onWhite', 80, 900),
    note('onSketch', 780, 900),
    note('deep', 1520, 160),
    note('shallow', 1520, 700),
  ],
  links: [],
  tray: [],
  view: { x: 300, y: 120, z: 0.5 },
};

const open = async (settings: Record<string, unknown>) => {
  const l = await launch({ boards: [board], open: 'b', settings: { cardStyle: 'raised', ...settings } });
  await installPaint(l.page);
  await still(l.page);
  return l;
};

// the shade a card's paper is lifted with, as the pixels it paints
const shadeOf = (page: Page, id: string) =>
  page.evaluate(id => {
    const paper = document.querySelector(`.card[data-id="${id}"] > .card-paper`);
    if (!paper) throw new Error(`no card ${id}`);
    const parts: string[] = [];
    let depth = 0,
      from = 0;
    const list = getComputedStyle(paper).boxShadow;
    [...list].forEach((ch, i) => {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        parts.push(list.slice(from, i).trim());
        from = i + 1;
      }
    });
    parts.push(list.slice(from).trim());
    const colour = (size: string) => {
      const part = parts.find(p => p.endsWith(size));
      if (!part) throw new Error(`card ${id} has no shadow of ${size}: ${list}`);
      return window.__paint(part.slice(0, -size.length).trim());
    };
    return { lo: colour('1px 1px 6px 0px'), soft: colour('8px 8px 21px 0px') };
  }, id);

// the shade worked out from `of`: the board's colour, or a section's fill as its well paints it
const shadeFrom = (
  page: Page,
  of: { section: string } | 'board',
  mode: 0 | 1,
  finish: Finish = 'matte',
): Promise<Shade> => {
  // the soft shade is made from the close one, so both are worked out from the same fill
  const lo = shadeFormula('--lift-lo', mode, finish),
    soft = shadeFormula('--lift-lo-soft', mode, finish).replaceAll('var(--lift-lo)', lo);
  return page.evaluate(
    ({ of, lo, soft }) => {
      const glass = of === 'board' ? null : document.querySelector(`.card[data-id="${of.section}"] .sec-glass`);
      if (of !== 'board' && !glass) throw new Error('no section');
      const fill = glass
        ? getComputedStyle(glass).backgroundColor
        : getComputedStyle(document.body).getPropertyValue('--board');
      const paint = (f: string) => {
        const probe = document.createElement('i');
        probe.style.color = f.replaceAll('var(--board)', fill);
        document.body.append(probe);
        const painted = window.__paint(getComputedStyle(probe).color);
        probe.remove();
        return painted;
      };
      return { lo: paint(lo), soft: paint(soft) };
    },
    { of, lo, soft },
  );
};

const near = (a: Pixel, b: Pixel) => a.slice(0, 3).every((v, i) => Math.abs(v - (b[i] ?? 0)) <= 2);
const assertShade = (got: Shade, want: Shade, why: string) => {
  assert.ok(near(got.lo, want.lo), `${why}: the shade is ${got.lo}, ${want.lo} wanted`);
  assert.ok(near(got.soft, want.soft), `${why}: the soft shade is ${got.soft}, ${want.soft} wanted`);
};
const assertNotShade = (got: Shade, other: Shade, why: string) =>
  assert.ok(!near(got.lo, other.lo), `${why}: the shade is ${got.lo}, which it must not be`);

const c = checks();
let l: Launched | null = null;

for (const [look, settings, mode] of [
  ['Fog light', { theme: 'light', lightTheme: 'fog' }, 0],
  ['Fog dark', { theme: 'dark', darkTheme: 'fog' }, 1],
] as const) {
  for (const finish of FINISHES) {
    l = await open({ ...settings, matte: finish === 'matte' });
    const { page } = l;
    await c.check(
      `${look}, ${finish}: a card on a butter section is shaded from its fill, one off it from the board`,
      async () => {
        const fromBoard = await shadeFrom(page, 'board', mode, finish),
          fromButter = await shadeFrom(page, { section: 'butter' }, mode, finish);
        assertNotShade(fromButter, fromBoard, 'the butter section is not the board');
        assertShade(await shadeOf(page, 'in'), fromButter, 'the card on the section');
        assertShade(await shadeOf(page, 'out'), fromBoard, 'the card off it');
      },
    );
    await l.close();
  }
}

l = await open({ theme: 'light', lightTheme: 'fog' });
const { page } = l;
const centre = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

await c.check('a card dragged onto the section takes its ground once it is let go', async () => {
  const from = centre(await rect(page, '.card[data-id="out"]')),
    to = centre(await rect(page, '.card[data-id="butter"]'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  const during = await page.evaluate(() => document.querySelector<HTMLElement>('.card[data-id="out"]')?.dataset.ground);
  await page.mouse.up();
  await still(page);
  const inside = await page.evaluate(() => {
    const s = window.__fenmyr.curBoard().cards.find(c => c.id === 'butter'),
      n = window.__fenmyr.curBoard().cards.find(c => c.id === 'out');
    return (
      !!s && !!n && n.x + n.w / 2 > s.x && n.x + n.w / 2 < s.x + s.w && n.y + n.h / 2 > s.y && n.y + n.h / 2 < s.y + s.h
    );
  });
  assert.ok(inside, 'the card was dropped inside the section');
  assert.strictEqual(during, undefined, 'nothing is worked out while the card is being dragged');
  assertShade(
    await shadeOf(page, 'out'),
    await shadeFrom(page, { section: 'butter' }, 0),
    'the card dropped on the section',
  );
});

await c.check('a card on a section given another colour follows it', async () => {
  await page.evaluate(() => window.__fenmyr.selectOnly(['butter']));
  await still(page);
  await page.click('#selbar [data-pop="color"]');
  await page.click('#selbar [data-sc="mint"]');
  await still(page);
  const color = await page.evaluate(() => window.__fenmyr.curBoard().cards.find(c => c.id === 'butter')?.color);
  assert.strictEqual(color, 'mint', 'the section is mint');
  const fromMint = await shadeFrom(page, { section: 'butter' }, 0);
  assertNotShade(fromMint, await shadeFrom(page, 'board', 0), 'the mint section is not the board');
  assertShade(await shadeOf(page, 'in'), fromMint, 'the card on the recoloured section');
});

for (const [look, id] of [
  ['white', 'onWhite'],
  ['sketch', 'onSketch'],
] as const)
  await c.check(`a ${look} section is no ground`, async () => {
    assertShade(await shadeOf(page, id), await shadeFrom(page, 'board', 0), `the card on the ${look} section`);
  });

await c.check('in sections inside sections, the innermost with a colour is the ground', async () => {
  const fromSky = await shadeFrom(page, { section: 'inner' }, 0),
    fromMint = await shadeFrom(page, { section: 'outer' }, 0);
  assertNotShade(fromSky, fromMint, 'the two sections differ');
  assertShade(await shadeOf(page, 'deep'), fromSky, 'the card in the inner section');
  assertShade(await shadeOf(page, 'shallow'), fromMint, 'the card in the outer section only');
});
await l.close();

l = await open({ theme: 'light', lightTheme: 'clear' });
await c.check('Clear draws a card on a section with a colour as it draws one off it', async () => {
  const drawn = (id: string) =>
    l?.page.evaluate(id => {
      const el = document.querySelector(`.card[data-id="${id}"]`),
        paper = el?.querySelector('.card-paper');
      if (!el || !paper) throw new Error(`no card ${id}`);
      return { lo: getComputedStyle(el).getPropertyValue('--lift-lo'), shadow: getComputedStyle(paper).boxShadow };
    }, id);
  assert.deepStrictEqual(await drawn('in'), await drawn('out'), 'the two cards are lifted alike');
});
await l.close();

c.done();
console.log('CARD GROUND OK');

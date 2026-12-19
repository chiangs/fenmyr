// The runs one by one as a strip of dots, in a process prototype's Simulate tab on the AI pilot ideas flow at 1100 px and at a
// phone's 375: the "Half are done within" card has 20 dots over the middle run's figure, with the words the engine gives for a
// screen reader, and the middle run and the target marked where its scale puts them; with three changes tried, each column has
// its own strip, all on one scale and as tall as each other. Nothing sticks out of the page, no dot lies over another or over
// words, and the lines are told apart by more than colour. Screenshots go in the folder SIM_SHOTS names.
import assert from 'node:assert';
import type { Locator } from 'playwright';
import { columnFigures } from '../src/kit/process/views/simColumnFigures.ts';
import { DOTS, scaleOf } from '../src/kit/process/views/simDots.ts';
import { checks } from './support/checks.ts';
import { columns, LEGAL, LOW, SENT_BACK } from './support/simChanges.ts';
import { changesPage } from './support/simChangesPage.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, tab, click, cards, figures, pilots } = w;
const c = checks();
const { cols, column, settled, tryLegal, trySentBack, tryLow } = changesPage(w);

const typical = cards.first();
const dots = need(figures.cards[0]?.dots);
const target = need(pilots.target).hours;

// the strip in `where`, told from a chart of the waiting lines by its words
const STRIP = 'svg[role="img"][aria-label*="one dot each"]';

// a strip as drawn: its words, how many dots, where its marks are across it (0 at its left, 1 at its right), its height, and
// whether its marks are told apart by more than colour
const stripOf = (where: Locator) =>
  where.locator(STRIP).evaluate(svg => {
    const box = svg.getBoundingClientRect();
    const across = (mark: string) => {
      const line = svg.querySelector(`[data-mark="${mark}"]`);
      const r = line?.getBoundingClientRect();
      return r ? (r.left + r.width / 2 - box.left) / box.width : -1;
    };
    const look = (mark: string) => {
      const line = svg.querySelector(`[data-mark="${mark}"]`);
      return line
        ? `${line.getAttribute('stroke-dasharray') ?? 'solid'} ${line.getAttribute('stroke-width') ?? '1'}`
        : '';
    };
    return {
      words: svg.getAttribute('aria-label') ?? '',
      dots: svg.querySelectorAll('circle').length,
      middle: across('middle'),
      target: across('target'),
      looks: [look('middle'), look('target')],
      labels: [...svg.querySelectorAll('text')].map(t => t.textContent ?? ''),
      width: box.width,
      height: box.height,
    };
  });

// the dots that lie over another dot or over any words in `where`
async function crowded(where: Locator): Promise<string[]> {
  const dotted = await w.boxes(where.locator(`${STRIP} circle`));
  const words = await w.boxes(where.locator('h3, p, b, span:not(:has(*)), svg text'));
  const over = (a: (typeof dotted)[number], b: (typeof dotted)[number]) =>
    a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const onDots = dotted.flatMap((a, i) =>
    dotted
      .slice(i + 1)
      .filter(b => over(a, b))
      .map(() => `dot ${i} on a dot`),
  );
  const onWords = dotted.flatMap((a, i) => words.filter(b => over(a, b)).map(b => `dot ${i} on “${b.id}”`));
  return [...onDots, ...onWords];
}

const near = (got: number, want: number, width: number, why: string) =>
  assert.ok(Math.abs(got - want) * width <= 1.5, `${why}: at ${got}, not ${want}`);

try {
  await w.start();
  await w.open(raw('pilots'), 'AI pilot ideas');
  await w.widthTo(WIDE);
  await click(tab('Simulate'));
  await w.expectPage(w.given, 'nothing tried');

  await c.check('the typical time has 20 dots over the middle run, which a screen reader reads in words', async () => {
    const strip = await stripOf(typical);
    assert.strictEqual(strip.words, dots.words);
    assert.match(
      strip.words,
      /^20 of 100 runs, one dot each: from [\d.]+ to [\d.]+ weeks, half of them within 8\.6 weeks/,
    );
    assert.strictEqual(strip.dots, DOTS);
    const scale = scaleOf([dots.values], target);
    near(strip.middle, dots.middle / scale.top, strip.width, 'the middle run');
    near(strip.target, target / scale.top, strip.width, 'the target');
    assert.deepStrictEqual(strip.looks, ['solid 2', '4 3 1'], 'the middle run is solid and the target dashed');
    assert.ok(strip.labels.includes('middle run') && strip.labels.includes('target'), 'each line is named in words');
    // the strip comes after the range and before the middle run's figure
    const order = await typical.evaluate(li =>
      [...li.children].map(k => (k.querySelector('svg') ? 'dots' : k.textContent)),
    );
    assert.deepStrictEqual(order.slice(-2), ['dots', figures.cards[0]?.middle]);
    assert.deepStrictEqual(await crowded(typical), []);
    assert.strictEqual(await cards.locator(STRIP).count(), 1, 'only the typical time has dots');
    await w.shot(`dots-single-${WIDE}`);
  });

  await c.check('on a phone the strip is as wide as its card, and nothing sticks out', async () => {
    await w.widthTo(PHONE);
    const strip = await stripOf(typical);
    const card = need((await w.boxes(typical))[0]);
    assert.ok(strip.width >= card.right - card.left - 30, `the strip is ${strip.width} px wide`);
    assert.strictEqual(strip.dots, DOTS);
    assert.deepStrictEqual(await w.outside(), []);
    assert.strictEqual(await w.sideways(), false);
    assert.deepStrictEqual(await crowded(typical), []);
    await w.shot(`dots-single-${PHONE}`);
    await w.widthTo(WIDE);
  });

  await frame.getByRole('button', { name: 'Try a change', exact: true }).focus();
  await page.keyboard.press('Enter');
  await tryLegal();
  await settled();
  await trySentBack();
  await settled();
  await tryLow();
  await settled();
  const three = columns([LEGAL, SENT_BACK, LOW]);
  const each = three.dones.map((d, i) => columnFigures(need(d), three.end, i === 0 ? undefined : three.now));
  const scale = scaleOf(
    each.map(f => need(f.times?.dots).values),
    target,
  );

  const sameScale = async (why: string) => {
    const strips = await Promise.all(three.variants.map(v => stripOf(column(v.name))));
    strips.forEach((strip, i) => {
      const own = need(each[i]?.times?.dots);
      const name = three.variants[i]?.name;
      assert.strictEqual(strip.words, own.words, `${why}: ${name} reads its own runs`);
      assert.strictEqual(strip.dots, DOTS, `${why}: ${name} has 20 dots`);
      near(strip.middle, own.middle / scale.top, strip.width, `${why}: ${name}'s middle run on the shared scale`);
      near(strip.target, target / scale.top, strip.width, `${why}: ${name}'s target on the shared scale`);
    });
    assert.strictEqual(new Set(strips.map(s => s.height)).size, 1, `${why}: the strips are as tall as each other`);
    for (const v of three.variants) assert.deepStrictEqual(await crowded(column(v.name)), [], `${why}: ${v.name}`);
  };

  await c.check('with three changes tried, each column has its strip, all on one scale', async () => {
    assert.strictEqual(await cols.count(), three.variants.length);
    await sameScale('1100 px');
    const widths = await Promise.all(three.variants.map(v => stripOf(column(v.name))));
    assert.ok(
      widths.every(s => s.width >= 190),
      `the columns are about 220 px wide: ${widths.map(s => s.width)}`,
    );
    await w.shot(`dots-columns-${WIDE}`);
  });

  await c.check('on a phone each column is full width, its strip with it, and nothing sticks out', async () => {
    await w.widthTo(PHONE);
    // a strip is drawn again at its new width a frame after the page narrows, so its marks are read once they have moved
    await w.until(
      () =>
        sameScale('375 px').then(
          () => true,
          () => false,
        ),
      'the strips are drawn at 375 px',
    );
    await sameScale('375 px');
    assert.deepStrictEqual(await w.outside(), []);
    assert.strictEqual(await w.sideways(), false);
    await w.shot(`dots-columns-${PHONE}`);
    await w.widthTo(WIDE);
  });

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();

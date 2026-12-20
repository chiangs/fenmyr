// The runs one by one as a strip of dots, in a process prototype's Simulate tab on the AI pilot ideas flow at 1100 px and at a
// phone's 375: the "Half are done within" card has 20 dots over the middle run's figure, with the words the engine gives for a
// screen reader, the middle run marked where its scale puts it, and a line under the dots, in two lines at most, that says
// each is one run and that they are 20 of the 100 runs the page says it ran; no strip draws a target, which the "Meet the
// target" card keeps. With three changes tried, each column has its own strip, all on one scale and as tall as each other,
// and one line over the columns says what a dot is, not one under every strip. Nothing sticks out of the page, no dot lies
// over another or over words, and the middle run's line is named in words. Screenshots go in the folder SIM_SHOTS names.
import assert from 'node:assert';
import type { Locator } from 'playwright';
import { columnFigures } from '../src/kit/process/views/simColumnFigures.ts';
import { DOTS, scaleOf } from '../src/kit/process/views/simDots.ts';
import { checks } from './support/checks.ts';
import { columns, LEGAL, LOW, SENT_BACK } from './support/simChanges.ts';
import { changesPage } from './support/simChangesPage.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, tab, click, cards, figures } = w;
const c = checks();
const { cols, list, column, settled, tryLegal, trySentBack, tryLow } = changesPage(w);

const typical = cards.first();
const dots = need(figures.cards[0]?.dots);

// the strip in `where`, told from a chart of the waiting lines by its words
const STRIP = 'svg[role="img"][aria-label*="one dot each"]';

// a strip as drawn: its words, how many dots, every mark on it and where the middle run's is across it (0 at its left, 1 at its
// right), how it is drawn, its height, and the line under it, if it has one, with whether that is on show and below the dots,
// and how many lines it takes
const stripOf = (where: Locator) =>
  where.locator(STRIP).evaluate(svg => {
    const box = svg.getBoundingClientRect();
    const line = svg.querySelector('[data-mark="middle"]');
    const r = line?.getBoundingClientRect();
    const under = svg.nextElementSibling;
    const said = under instanceof HTMLElement ? under.getBoundingClientRect() : undefined;
    const shown = under instanceof HTMLElement ? getComputedStyle(under) : undefined;
    return {
      words: svg.getAttribute('aria-label') ?? '',
      dots: svg.querySelectorAll('circle').length,
      marks: [...svg.querySelectorAll('[data-mark]')].map(m => m.getAttribute('data-mark') ?? ''),
      middle: r ? (r.left + r.width / 2 - box.left) / box.width : -1,
      look: `${line?.getAttribute('stroke-dasharray') ?? 'solid'} ${line?.getAttribute('stroke-width') ?? '1'}`,
      labels: [...svg.querySelectorAll('text')].map(t => t.textContent ?? ''),
      width: box.width,
      height: box.height,
      caption: under instanceof HTMLElement ? under.innerText : '',
      captionLines: said && shown ? Math.round(said.height / Number.parseFloat(shown.lineHeight)) : 0,
      captionShown: !!said && said.width > 0 && said.height > 0 && shown?.visibility === 'visible',
      captionBelow: !!said && said.top >= box.bottom - 0.5,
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

// the number of runs the page says it ran: "run 100 times in this model"
const ranOnPage = async () =>
  Number(
    (
      await frame
        .locator('p', { hasText: /\brun \d+ times\b/ })
        .first()
        .innerText()
    ).match(/\brun (\d+) times\b/)?.[1],
  );

// a line that says what a dot is counts as the page does: as many dots as it says, out of the runs the page says it ran
const counts = async (line: string, dotsDrawn: number, why: string) => {
  assert.match(line, /^Each dot is one run: \d+ of the \d+, quickest to slowest\.$/, `${why}: the line`);
  const [shown, of] = (line.match(/: (\d+) of the (\d+),/) ?? []).slice(1).map(Number);
  assert.strictEqual(shown, dotsDrawn, `${why}: it says ${shown} dots, and ${dotsDrawn} are drawn`);
  assert.strictEqual(
    of,
    await ranOnPage(),
    `${why}: it says ${of} runs, and the page says it ran ${await ranOnPage()}`,
  );
};

// a strip draws the middle run and nothing else, and names no target
const plain = (strip: Awaited<ReturnType<typeof stripOf>>, why: string) => {
  assert.deepStrictEqual(strip.marks, ['middle'], `${why}: only the middle run is marked`);
  assert.deepStrictEqual(
    strip.labels.filter(t => /target/i.test(t)),
    [],
    `${why}: no target in the strip`,
  );
  assert.doesNotMatch(strip.words, /target/i, `${why}: nor in its words`);
  assert.strictEqual(strip.look, 'solid 2', `${why}: the middle run is a solid line`);
  assert.ok(strip.labels.includes('middle run'), `${why}: the line is named in words`);
};

// the line under a strip that stands alone: shown, below the dots, and as short as the card it is in allows
const lineUnder = (strip: Awaited<ReturnType<typeof stripOf>>, caption: string, most: number, why: string) => {
  assert.strictEqual(strip.caption, caption, `${why}: the line under it`);
  assert.ok(strip.captionShown, `${why}: the line shows`);
  assert.ok(strip.captionBelow, `${why}: and is under the dots`);
  assert.ok(strip.captionLines <= most, `${why}: the line is ${strip.captionLines} lines, over ${most}`);
};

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
      /^20 of 100 runs, one dot each: from [\d.]+ to [\d.]+ weeks, half of them within 8\.6 weeks\.$/,
    );
    assert.strictEqual(strip.dots, DOTS);
    const scale = scaleOf([dots.values]);
    near(strip.middle, dots.middle / scale.top, strip.width, 'the middle run');
    plain(strip, 'the single strip');
    lineUnder(strip, dots.caption, 2, 'the single strip');
    assert.strictEqual(strip.caption, 'Each dot is one run: 20 of the 100, quickest to slowest.');
    await counts(strip.caption, strip.dots, 'the single strip');
    // the strip comes after the range and before the middle run's figure
    const order = await typical.evaluate(li =>
      [...li.children].map(k => (k.querySelector('svg') ? 'dots' : k.textContent)),
    );
    assert.deepStrictEqual(order.slice(-2), ['dots', figures.cards[0]?.middle]);
    assert.deepStrictEqual(await crowded(typical), []);
    assert.strictEqual(await cards.locator(STRIP).count(), 1, 'only the typical time has dots');
    await w.shot(`dots-single-${WIDE}`);
  });

  await c.check('the target stays on the Meet the target card, which has no strip of its own', async () => {
    const meet = need(figures.cards.find(k => k.id === 'target'));
    const card = cards.filter({ hasText: meet.label });
    assert.strictEqual(await card.count(), 1, 'one Meet the target card');
    assert.strictEqual(await card.locator('svg').count(), 0, 'with no strip of its own');
    const words = await card.innerText();
    assert.ok(words.includes(meet.range), `its share, ${meet.range}, is on it`);
    assert.ok(words.includes(meet.note), `and its note, ${meet.note}`);
    assert.strictEqual(await cards.locator('[data-mark="target"]').count(), 0, 'no card draws a target line');
  });

  await c.check('on a phone the strip is as wide as its card, and nothing sticks out', async () => {
    await w.widthTo(PHONE);
    const strip = await stripOf(typical);
    const card = need((await w.boxes(typical))[0]);
    assert.ok(strip.width >= card.right - card.left - 30, `the strip is ${strip.width} px wide`);
    assert.strictEqual(strip.dots, DOTS);
    plain(strip, 'the single strip on a phone');
    lineUnder(strip, dots.caption, 2, 'the single strip on a phone');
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
  const scale = scaleOf(each.map(f => need(f.times?.dots).values));

  const sameScale = async (why: string) => {
    const strips = await Promise.all(three.variants.map(v => stripOf(column(v.name))));
    strips.forEach((strip, i) => {
      const own = need(each[i]?.times?.dots);
      const name = three.variants[i]?.name;
      assert.strictEqual(strip.words, own.words, `${why}: ${name} reads its own runs`);
      assert.strictEqual(strip.dots, DOTS, `${why}: ${name} has 20 dots`);
      near(strip.middle, own.middle / scale.top, strip.width, `${why}: ${name}'s middle run on the shared scale`);
      plain(strip, `${why}: ${name}`);
      assert.strictEqual(strip.caption, '', `${why}: ${name} has no line of its own under it`);
    });
    // what a dot is is said once, in a line over the columns that every strip is under
    const line = frame.getByText(need(each[0]?.times?.dots).caption, { exact: true });
    assert.strictEqual(await line.count(), 1, `${why}: said once on the page`);
    assert.ok(
      each.every(f => f.times?.dots?.caption === need(each[0]?.times?.dots).caption),
      `${why}: for every strip`,
    );
    const [said, over] = await Promise.all([line.boundingBox(), list.boundingBox()]);
    assert.ok(said && over && said.y + said.height <= over.y + 0.5, `${why}: the line is over the columns`);
    await counts(await line.innerText(), DOTS, why);
    assert.strictEqual(new Set(strips.map(s => s.height)).size, 1, `${why}: the strips are as tall as each other`);
    for (const v of three.variants) assert.deepStrictEqual(await crowded(column(v.name)), [], `${why}: ${v.name}`);
  };

  await c.check('with three changes tried, each column has its strip, all on one scale', async () => {
    assert.strictEqual(await cols.count(), three.variants.length);
    await sameScale('1100 px');
    for (const [i, v] of three.variants.entries()) {
      const meet = need(each[i]?.target);
      const words = await column(v.name).innerText();
      assert.ok(words.includes(meet.label) && words.includes(meet.value), `${v.name} keeps its “${meet.label}” row`);
    }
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

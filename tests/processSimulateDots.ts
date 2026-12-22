// Every case one by one as a strip of dots, in a process prototype's Simulate tab on the AI pilot ideas flow at 1100 px and at a
// phone's 375: the "Half are done within" card has 20 dots, each 1 in 20 of the ideas that finished in every run, with the
// words the engine gives for a screen reader, the line where half are done marked where its scale puts it and named "half",
// and a line under the dots, in two lines at most even in the narrowest card and the widest usual font, that says each is 1
// in 20 ideas, as many as are drawn, while the words say they are of the runs the page says it ran; the target is a dashed
// line named "target", where the scale puts it, with the dots that meet it, as many as the words give, left of it. With three
// changes tried, each column has its own strip, all on one scale, with the target on it, and as tall as each other, and one
// line over the columns says what a dot is, not one under every strip. Nothing sticks out of the page, no dot lies over
// another or over words, and both lines are named in words and told apart by more than colour. Screenshots go in the folder
// SIM_SHOTS names.
import assert from 'node:assert';
import type { Locator } from 'playwright';
import { DOTS } from '../src/kit/process/engine/overRuns.ts';
import { columnFigures } from '../src/kit/process/views/simColumnFigures.ts';
import { scaleOf } from '../src/kit/process/views/simDots.ts';
import { checks } from './support/checks.ts';
import { columns, LEGAL, LOW, SENT_BACK } from './support/simChanges.ts';
import { changesPage } from './support/simChangesPage.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, tab, click, cards, figures, pilots } = w;
const c = checks();
const { cols, list, column, settled, tryLegal, trySentBack, tryLow } = changesPage(w);

const typical = cards.first();
const dots = need(figures.cards[0]?.dots);
const target = need(pilots.target).hours;
// the dots whose time meets the target, which the strip draws left of its line
const meeting = (values: readonly number[]) => values.filter(h => h <= target).length;

// the strip in `where`, told from a chart of the waiting lines by its words
const STRIP = 'svg[role="img"][aria-label*=" dots, each "]';

// the least width a card's words have: its columns are 170 px at least (Simulate.tsx), less 12 px of padding and 1 px of
// border on each side
const NARROWEST = 144;

// The page's Tailwind gives a class its rule a moment after the class is drawn, so a strip is first drawn in a card with no
// style and again at each width the card takes as its rules arrive; and with --lag every change of style is held back a
// further 50 ms, so its box is the old width for that long after its width has changed. A strip is read once every class in
// its card has a rule, nothing in the page is moving, and it is as wide as the box it was drawn for, twice, a frame apart.
const drawn = (where: Locator) =>
  w.until(
    () =>
      where.locator(STRIP).evaluate(async svg => {
        const card = svg.closest('li') ?? svg;
        const ready = () => {
          const rules = [...document.styleSheets]
            .flatMap(sheet => [...sheet.cssRules])
            .map(rule => rule.cssText)
            .join('\n');
          const known = new Set(
            [...rules.matchAll(/\.((?:\\.|[\w-])+)/g)].map(m => (m[1] ?? '').replace(/\\(.)/g, '$1')),
          );
          const used = [card, ...card.querySelectorAll('[class]')].flatMap(el => [...el.classList]);
          const moving = document.getAnimations().some(a => a.effect?.getComputedTiming().endTime !== Infinity);
          const wide = svg.parentElement?.clientWidth ?? 0;
          return (
            used.every(name => known.has(name)) &&
            !moving &&
            wide > 0 &&
            svg.getAttribute('width') === String(wide) &&
            Math.abs(svg.getBoundingClientRect().width - wide) < 0.5
          );
        };
        const frame = () => new Promise<void>(done => requestAnimationFrame(() => done()));
        if (!ready()) return false;
        await frame();
        await frame();
        return ready();
      }),
    'the strip is drawn at the width of its box',
  );

// a strip as drawn: its words, how many dots, how many are left of the target's line, every mark on it and where the lines for
// half and the target are across it (0 at its left, 1 at its right), how they are drawn, its height, and the line under it, if
// it has one, with whether that is on show and below the dots, and how many lines it takes, in its card and in the narrowest
// one
const stripOf = async (where: Locator) => {
  await drawn(where);
  return where.locator(STRIP).evaluate((svg, narrowest) => {
    const box = svg.getBoundingClientRect();
    const mark = (name: string) => svg.querySelector(`[data-mark="${name}"]`);
    const across = (name: string) => {
      const r = mark(name)?.getBoundingClientRect();
      return r ? (r.left + r.width / 2 - box.left) / box.width : -1;
    };
    const strokeOf = (name: string) =>
      `${mark(name)?.getAttribute('stroke-dasharray') ?? 'solid'} ${mark(name)?.getAttribute('stroke-width') ?? '1'}`;
    const aim = across('target');
    const under = svg.nextElementSibling;
    const said = under instanceof HTMLElement ? under.getBoundingClientRect() : undefined;
    const shown = under instanceof HTMLElement ? getComputedStyle(under) : undefined;
    const linesOf = (height: number, look: CSSStyleDeclaration) =>
      Math.round(
        (height - Number.parseFloat(look.paddingTop) - Number.parseFloat(look.paddingBottom)) /
          Number.parseFloat(look.lineHeight),
      );
    // the same line in a box as wide as the narrowest card's words, out of the page's way
    const inNarrowest = () => {
      if (!(under instanceof HTMLElement)) return 0;
      const holder = document.createElement('div');
      holder.style.cssText = `position:absolute;visibility:hidden;width:${narrowest}px`;
      const copy = under.cloneNode(true);
      holder.append(copy);
      document.body.append(holder);
      const lines =
        copy instanceof HTMLElement ? linesOf(copy.getBoundingClientRect().height, getComputedStyle(copy)) : 0;
      holder.remove();
      return lines;
    };
    return {
      words: svg.getAttribute('aria-label') ?? '',
      dots: svg.querySelectorAll('circle').length,
      marks: [...svg.querySelectorAll('[data-mark]')].map(m => m.getAttribute('data-mark') ?? ''),
      left: [...svg.querySelectorAll('circle')].filter(
        d => (d.getBoundingClientRect().left + d.getBoundingClientRect().width / 2 - box.left) / box.width < aim,
      ).length,
      middle: across('middle'),
      target: aim,
      looks: [strokeOf('middle'), strokeOf('target')],
      labels: [...svg.querySelectorAll('text')].map(t => t.textContent ?? ''),
      width: box.width,
      height: box.height,
      caption: under instanceof HTMLElement ? under.innerText : '',
      captionLines: said && shown ? linesOf(said.height, shown) : 0,
      captionLinesNarrowest: inNarrowest(),
      captionShown: !!said && said.width > 0 && said.height > 0 && shown?.visibility === 'visible',
      captionBelow: !!said && said.top >= box.bottom - 0.5,
    };
  }, NARROWEST);
};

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

// what a strip says counts as the page does: the line under it says 1 in as many as are drawn, and its words, which a screen
// reader gets, say they are of the runs the page says it ran
const counts = async (line: string, words: string, dotsDrawn: number, why: string) => {
  assert.match(line, /^Each dot is 1 in \d+ ideas\.$/, `${why}: the line`);
  const shown = Number(line.match(/1 in (\d+) /)?.[1]);
  assert.strictEqual(shown, dotsDrawn, `${why}: it says 1 in ${shown}, and ${dotsDrawn} dots are drawn`);
  const of = Number(words.match(/ of the (\d+) runs: /)?.[1]);
  assert.strictEqual(
    of,
    await ranOnPage(),
    `${why}: the words say ${of} runs, and the page says it ran ${await ranOnPage()}`,
  );
};

// a strip draws the target's line and the line for half, the first dashed and the second solid, each named in words, with the
// dots that meet the target left of its line, and its words name the target
const marked = (strip: Awaited<ReturnType<typeof stripOf>>, own: readonly number[], why: string) => {
  assert.deepStrictEqual(strip.marks, ['target', 'middle'], `${why}: both lines are marked`);
  assert.deepStrictEqual(
    strip.looks,
    ['solid 2', '4 3 1'],
    `${why}: the line for half is solid and the target's dashed`,
  );
  assert.ok(strip.labels.includes('half') && strip.labels.includes('target'), `${why}: each line is named in words`);
  assert.match(strip.words, /, against a target of 6 weeks\.$/, `${why}: the words name the target`);
  assert.strictEqual(strip.left, meeting(own), `${why}: the dots that meet the target are left of its line`);
};

// the line under a strip that stands alone: shown, below the dots, and short enough for the card it is in and for the narrowest
// card, so that the font a machine falls back to, which is wider on some, doesn't make a note of it
const lineUnder = (strip: Awaited<ReturnType<typeof stripOf>>, caption: string, most: number, why: string) => {
  assert.strictEqual(strip.caption, caption, `${why}: the line under it`);
  assert.ok(strip.captionShown, `${why}: the line shows`);
  assert.ok(strip.captionBelow, `${why}: and is under the dots`);
  assert.ok(strip.captionLines <= most, `${why}: the line is ${strip.captionLines} lines, over ${most}`);
  assert.ok(
    strip.captionLinesNarrowest <= most,
    `${why}: the line is ${strip.captionLinesNarrowest} lines in a card ${NARROWEST} px wide, over ${most}`,
  );
};

try {
  await w.start();
  await w.open(raw('pilots'), 'AI pilot ideas');
  await w.widthTo(WIDE);
  await click(tab('Simulate'));
  await w.expectPage(w.given, 'nothing tried');

  await c.check('the typical time has 20 dots, each 1 in 20 ideas, which a screen reader reads in words', async () => {
    const strip = await stripOf(typical);
    assert.strictEqual(strip.words, dots.words);
    assert.match(
      strip.words,
      /^20 dots, each 1 in 20 ideas of the 100 runs: from [\d.]+ to [\d.]+ weeks, half of them within 8\.6 weeks, against a target of 6 weeks\.$/,
    );
    assert.strictEqual(strip.dots, DOTS);
    const scale = scaleOf([dots.values], target);
    near(strip.middle, dots.middle / scale.top, strip.width, 'the line for half');
    assert.strictEqual(target / 24, 42, 'the pilots’ target is 6 weeks, 42 days');
    near(strip.target, target / scale.top, strip.width, 'the target, at 42 days on the scale');
    marked(strip, dots.values, 'the single strip');
    assert.strictEqual(strip.left, 5, 'five of the 20 dots meet it');
    lineUnder(strip, dots.caption, 2, 'the single strip');
    assert.strictEqual(strip.caption, 'Each dot is 1 in 20 ideas.');
    await counts(strip.caption, strip.words, strip.dots, 'the single strip');
    // the strip comes after the range and before the middle run's figure
    const order = await typical.evaluate(li =>
      [...li.children].map(k => (k.querySelector('svg') ? 'dots' : k.textContent)),
    );
    assert.deepStrictEqual(order.slice(-2), ['dots', figures.cards[0]?.middle]);
    assert.deepStrictEqual(await crowded(typical), []);
    assert.strictEqual(await cards.locator(STRIP).count(), 1, 'only the typical time has dots');
    assert.strictEqual(
      await cards.locator('[data-mark="target"]').count(),
      1,
      'and so only its strip draws the target',
    );
    await w.shot(`dots-single-${WIDE}`);
  });

  await c.check('the Meet the target card keeps its share and has no strip of its own', async () => {
    const meet = need(figures.cards.find(k => k.id === 'target'));
    const card = cards.filter({ hasText: meet.label });
    assert.strictEqual(await card.count(), 1, 'one Meet the target card');
    assert.strictEqual(await card.locator('svg').count(), 0, 'with no strip of its own');
    const words = await card.innerText();
    assert.ok(words.includes(meet.range), `its share, ${meet.range}, is on it`);
    assert.ok(words.includes(meet.note), `and its note, ${meet.note}`);
  });

  await c.check('on a phone the strip is as wide as its card, and nothing sticks out', async () => {
    await w.widthTo(PHONE);
    const strip = await stripOf(typical);
    const card = need((await w.boxes(typical))[0]);
    assert.ok(strip.width >= card.right - card.left - 30, `the strip is ${strip.width} px wide`);
    assert.strictEqual(strip.dots, DOTS);
    marked(strip, dots.values, 'the single strip on a phone');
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
  const scale = scaleOf(
    each.map(f => need(f.times?.dots).values),
    target,
  );

  const sameScale = async (why: string) => {
    const strips = await Promise.all(three.variants.map(v => stripOf(column(v.name))));
    strips.forEach((strip, i) => {
      const own = need(each[i]?.times?.dots);
      const name = three.variants[i]?.name;
      assert.strictEqual(strip.words, own.words, `${why}: ${name} reads its own cases`);
      assert.strictEqual(strip.dots, DOTS, `${why}: ${name} has 20 dots`);
      near(strip.middle, own.middle / scale.top, strip.width, `${why}: ${name}'s line for half on the shared scale`);
      near(strip.target, target / scale.top, strip.width, `${why}: ${name}'s target on the shared scale`);
      marked(strip, own.values, `${why}: ${name}`);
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
    for (const strip of strips) await counts(await line.innerText(), strip.words, DOTS, why);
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

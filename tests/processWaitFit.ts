// Where the pills of the waits on a process's cards stand and what they cover, on the AI pilot ideas board, drawn as a lane (a
// section) for each team with its one step inside. A pill rests on one line, the wait in line. Where the team doesn't meet, the
// hours before its day begins come on a line of their own, under the wait in line and over the middle run's wait, when the card is
// pointed at or chosen, and not before, since a pill of two lines at rest would cover its lane's name tab. A pill grows upward from
// the card's top edge, so none of its lines is over its card's title, and at rest none is over a lane's name tab by more than the pill
// of one line was. WAIT_SHOTS names a folder for screenshots of the board, light and dark, at its fullest zoom, at half of it and at
// its least, with the card of Legal's step pointed at too.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { quiet } from './support/settled.ts';
import { simWorld } from './support/simWorld.ts';
import { LANES, waitBoard } from './support/waitBoard.ts';

const w = await simWorld();
const { page } = w;
const c = checks();
const board = waitBoard(w);
const { expected, setView, setSize, pointAt } = board;
const shots = process.env.WAIT_SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });

// How far a pill may go into its lane's name tab at 100%, in px. The pill of one line, which stood alone on its card's top edge
// before the hours before the day began were added to it, went 6 px into the tab: this check's own figure for every pill of this
// board on origin/feat/sim-trust, whose pill is 12 px above its card where the tab's bottom is 6 px below the card's top. The
// 0.05 is for the browser's rounding.
const LIMIT_OVER_TAB = 6.05;

// the pills over the words that name their card, a note's title or a section's name, with the pill's bottom and the title's top. A
// note's title runs across its card, so a pill clears it when its lower edge is above the title's top; a section's name is a tab
// at its left, scaled to stay readable, which a pill at its right doesn't meet at the zooms this reads (at the board's least the
// Governance board's own mark does, as it did before the day line).
const overTitles = () =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#cards .card > .wait-mark')].flatMap(m => {
      const card = m.parentElement;
      const title = card?.querySelector('.note-title, .sec-name .text');
      if (!card || !title) return [{ id: card?.dataset.id ?? '', pill: 0, title: 0 }];
      const [pill, text] = [m.getBoundingClientRect(), title.getBoundingClientRect()];
      const meets =
        pill.left < text.right && pill.right > text.left && pill.bottom > text.top && pill.top < text.bottom;
      return meets ? [{ id: card.dataset.id ?? '', pill: pill.bottom, title: text.top }] : [];
    }),
  );

// how far each pill goes into a lane's name tab it is across from, with the number of tabs there are to meet
const overTabs = () =>
  page.evaluate(() => {
    const tabs = [...document.querySelectorAll<HTMLElement>('#cards .card.section .sec-name')];
    const over = [...document.querySelectorAll<HTMLElement>('#cards .card > .wait-mark')].flatMap(m => {
      const pill = m.getBoundingClientRect();
      return tabs.flatMap(tab => {
        const t = tab.getBoundingClientRect();
        const depth = Math.min(pill.bottom, t.bottom) - Math.max(pill.top, t.top);
        const across = pill.left < t.right && pill.right > t.left;
        return across && depth > 0 ? [{ pill: m.parentElement?.dataset.id ?? '', depth }] : [];
      });
    });
    return { tabs: tabs.length, over };
  });

try {
  await w.start();
  await board.open();
  await board.simulate();

  await c.check(
    'a pill rests on one line: the hours before a team’s day begins are not shown with no pointer',
    async () => {
      await page.mouse.move(5, 5);
      const day = await page.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll<HTMLElement>('#cards .card > .wait-mark > .wm-day')].map(d => [
            d.parentElement?.parentElement?.dataset.id ?? '',
            { display: getComputedStyle(d).display, height: d.getBoundingClientRect().height },
          ]),
        ),
      );
      for (const id of ['triage-step', 'assessment-step', 'security-step', 'legal-step'])
        assert.deepStrictEqual(day[id], { display: 'none', height: 0 }, id);
      assert.deepStrictEqual(
        day['board-step'],
        { display: 'none', height: 0 },
        'the board meets, so it has none to show',
      );
    },
  );

  await c.check(
    'the hours before a team’s day begins show under the wait in line, with the pointer on its card or with it chosen',
    async () => {
      // the words of each line of a pill, and where each stands, top to bottom
      const lines = (id: string) =>
        page.evaluate(i => {
          const pill = document.querySelector<HTMLElement>(`#cards [data-id="${i}"] > .wait-mark`);
          const of = (cls: string) => {
            const l = pill?.querySelector<HTMLElement>(`:scope > ${cls}`);
            const r = l?.getBoundingClientRect();
            return { text: l?.textContent ?? '', top: r?.top ?? 0, height: r?.height ?? 0 };
          };
          return { shown: of('span:first-child'), day: of('.wm-day'), more: of('.wm-more') };
        }, id);
      const begins = /^and \S+ to \S+ hours for the day to begin$/;
      const rest = await lines('triage-step');
      await pointAt('triage-step');
      const pointed = await lines('triage-step');
      assert.strictEqual(rest.day.height, 0, 'at rest it is not shown');
      assert.match(pointed.day.text, begins, 'pointed at');
      assert.ok(pointed.day.height > 0, 'pointed at, it shows');
      await page.mouse.move(5, 5);
      await page.evaluate(() => window.__fenmyr.selectOnly(['triage-step', 'legal-step', 'board-step']));
      await quiet(page, { motion: false });
      for (const id of ['triage-step', 'legal-step']) {
        const l = await lines(id);
        assert.match(l.day.text, begins, `${id} chosen`);
        assert.ok(l.day.height > 0, `${id}: the day line shows when it is chosen`);
        // the lines of a pill stand one under another: the wait in line, the hours before the day, then the middle run
        assert.ok(Math.abs(l.day.top - (l.shown.top + l.shown.height)) < 1, `${id}: ${JSON.stringify(l)}`);
        assert.ok(Math.abs(l.more.top - (l.day.top + l.day.height)) < 1, `${id}: ${JSON.stringify(l)}`);
      }
      const meets = await lines('board-step');
      assert.deepStrictEqual(
        [meets.day.text, meets.day.height],
        ['', 0],
        'the board meets, so it has none, even chosen',
      );
      await page.evaluate(() => window.__fenmyr.selectOnly([]));
      await quiet(page, { motion: false });
      assert.strictEqual(await page.locator('#cards .card.sel').count(), 0, 'the selection is gone');
    },
  );

  await c.check(
    'no pill is over the title of its card, with the pointer away or with the hover line shown',
    async () => {
      await page.mouse.move(5, 5);
      assert.deepStrictEqual(await overTitles(), [], 'pointer away');
      // a selected card shows its middle run's line too, as pointing at it does: every card with a pill, selected
      await page.evaluate(ids => window.__fenmyr.selectOnly(ids), [...expected.keys()]);
      await quiet(page, { motion: false });
      assert.strictEqual(
        await page.locator('#cards .card.sel > .wait-mark').count(),
        expected.size,
        'all are selected',
      );
      const more = await page
        .locator('#cards .card.sel > .wait-mark .wm-more:not([hidden])')
        .evaluateAll(l => l.filter(e => e.getBoundingClientRect().height > 0).length);
      assert.ok(more > 0, 'the hover line is shown');
      assert.deepStrictEqual(await overTitles(), [], 'with the hover line shown');
      await page.evaluate(() => window.__fenmyr.selectOnly([]));
      await quiet(page, { motion: false });
      assert.strictEqual(await page.locator('#cards .card.sel').count(), 0, 'the selection is gone');
    },
  );

  // The deepest the pill of one line went into a lane's name tab at 100%, which is the most a pill at rest may: LIMIT_OVER_TAB.
  await c.check(
    'with the pointer away no pill is over a lane’s name tab by more than a pill of one line was',
    async () => {
      await page.mouse.move(5, 5);
      // 100% of a board of 1300 px, drawn whole
      await setSize(1600, 1500);
      await setView(10, 50, 1);
      await quiet(page);
      const { tabs, over } = await overTabs();
      await setSize(1500, 1100);
      await setView(40, 40, 0.8);
      await quiet(page);
      assert.strictEqual(tabs, LANES.length, 'every lane has its name tab drawn');
      const deepest = Math.max(0, ...over.map(o => o.depth));
      assert.ok(deepest <= LIMIT_OVER_TAB, `the deepest is ${deepest} px: ${JSON.stringify(over)}`);
    },
  );

  // For looking at: just the board, light and dark, at its fullest zoom, at half of it and at its least, with the card of Legal's
  // step pointed at too. The least zoom is MIN_ZOOM in canvas/handles.ts, which a test with no page can't import. The middle
  // one is in a window of 1100 px, where the board has the least room it is shown in (narrower, it folds).
  if (shots) {
    const pane = page.locator('[data-p="canvas"]');
    const dark = () => page.evaluate(() => document.body.classList.contains('dark'));
    for (const look of ['light', 'dark']) {
      // ⌥D switches the theme as a person does
      if ((await dark()) !== (look === 'dark')) await page.keyboard.press('Alt+d');
      await quiet(page);
      assert.strictEqual(await dark(), look === 'dark', `the board is ${look}`);
      for (const [name, width, height, z] of [
        ['full', 1600, 1500, 1],
        ['half', 1100, 900, 0.5],
        ['least', 1100, 900, 0.15],
      ] as const) {
        await setSize(width, height);
        const box = await pane.boundingBox();
        assert.ok(box, 'the board shows');
        await setView(10, 50, z);
        await quiet(page);
        await page.screenshot({ path: path.join(shots, `waits-${look}-${name}.png`), clip: box });
        await pointAt('legal-step');
        await quiet(page, { motion: false });
        await page.screenshot({ path: path.join(shots, `waits-${look}-${name}-pointed.png`), clip: box });
        await page.mouse.move(5, 5);
      }
    }
  }
} finally {
  await w.close();
}
c.done();

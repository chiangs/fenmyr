// After Simulate, the cards a process was drawn on say how long its cases wait there. On the AI pilot ideas board, drawn as a
// lane (a section) for each team with its one step inside, each step that waits shows a pill with the words the engine's
// runs give, its lane saying nothing more, since the wait is the same, but that its line piles up where it does: Legal's and
// the Governance board's, standing out as their lines keep growing. The middle run's wait shows when the card is pointed at. The
// pills sit on their cards' top edges at any pan and zoom and through a redraw, take no press, hide and come back from the
// preview bar's button, and go when the preview is built again. They are drawn and never saved: the board's file and its count of
// changes are the same after them, and they are nowhere in the board. Waits the frame sends that Fenmyr can't read are refused
// with a line in the preview's log. What a pill covers is in tests/processWaitFit.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { quiet } from './support/settled.ts';
import { simWorld } from './support/simWorld.ts';
import { cards, waitBoard } from './support/waitBoard.ts';

const w = await simWorld();
const { page, tab, click, until } = w;
const c = checks();
const board = waitBoard(w);
const { expected, marks, setView, pointAt } = board;
const button = page.locator('[data-pv="waits"]');
const drawn = () =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#cards .card > .wait-mark')].map(m => ({
      id: m.parentElement?.dataset.id ?? '',
      shown: m.firstElementChild?.textContent ?? '',
      day: m.querySelector(':scope > .wm-day')?.textContent ?? '',
      more: m.lastElementChild?.textContent ?? '',
      growing: m.classList.contains('grows'),
    })),
  );
// every file the app keeps and every file of the repo but git's own, with what it holds
const files = (...dirs: string[]): Record<string, string> =>
  Object.fromEntries(
    dirs.flatMap(dir =>
      fs
        .readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .map(f => path.join(dir, f))
        .filter(f => !f.includes(`${path.sep}.git${path.sep}`) && fs.statSync(f).isFile())
        .map(f => [f, fs.readFileSync(f, 'utf8')]),
    ),
  );
const saves = () => page.evaluate(() => window.__fenmyr.saves().changes);
// where each pill sits on its card: its middle across within the card, and across the card's top edge
const onTheirCards = () =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#cards .card > .wait-mark')].flatMap(m => {
      const card = m.parentElement?.getBoundingClientRect();
      const r = m.getBoundingClientRect();
      const mid = (r.left + r.right) / 2;
      const ok = card && mid > card.left && mid < card.right && r.top < card.top && r.bottom > card.top;
      return ok ? [] : [m.parentElement?.dataset.id ?? ''];
    }),
  );

try {
  await w.start();
  const opened = await board.open();
  const repo = path.resolve(opened.flowFile, '../../../..');
  const [before, changes] = [files(path.join(w.l.data, 'fenmyr'), repo), await saves()];

  await c.check('before a simulation no card has a wait and the bar has no button for them', async () => {
    assert.strictEqual(await marks.count(), 0);
    assert.ok(await button.isHidden());
  });

  await board.simulate();

  await c.check(
    'each lane and step that waits says so, in the words of the runs, the growing lines standing out',
    async () => {
      assert.deepStrictEqual(
        await drawn(),
        cards.flatMap(card => {
          const m = expected.get(card.id);
          return m ? [{ id: card.id, ...m }] : [];
        }),
      );
      const got = new Map((await drawn()).map(m => [m.id, m]));
      // each lane holds one step, whose wait is the lane's: said once, on the step
      for (const lane of ['triage-team', 'assessment-team', 'security-team']) assert.ok(!got.has(lane), lane);
      assert.match(got.get('triage-step')?.shown ?? '', /^Waits \S+ to \S+ hours$/);
      assert.deepStrictEqual(
        [got.get('legal-team')?.shown, got.get('legal-team')?.more, got.get('legal-step')?.shown],
        ['Piles up', '', 'Piles up: waits 1.3 to 4.6 weeks'],
        'a lane whose line grows still says so',
      );
      assert.strictEqual(got.get('governance-board')?.shown, 'Piles up');
      assert.strictEqual(got.get('legal-step')?.growing, true);
      assert.strictEqual(got.get('triage-step')?.growing, false);
      assert.ok(!got.has('detail-step') && !got.has('legal-load'), 'a card nothing waits at has none');
      const colours = await page.evaluate(() => {
        const of = (id: string) => {
          const m = document.querySelector(`[data-id="${id}"] > .wait-mark`);
          return m ? getComputedStyle(m).backgroundColor : '';
        };
        return { grows: of('legal-step'), calm: of('triage-step') };
      });
      assert.notStrictEqual(colours.grows, colours.calm, 'a growing line’s pill has its own colour');
    },
  );

  await c.check('the button in the preview bar is there and on', async () => {
    assert.ok(await button.isVisible());
    assert.strictEqual(await button.getAttribute('aria-pressed'), 'true');
  });

  await c.check('the middle run’s wait shows when the card is pointed at', async () => {
    const more = page.locator('[data-id="security-step"] > .wait-mark .wm-more');
    assert.ok(await more.isHidden());
    await pointAt('security-step');
    await more.waitFor();
    assert.strictEqual(await more.textContent(), expected.get('security-step')?.more);
    await page.mouse.move(5, 5);
  });

  await c.check('a pill takes no press: the card under it gets it', async () => {
    const hit = await page.evaluate(() => {
      const m = document.querySelector<HTMLElement>('[data-id="legal-step"] > .wait-mark');
      const r = m?.getBoundingClientRect();
      if (!m || !r) return 'no pill';
      const under = document.elementFromPoint(r.left + r.width / 2, r.bottom - 2);
      return getComputedStyle(m).pointerEvents === 'none' && !m.contains(under) ? '' : 'the pill';
    });
    assert.strictEqual(hit, '');
  });

  await c.check('they sit on their cards at any pan and zoom, and through a redraw of the board', async () => {
    assert.deepStrictEqual(await onTheirCards(), []);
    for (const [x, y, z] of [
      [300, -200, 1.4],
      [-100, 60, 0.45],
    ] as const) {
      await setView(x, y, z);
      await quiet(page);
      assert.deepStrictEqual(await onTheirCards(), [], `at ${z}`);
    }
    await page.evaluate(() => window.__fenmyr.renderAll());
    assert.strictEqual(await marks.count(), expected.size, 'a redraw keeps them');
    await setView(40, 40, 0.8);
    await quiet(page);
  });

  await c.check('the button hides them and shows them again', async () => {
    await button.click();
    await until(async () => (await marks.count()) === 0, 'they hide');
    assert.strictEqual(await button.getAttribute('aria-pressed'), 'false');
    await page.evaluate(() => window.__fenmyr.renderAll());
    assert.strictEqual(await marks.count(), 0, 'a redraw keeps them hidden');
    await button.click();
    await until(async () => (await marks.count()) === expected.size, 'they come back');
    assert.strictEqual(await button.getAttribute('aria-pressed'), 'true');
  });

  await c.check(
    'waits the frame sends that Fenmyr can’t read are refused with a line, and the marks stay',
    async () => {
      const handle = await page.locator('#pr-preview iframe').elementHandle();
      const f = await handle?.contentFrame();
      assert.ok(f, 'the preview has a frame');
      await f.evaluate(() =>
        parent.postMessage({ fenmyrPreview: true, type: 'waits', waits: { steps: 'triage' } }, '*'),
      );
      await until(
        async () =>
          (await page.locator('.pv-log').innerText()).includes('The preview sent waits that Fenmyr couldn’t read'),
        'the log says why',
      );
      assert.strictEqual(await marks.count(), expected.size);
    },
  );

  await c.check('they are drawn, never saved: the board, its file and its changes are as they were', async () => {
    await quiet(page);
    assert.strictEqual(await saves(), changes, 'no change was counted, so none was saved or put in undo');
    assert.ok(
      Object.keys(before).some(f => f.endsWith('fenmyr/boards/Pilots1.json')),
      'the board’s file is among them',
    );
    assert.deepStrictEqual(
      files(path.join(w.l.data, 'fenmyr'), repo),
      before,
      'every file of the app and the repo is as it was',
    );
    const inBoard = await page.evaluate(() => JSON.stringify(window.__fenmyr.curBoard()));
    assert.ok(!inBoard.includes('Waits ') && !inBoard.includes('Piles up'), 'nothing of them is in the board');
  });

  await c.check('building the preview again clears them, and the button goes', async () => {
    await w.rebuild('AI pilot ideas');
    await until(async () => (await marks.count()) === 0, 'they go');
    assert.ok(await button.isHidden());
  });

  await c.check('a simulation of the new build puts them back', async () => {
    await click(tab('Simulate'));
    await until(async () => (await marks.count()) === expected.size, 'they are back');
  });
} finally {
  await w.close();
}
c.done();

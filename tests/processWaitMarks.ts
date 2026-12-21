// After Simulate, the cards a process was drawn on say how long its cases wait there. On the AI pilot ideas board, drawn as a
// lane (a section) for each team with its one step inside, each step that waits shows a pill with the words the engine's
// runs give, its lane saying nothing more, since the wait is the same, but that its line piles up where it does: Legal's and
// the Governance board's, standing out as their lines keep growing. A pill leads with the wait in line and says the hours before
// its team's day begins on a line of its own, always shown, where the team doesn't meet. The middle run's wait in line shows when
// the card is pointed at. The pills sit on their cards' top edges at any pan and zoom and through a redraw, grow upward so no
// line of one is over its card's title, take no press, hide and come back from the preview bar's button, and go when the preview
// is built again. They are drawn and never saved: the board's file and its count of changes are the same after them, and they are
// nowhere in the board. Waits the frame sends that Fenmyr can't read are refused with a line in the preview's log. WAIT_SHOTS
// names a folder for screenshots of the board, at its fullest and least zoom, light and dark.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { waitFacts } from '../src/kit/process/views/waitFacts.ts';
import type { Card } from '../src/shared/model.ts';
import { readSimWaits, waitMarks } from '../src/shared/simWaits.ts';
import { checks } from './support/checks.ts';
import { quiet } from './support/settled.ts';
import { note, section } from './support/simCards.ts';
import { pilotsRaw } from './support/simPilots.ts';
import { simWorld } from './support/simWorld.ts';

const w = await simWorld();
const { page, tab, click, until, headline, busy } = w;
const c = checks();
const shots = process.env.WAIT_SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });

// a lane for each team, with its step and what it can take inside, and the rest of the flow's cards beside them
const LANES: [string, string, string, string][] = [
  ['triage-team', 'Triage team', 'triage-step', 'triage-load'],
  ['assessment-team', 'Assessment team', 'assessment-step', 'assessment-load'],
  ['security-team', 'Security', 'security-step', 'security-load'],
  ['legal-team', 'Legal', 'legal-step', 'legal-load'],
  ['governance-board', 'Governance board', 'board-step', 'board-meets'],
];
const REST = ['goal', 'intake', 'detail-step', 'approved-end', 'declined-end', 'triage-sent-back'];
const cards: Card[] = [
  ...LANES.flatMap(([lane, name, step, load], i) => [
    { ...section(lane, name), x: 0, y: i * 260, w: 640, h: 220 },
    { ...note(step, step.replace(/-/g, ' ')), x: 40, y: i * 260 + 56 },
    { ...note(load, load.replace(/-/g, ' ')), x: 340, y: i * 260 + 56 },
  ]),
  ...REST.map((id, i) => ({ ...note(id, id.replace(/-/g, ' ')), x: 760, y: i * 200 })),
];

// what the board should say, from the engine's own runs of the flow, read as Fenmyr reads what the frame sends
const sent = readSimWaits(JSON.parse(JSON.stringify(waitFacts(w.given))));
if (sent.kind === 'refused') assert.fail(sent.why);
const expected = waitMarks(cards, sent.waits);

const marks = page.locator('#cards .card > .wait-mark');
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
const setView = (x: number, y: number, z: number) =>
  page.evaluate(
    async v => {
      Object.assign(window.__fenmyr.view, v);
      window.__fenmyr.applyView();
    },
    { x, y, z },
  );
const setSize = async (width: number, height: number) => {
  await w.l.app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]?.setSize(s.width, s.height), {
    width,
    height,
  });
  await quiet(page, { motion: false });
};
// the pointer over the middle of a card
async function pointAt(id: string) {
  const box = await page.locator(`[data-id="${id}"]`).boundingBox();
  assert.ok(box, `${id} is drawn`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await quiet(page, { motion: false });
}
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

// the pills over the words that name their card, a note's title or a section's name, with the pill's bottom and the title's top. A
// note's title runs across its card, so a pill clears it when its lower edge is above the title's top; a section's name is a tab
// at its left, scaled to stay readable, which a pill at its right never meets at any zoom.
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

try {
  await w.start();
  const opened = await w.open(pilotsRaw(), 'AI pilot ideas', cards);
  const repo = path.resolve(opened.flowFile, '../../../..');
  await setSize(1500, 1100);
  // just the board, with every panel tucked away, so nothing lies over its cards
  await page.evaluate(() =>
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: '\\', code: 'Backslash', ctrlKey: true, bubbles: true, cancelable: true }),
    ),
  );
  await setView(40, 40, 0.8);
  await quiet(page);
  const [before, changes] = [files(path.join(w.l.data, 'fenmyr'), repo), await saves()];

  await c.check('before a simulation no card has a wait and the bar has no button for them', async () => {
    assert.strictEqual(await marks.count(), 0);
    assert.ok(await button.isHidden());
  });

  await click(tab('Simulate'));
  await headline.waitFor({ timeout: 30000 });
  await busy.waitFor({ state: 'detached', timeout: 30000 });
  await until(async () => (await marks.count()) === expected.size, 'the waits are on the board');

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
        ['Piles up', '', 'Piles up: waits 1.3 to 4.7 weeks'],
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

  await c.check('the hours before a team’s day begins are on a line of their own, shown with no pointer', async () => {
    await page.mouse.move(5, 5);
    const day = await page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll<HTMLElement>('#cards .card > .wait-mark > .wm-day')].map(d => [
          d.parentElement?.parentElement?.dataset.id ?? '',
          { text: d.textContent ?? '', height: d.getBoundingClientRect().height },
        ]),
      ),
    );
    for (const id of ['triage-step', 'assessment-step', 'security-step', 'legal-step'])
      assert.ok(
        /^and \S+ to \S+ hours for the day to begin$/.test(day[id]?.text ?? '') && (day[id]?.height ?? 0) > 0,
        `${id}: ${JSON.stringify(day[id])}`,
      );
    assert.deepStrictEqual(
      day['board-step'],
      { text: '', height: 0 },
      'the board meets, so it has no hours before its day',
    );
  });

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

  // For looking at: just the board, light and dark, at its fullest zoom, at half of it and at its least, with the card of Legal's
  // step pointed at too. The least zoom is MIN_ZOOM in canvas/handles.ts, which a test with no page can't import. The middle one is in a window of 1100 px, where the board has the least room it is shown in (narrower,
  // it folds).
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

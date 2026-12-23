// /learn on a prototype board opens a list of chapters in the tour's card, and each runs as a walk with Chapters in place of
// End tour. The list takes the arrows, Enter and Esc; /learn with a chapter's word goes straight to it; a chapter goes on to
// the next, and a column stays open for the next step that needs it; opening another board ends the walk. None of it is left
// in her chat or on the board. On an ordinary board she says where the chapters are. tests/learnScreens.ts and
// tests/learnProcess.ts walk the chapters themselves.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Page } from 'playwright';
import { PROCESS_CHAPTERS } from '../src/web/proto/learnProcess.ts';
import { SCREENS_CHAPTERS } from '../src/web/proto/learnScreens.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { LIST, learn, onStep } from './support/learn.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { quiet, still } from './support/settled.ts';
import { storedFile } from './support/storedBoard.ts';
import { look, size, using } from './support/tour.ts';

const c = checks();
const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.id || (document.activeElement?.textContent ?? ''));
const shown = (page: Page) =>
  page.evaluate(() =>
    ['coachSkip', 'coachBack', 'coachNext', 'coachStep', 'coachList'].flatMap(id => {
      const el = document.getElementById(id);
      return el?.checkVisibility() ? [id === 'coachList' ? id : `${id}: ${el.textContent}`] : [];
    }),
  );
const over = (page: Page) => page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));
const names = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('#coachList button')].map(b => b.firstChild?.textContent ?? ''));

const l = await launch({ claude: true, settings: { ai: true } });
await using(l, async (page, app) => {
  await size(app, page, 1440, 900);
  const { repo } = freshRepo('fenmyr-learn-');
  const plain = await page.evaluate(() => window.__fenmyr.curBoard().id);

  await c.check('on an ordinary board she says where the chapters are, and nothing opens', async () => {
    await page.click('#mPill');
    await page.fill('#mcInput', '/learn');
    await page.press('#mcInput', 'Enter');
    await page.waitForFunction(() => document.getElementById('mcList')?.textContent?.includes('type /learn there'));
    assert.ok(!(await look(page)).on);
    await page.click('#mcClose');
  });

  await openPrototype(page, repo, { id: 'process', name: 'Leave', kind: 'process' });
  await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'process');
  await c.check('a process board lists its own chapters', async () => {
    await learn(page, '', LIST);
    assert.deepStrictEqual(
      await names(page),
      PROCESS_CHAPTERS.map(ch => ch.name),
    );
    await page.keyboard.press('Enter');
    await onStep(page, 'process-board');
    await page.keyboard.press('Escape');
    await over(page);
  });

  await openPrototype(page, repo);
  await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'pb');
  await page.frameLocator('#pr-preview iframe').locator('h1').waitFor({ timeout: 30000 });
  await quiet(page);
  const file = storedFile(l.data, 'pb');
  const kept = async () => ({
    chat: await page.evaluate(() => document.getElementById('mcList')?.textContent),
    file: fs.readFileSync(file, 'utf8'),
  });
  const before = await kept();

  for (const [w, h] of [
    [1440, 900],
    [1280, 800],
    [1100, 720],
  ] as const)
    await c.check(`at ${w}×${h} the list is centred in the window, with only Close under it`, async () => {
      await size(app, page, w, h);
      await learn(page, '', LIST);
      assert.deepStrictEqual(
        await names(page),
        SCREENS_CHAPTERS.map(ch => ch.name),
      );
      assert.deepStrictEqual(await shown(page), ['coachSkip: Close', 'coachList']);
      const m = await look(page);
      assert.strictEqual(m.text, 'What would you like to learn?');
      assert.ok(m.dim && !m.ring, 'nothing is ringed');
      assert.ok(Math.abs(m.card.x + m.card.w / 2 - w / 2) < 1.5 && m.card.y >= 16 && m.card.y + m.card.h <= h - 16);
      assert.strictEqual(await focused(page), SCREENS_CHAPTERS[0]?.name, 'the first chapter has the keyboard');
      await page.click('#coachSkip');
      await over(page);
    });
  await size(app, page, 1440, 900);

  await c.check(
    'Enter opens the chapter it is on, Chapters goes back to the list, and Esc gives focus back',
    async () => {
      await learn(page, '', LIST);
      await page.keyboard.press('Enter');
      await onStep(page, 'board');
      assert.deepStrictEqual(await shown(page), ['coachSkip: Chapters', 'coachNext: Continue', 'coachStep: 1 of 5']);
      await page.keyboard.press('Enter');
      await onStep(page, 'chat');
      await page.click('#coachSkip');
      await onStep(page, LIST);
      await page.keyboard.press('Escape');
      await over(page);
      assert.strictEqual(await focused(page), 'mcInput');
      await learn(page, 'look', 'board');
      await page.keyboard.press('Escape');
      await over(page);
      assert.strictEqual(await focused(page), 'mcInput', 'from a chapter as from the list');
    },
  );

  await c.check('/learn with a word or a name goes straight there, and with anything else opens the list', async () => {
    for (const [words, step] of [
      ['look', 'board'],
      ['Look Around', 'board'],
      ['zzz', LIST],
    ] as const) {
      await learn(page, words, step);
      await page.keyboard.press('Escape');
      await over(page);
    }
  });

  await c.check('/tour still ends with End tour and Done, with no way to the list', async () => {
    await page.fill('#mcInput', '/tour');
    await page.press('#mcInput', 'Enter');
    await onStep(page, 'board');
    assert.deepStrictEqual(await shown(page), ['coachSkip: End tour', 'coachNext: Continue', 'coachStep: 1 of 5']);
    await page.keyboard.press('Escape');
    await over(page);
  });

  await c.check('in the list ↑ and ↓ move and come round, and ← and → leave it open', async () => {
    await page.evaluate(() => {
      const rows = ['One', 'Two', 'Three'].map(name => ({ name, note: '', run: () => {} }));
      window.__fenmyr.startTour([{ id: 'made', el: null, text: 'Made' }], { kind: 'list', rows });
    });
    await onStep(page, 'made');
    const on: string[] = [await focused(page)];
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft']) {
      await page.keyboard.press(key);
      on.push(await focused(page));
    }
    assert.deepStrictEqual(on, ['One', 'Two', 'Three', 'One', 'Three', 'Three', 'Three']);
    assert.ok((await look(page)).on);
    await page.keyboard.press('Escape');
    await over(page);
  });

  await c.check('a chapter’s last card goes on to the next one, and the last chapter’s is Done', async () => {
    const start = (more: boolean) =>
      page.evaluate(more => {
        Reflect.set(window, '__nexts', 0);
        const next = () => Reflect.set(window, '__nexts', Number(Reflect.get(window, '__nexts')) + 1);
        window.__fenmyr.startTour([{ id: 'made', el: null, text: 'Made' }], {
          kind: 'chapter',
          list: () => {},
          next: more ? next : null,
        });
      }, more);
    await start(true);
    await onStep(page, 'made');
    assert.strictEqual(await page.locator('#coachNext').textContent(), 'Next chapter');
    // the three buttons have room beside each other in the card
    const [skip, go, card] = await Promise.all(
      ['#coachSkip', '#coachNext', '#coachCard'].map(sel => page.locator(sel).boundingBox()),
    );
    assert.ok(skip && go && card && skip.x + skip.width < go.x && go.x + go.width <= card.x + card.width);
    await page.click('#coachNext');
    assert.strictEqual(await page.evaluate(() => Reflect.get(window, '__nexts')), 1);
    await start(false);
    await still(page);
    assert.strictEqual(await page.locator('#coachNext').textContent(), 'Done ✦');
    await page.click('#coachNext');
    await over(page);
  });

  await c.check('Continue pressed while a column is still opening leaves it open for the next step', async () => {
    await size(app, page, 1100, 720);
    const folded = () =>
      page.evaluate(() => !!document.querySelector('[data-p="canvas"]')?.classList.contains('folded'));
    assert.ok(await folded(), 'the board column starts folded at 1100');
    await page.evaluate(() => {
      const step = (id: string) => ({ id, el: '[data-p="canvas"]', column: 'canvas' as const, text: id });
      window.__fenmyr.startTour([step('one'), step('two')], { kind: 'chapter', list: () => {}, next: null });
      document.getElementById('coachNext')?.click();
    });
    await onStep(page, 'two');
    await quiet(page);
    assert.ok(!(await folded()), 'it is open on the second step');
    await page.keyboard.press('Escape');
    await over(page);
    await still(page);
    assert.ok(await folded(), 'and as it was once the walk ends');
    await size(app, page, 1440, 900);
  });

  await c.check('nothing of it is in her chat or in the board’s file', async () => {
    await quiet(page);
    assert.deepStrictEqual(await kept(), before);
  });

  await c.check('opening another board ends a chapter and the list, but not the core tour', async () => {
    await learn(page, 'look', 'board');
    await page.evaluate(() => window.__fenmyr.openBoard('process'));
    await over(page);
    await learn(page, '', LIST);
    await page.evaluate(id => window.__fenmyr.openBoard(id), plain);
    await over(page);
    await page.evaluate(() => window.__fenmyr.startTour());
    await page.waitForFunction(() => !!document.getElementById('coachCard')?.dataset.step);
    await page.evaluate(() => window.__fenmyr.openBoard('pb'));
    await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'pb');
    assert.ok((await look(page)).on, 'the core tour is about any board');
    // the keyboard is in her input on a prototype board, where Esc is not the tour's
    await page.click('#coachSkip');
    await over(page);
  });
});
c.done();

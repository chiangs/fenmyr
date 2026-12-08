// quiet() waits for what a sleep after a click was standing in for: a short timer of the app that has not fired, and a
// change that is not yet written. still() sees neither, so a test that read the page after it found a debounce not yet
// run. A timer that re-arms itself, as Myra's 32 ms redraw does, is a poll and is not waited for, or quiet() would never
// return; a timer of 1.5 s or more is left to the test, which waits on what it changes.
import assert from 'node:assert';
import { setTimeout as pause } from 'node:timers/promises';
import type { Page } from 'playwright';
import { wireframeBoard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';
import type { PendingTimer } from './support/timers.ts';

const l = await launch({ boards: [wireframeBoard()], open: 'wire' });
const { page } = l;
const c = checks();

// the page's own code sets these: page.evaluate runs in the page, where setTimeout is the one launch() wrapped
const pending = (p: Page): Promise<PendingTimer[]> => p.evaluate(() => window.__pendingTimers?.() ?? []);
const fired = (p: Page) => p.evaluate(() => Reflect.get(window, 'fired') === true);
const arm = (p: Page, ms: number) =>
  p.evaluate(ms => {
    Reflect.set(window, 'fired', false);
    setTimeout(() => Reflect.set(window, 'fired', true), ms);
  }, ms);

try {
  await c.check('a window left alone has no timer to wait for, though Myra redraws from a 32 ms timer', async () => {
    await quiet(page);
    const seen = await page.evaluate(
      () =>
        new Promise<number[]>(done => {
          const counts: number[] = [];
          const sample = () => {
            counts.push(window.__pendingTimers?.().length ?? -1);
            if (counts.length < 90) requestAnimationFrame(sample);
            else done(counts);
          };
          requestAnimationFrame(sample);
        }),
    );
    assert.deepStrictEqual(
      seen.filter(n => n !== 0),
      [],
      'none of 90 frames has a timer pending',
    );
  });

  await c.check('quiet() waits for a short timer that still() lets by', async () => {
    await arm(page, 600);
    await still(page);
    assert.strictEqual(await fired(page), false, 'still() has not waited: the 600 ms timer is pending');
    assert.strictEqual((await pending(page)).length, 1, 'and the page counts it');
    await quiet(page);
    assert.strictEqual(await fired(page), true, 'quiet() returned after it fired');
    assert.deepStrictEqual(await pending(page), [], 'and nothing is pending');
  });

  await c.check('a timer that is cleared is not waited for', async () => {
    await page.evaluate(() => {
      const id = setTimeout(() => Reflect.set(window, 'fired', true), 1200);
      Reflect.set(window, 'fired', false);
      clearTimeout(id);
    });
    assert.deepStrictEqual(await pending(page), [], 'a cleared timer is no longer pending');
    const t = Date.now();
    await quiet(page);
    assert.ok(Date.now() - t < 1000, `so quiet() came back at once, in ${Date.now() - t} ms`);
  });

  await c.check('quiet(page, { motion: false }) waits for the timer but not for an animation to end', async () => {
    await page.evaluate(() => {
      Reflect.set(window, 'pop', document.body.animate([{ opacity: 1 }, { opacity: 0.99 }], { duration: 1500 }));
    });
    await arm(page, 300);
    const t = Date.now();
    await quiet(page, { motion: false });
    assert.strictEqual(await fired(page), true, 'the timer has fired');
    assert.ok(Date.now() - t < 1000, `and it came back before the 1.5 s animation ended, in ${Date.now() - t} ms`);
    assert.strictEqual(
      await page.evaluate(() => Reflect.get(window, 'pop')?.playState),
      'running',
      'which is still running',
    );
    await quiet(page);
  });

  await c.check('a timer of 1.5 s or more is left to the test', async () => {
    await page.evaluate(() => setTimeout(() => {}, 1600));
    assert.deepStrictEqual(await pending(page), [], 'the page does not count it');
  });

  await c.check('a timer set from a timer is waited for, one link after another', async () => {
    await page.evaluate(() => {
      Reflect.set(window, 'steps', 0);
      const next = () => {
        const n = Number(Reflect.get(window, 'steps')) + 1;
        Reflect.set(window, 'steps', n);
        if (n < 2) setTimeout(() => next(), 200);
      };
      setTimeout(() => next(), 200);
    });
    await quiet(page);
    assert.strictEqual(await page.evaluate(() => Reflect.get(window, 'steps')), 2, 'both links have run');
  });

  await c.check('a timer that re-arms itself, through a frame as Myra does, is a poll', async () => {
    await page.evaluate(() => {
      Reflect.set(window, 'polling', true);
      const wake = () =>
        setTimeout(() => {
          requestAnimationFrame(() => {
            if (Reflect.get(window, 'polling')) wake();
          });
        }, 30);
      wake();
    });
    const t = Date.now();
    // three links in a row make it a poll; the wait is for the first two, about 100 ms
    await quiet(page);
    assert.ok(Date.now() - t < 2000, `quiet() did not wait for it for ever: ${Date.now() - t} ms`);
    await page.evaluate(() => Reflect.set(window, 'polling', false));
    await quiet(page);
  });

  await c.check('quiet() waits for a write that is under way, which no timer is left to show', async () => {
    // the bridge's write is held, so the debounce has run and nothing but the unfinished write is left
    await page.evaluate(() => {
      const save = Fenmyr.save.bind(Fenmyr);
      const gate = new Promise<void>(open => Reflect.set(window, 'release', open));
      Fenmyr.save = async board => {
        const sent = structuredClone(board);
        await gate;
        return save(sent);
      };
    });
    const before = await page.evaluate(() => window.__fenmyr.saves().changes);
    await page.evaluate(() => window.__fenmyr.newNote(0, 0));
    await page.keyboard.press('Escape');
    let returned = false;
    const waiting = quiet(page, { timeout: 8000 }).then(() => {
      returned = true;
    });
    // sleeps on purpose: the write is held, so quiet() must still be waiting well after the 400 ms debounce
    await pause(1200);
    assert.deepStrictEqual(
      [returned, (await pending(page)).length, await page.evaluate(() => window.__fenmyr.saves().pending)],
      [false, 0, true],
      'no timer is pending and the change is not written, and quiet() has not returned',
    );
    await page.evaluate(() => Reflect.get(window, 'release')());
    await waiting;
    const now = await page.evaluate(() => window.__fenmyr.saves());
    assert.deepStrictEqual(
      [now.changes > before, now.pending, now.failing, now.written === now.changes],
      [true, false, false, true],
      'the change was counted, and is written when quiet() returns',
    );
  });

  await c.check('quiet() that cannot be met says what it is waiting for', async () => {
    await arm(page, 1400);
    await assert.rejects(
      () => quiet(page, { timeout: 300 }),
      /not quiet after 300 ms: a 1400 ms timer set at /,
      'the failure names the timer',
    );
    await quiet(page);
  });
} finally {
  await l.close();
}
c.done();

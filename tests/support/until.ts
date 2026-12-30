// Waits for what a test expects of the page, reading it again each time the page has settled. quiet() throws after 5 s
// of its own, so a loop that calls it plainly ends there however long it meant to wait, and one slow answer from the
// host failed the test (#1385). This gives it the time that is left.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { quiet } from './settled.ts';

type Check = () => boolean | Promise<boolean>;

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * An `until(check, what)` for a page: it returns once `check` is true, and fails with `what` after `ms`, or after the
 * time given as its third argument. `seen` says what the page shows instead, for the failure. A check that throws counts
 * as not yet true, since a page being drawn again has nothing to read for a moment. The failure ends with what the last
 * check threw and what the page was still waiting for.
 */
export const untilOn =
  (page: Page, ms: number, seen?: () => string | Promise<string>) =>
  async (check: Check, what: string, limit = ms): Promise<void> => {
    const end = Date.now() + limit;
    let threw = '',
      waiting = '';
    const there = async () => {
      threw = '';
      try {
        return await check();
      } catch (e) {
        threw = messageOf(e);
        return false;
      }
    };
    for (let left = limit; left > 0; left = end - Date.now()) {
      if (await there()) return;
      waiting = '';
      try {
        await quiet(page, { motion: false, timeout: left });
      } catch (e) {
        waiting = messageOf(e);
        // a page that has closed or crashed won't come to show it, and answers at once, so the loop would never rest
        if (page.isClosed() || /crashed/i.test(waiting)) assert.fail(`${what}: ${waiting}`);
      }
    }
    if (await there()) return;
    assert.fail([what, await seen?.(), threw, waiting].filter(Boolean).join(': '));
  };

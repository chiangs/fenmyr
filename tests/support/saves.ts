// A test that reads the board file, or whose next step needs the board saved, waits for a write that began after its own
// change. The top bar's word "saved" can't say that: it is there before the change is made, and a write that was going
// when the change came can bring it. The page counts instead (window.__fenmyr.saves, src/web/core/history.ts): `changes`
// is how many saves have been asked for, `written` the last of them that a finished write holds.
import type { Page } from 'playwright';
import { type EventuallyOptions, eventually } from './eventually.ts';

export const saveCounts = (page: Page) => page.evaluate(() => window.__fenmyr.saves());
type Counts = Awaited<ReturnType<typeof saveCounts>>;

// What a change after `before` has come to: asked for, and no change left that a finished write doesn't have.
async function afterMark(page: Page, before: Counts) {
  const now = await saveCounts(page);
  return { asked: now.changes > before.changes, behind: now.changes - now.written, failing: now.failing };
}
const WRITTEN = { asked: true, behind: 0, failing: false };

/** Runs `change`, then waits for a write that began after it to finish. Fails when `change` asks for no save at all, so a
 *  step that was meant to change the board and didn't is named, instead of reading a file that never had it. */
export async function savedAfter(
  page: Page,
  change: () => Promise<unknown>,
  { label = 'the board file', ...options }: EventuallyOptions = {},
) {
  const before = await saveCounts(page);
  await change();
  await eventually(() => afterMark(page, before), WRITTEN, { ...options, label: `${label}, written after the change` });
}

/**
 * For a test whose changes and waits are far apart: `saved()` waits for a write after the last time it was called (or
 * after this call, the first time), so a word that was already there doesn't pass for the write of the change just made.
 */
export function saveWatch(page: Page, label = 'the board file') {
  let mark = saveCounts(page);
  return async () => {
    const before = await mark;
    await eventually(() => afterMark(page, before), WRITTEN, { label: `${label}, written since the last wait` });
    mark = saveCounts(page);
  };
}

/** Waits until no change is waiting to be written, for a test that goes on to read the file when nothing is left to
 *  land. A change after the call is not waited for. */
export const savesQuiet = (page: Page, label = 'the board file') =>
  eventually(
    async () => {
      const now = await saveCounts(page);
      return { behind: now.changes - now.written, failing: now.failing };
    },
    { behind: 0, failing: false },
    { label: `${label}, with no change waiting to be written` },
  );

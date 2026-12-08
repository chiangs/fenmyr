// What Myra says, as the page logged it (window.__fenmyr.said): every line say() showed, oldest first, with the labels of
// its buttons. A test takes a mark before what makes her speak, then waits for the whole line after it, or counts how
// often she said it, instead of reading whichever line her bubble shows at that moment: it may be an earlier one still
// up, or the first of two.
import type { Page } from 'playwright';
import { type EventuallyOptions, eventuallyFind } from './eventually.ts';

export const saidLines = (page: Page) => page.evaluate(() => window.__fenmyr.said());
export type Said = Awaited<ReturnType<typeof saidLines>>[number];

/** How many lines she has said so far: the mark for what comes after. */
export const saidMark = async (page: Page) => (await saidLines(page)).length;

/** The lines she said after the first `mark`. */
export const saidSince = async (page: Page, mark: number) => (await saidLines(page)).slice(mark);

const matches = (like: string | RegExp) => (line: Said) =>
  typeof like === 'string' ? line.text.includes(like) : like.test(line.text);

/** Waits for a line after `mark` with these words in it (or that the pattern finds), and returns it whole. Fails with
 *  every line she said after the mark. */
export async function heardLine(page: Page, mark: number, like: string | RegExp, options: EventuallyOptions = {}) {
  const label = options.label ?? `a line with ${String(like)} from Myra`;
  return eventuallyFind(
    () => saidSince(page, mark),
    lines => lines.find(matches(like)),
    { ...options, label },
  );
}

/** The lines after `mark` with these words in them, as they are now. */
export const saidLike = async (page: Page, mark: number, like: string | RegExp) =>
  (await saidSince(page, mark)).filter(matches(like));

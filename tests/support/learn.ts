// Opens /learn and walks its chapters, for tests/learn.ts, tests/learnScreens.ts and tests/learnProcess.ts.
import assert from 'node:assert';
import type { Page } from 'playwright';
import type { Chapter } from '../../src/web/app/tourPlan.ts';
import { still } from './settled.ts';
import { ids, type Look, look, next, sound } from './tour.ts';

/** Types /learn, with words after it when there are some, and waits for the card to show `step`. */
export async function learn(page: Page, words: string, step: string) {
  await page.fill('#mcInput', `/learn ${words}`.trim());
  await page.press('#mcInput', 'Enter');
  await onStep(page, step);
}
export async function onStep(page: Page, step: string) {
  await page.waitForFunction(s => document.getElementById('coachCard')?.dataset.step === s, step);
  await still(page);
}
export const LIST = 'chapters';

/** Walks a chapter from the list to its last card, checks that every step rings what it should, clear of the card, and
 *  goes back to the list with Chapters. `steps` are the ids it should show, all of them by default. */
export async function walkChapter(page: Page, chapter: Chapter, steps = chapter.steps.map(s => s.id)): Promise<Look[]> {
  const first = steps[0];
  assert.ok(first, `${chapter.word} has steps`);
  await learn(page, '', LIST);
  // from the start of the row, since "Best after a build" under another would match After a build too
  await page.locator('#coachList button', { hasText: new RegExp(`^${chapter.name}`) }).click();
  await onStep(page, first);
  const seen = [await look(page)];
  while (seen.length < steps.length) {
    await next(page);
    seen.push(await look(page));
  }
  assert.deepStrictEqual(ids(seen), steps, `the steps of ${chapter.word}`);
  seen.forEach((m, k) => {
    sound(m, k, seen.length);
  });
  assert.strictEqual(await page.locator('#coachSkip').textContent(), 'Chapters');
  await page.click('#coachSkip');
  await onStep(page, LIST);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));
  return seen;
}

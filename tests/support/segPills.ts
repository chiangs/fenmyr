// The check every segmented-control test shares: the pill of each group in view is its chosen button's box.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { still } from './settled.ts';

// Every group in view under `scope`: its pill is its chosen button's box, or gone where nothing is chosen. Returns how
// many groups it looked at, so a scene that lost its groups fails instead of passing on nothing.
export const pillsIn = async (page: Page, scope: string, what: string) => {
  await still(page);
  const { seen, wrong } = await page.evaluate(scope => {
    const root = document.querySelector(scope);
    if (!root) throw new Error(`no ${scope}`);
    const groups = [...(root.matches('.seg') ? [root] : []), ...root.querySelectorAll('.seg')].filter(
      (g): g is HTMLElement => g instanceof HTMLElement && g.checkVisibility(),
    );
    const wrong: string[] = [];
    for (const g of groups) {
      const name = g.getAttribute('aria-label') ?? g.id,
        on = g.querySelector('button.on'),
        style = getComputedStyle(g, '::before');
      if (!on) {
        if (style.opacity !== '0') wrong.push(`${name}: a pill with nothing chosen`);
        continue;
      }
      const from = g.getBoundingClientRect(),
        b = on.getBoundingClientRect(),
        x = from.left + (Number.parseFloat(style.translate) || 0) - g.scrollLeft,
        w = Number.parseFloat(style.width);
      if (Math.abs(x - b.left) > 0.5 || Math.abs(w - b.width) > 0.5 || style.opacity !== '1')
        wrong.push(
          `${name}: pill ${x.toFixed(1)}+${w.toFixed(1)} against button ${b.left.toFixed(1)}+${b.width.toFixed(1)}`,
        );
    }
    return { seen: groups.length, wrong };
  }, scope);
  assert.deepStrictEqual(wrong, [], `${what}: every pill is its chosen button's box`);
  assert.ok(seen > 0, `${what}: there are groups to look at under ${scope}`);
  return seen;
};
export const chosenIn = (page: Page, scope: string) =>
  page.evaluate(s => document.querySelector(s)?.querySelector<HTMLElement>('button.on')?.dataset.v, scope);

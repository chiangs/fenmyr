// Tab lands only on what is shown: closed dialogs, pickers, Home, the doc viewer and setup take no focus, before and
// after they have been opened and closed, and an open one still does (#684).
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const note = { id: 'n1', type: 'note', x: 300, y: 200, w: 220, h: 120, body: 'A card' };
const l = await launch({ boards: [{ id: 'b', name: 'Tabs', cards: [note], links: [], tray: [] }], open: 'b' });
const { page } = l;
const c = checks({ progress: true });

type Stop = { at: string; shown: boolean };

// where focus is, as a short path of ids and classes, and whether a person can see it there
const focusNow = (p: Page) =>
  p.evaluate((): Stop | null => {
    const a = document.activeElement;
    if (!(a instanceof HTMLElement) || a === document.body) return null;
    const parts: string[] = [];
    for (let e: Element | null = a; e && e !== document.body && parts.length < 4; e = e.parentElement)
      parts.unshift(e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}${e.classList[0] ? `.${e.classList[0]}` : ''}`);
    const b = a.getBoundingClientRect(),
      onScreen =
        b.width > 0 && b.height > 0 && b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight;
    return {
      at: parts.join(' > '),
      shown: onScreen && a.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    };
  });

// Tab from the top of the page until focus comes back round, at most `limit` presses
async function tabRound(limit = 200) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const stops: Stop[] = [];
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab');
    let s = await focusNow(page);
    // something that fades in when focus comes, such as a layer row's buttons, is read once it has
    if (s && !s.shown) {
      await still(page);
      s = await focusNow(page);
    }
    if (!s) continue;
    if (stops[0]?.at === s.at) break;
    if (!stops.some(t => t.at === s.at)) stops.push(s);
  }
  return stops;
}

async function everyStopShown() {
  const stops = await tabRound();
  if (stops.length < 5) throw new Error(`Tab reached only ${stops.length} places: ${stops.map(s => s.at).join(', ')}`);
  const unseen = stops.filter(s => !s.shown).map(s => s.at);
  if (unseen.length) throw new Error(`Tab landed on ${unseen.length} places nobody can see:\n  ${unseen.join('\n  ')}`);
}

try {
  await quiet(page);
  await c.check('on a resting board, Tab lands only on what is shown', everyStopShown);

  await c.check('an open dialog still takes focus', async () => {
    await page.keyboard.press('Control+,');
    await page.waitForFunction(() => document.getElementById('settings')?.classList.contains('on'));
    await quiet(page);
    const stops = await tabRound(80);
    if (!stops.some(s => s.at.includes('#setClose'))) throw new Error('Tab never reached Settings’ close button');
  });

  await c.check(
    'after Settings and Home have been opened and closed, Tab still lands only on what is shown',
    async () => {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('settings')?.classList.contains('on'));
      await page.evaluate(() => window.__fenmyr.openHome());
      await page.waitForFunction(() => document.getElementById('home')?.classList.contains('on'));
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('home')?.classList.contains('on'));
      await quiet(page);
      await everyStopShown();
    },
  );
  c.done();
} finally {
  await l.close();
}

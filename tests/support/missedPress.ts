import type { Page } from 'playwright';

// CI has seen a press on an open menu reach <html> in place of the menu, which closes it, and nothing here reproduces
// it. This prints what was under the pointer when it happens, so the next failure says why.
export async function tellMissedPress(page: Page) {
  page.on('console', m => {
    if (m.text().startsWith('missed press')) console.log(m.text());
  });
  await page.evaluate(() => {
    addEventListener(
      'pointerdown',
      e => {
        if (e.target !== document.documentElement) return;
        const box = (el: Element | null) => {
          const r = el?.getBoundingClientRect();
          return r && [r.x, r.y, r.width, r.height].map(Math.round);
        };
        const now = {
          at: [e.clientX, e.clientY],
          window: [innerWidth, innerHeight, devicePixelRatio],
          under: document.elementsFromPoint(e.clientX, e.clientY).map(el => el.id || el.className || el.tagName),
          menu: box(document.getElementById('rowMenu')),
          body: [box(document.body), document.body.className, getComputedStyle(document.body).pointerEvents],
          seen: [document.visibilityState, document.hasFocus()],
        };
        console.log(`missed press ${JSON.stringify(now)}`);
      },
      true,
    );
  });
}

// The lag run (FENMYR_MOTION_DELAY) delays every change of every element by the same time, an inherited visibility too,
// so the words of a card that has just been drawn (src/web/canvas/offView.ts) stay hidden, and refuse the focus, for
// that long. A card is drawn to be typed in at once, so a test that edits one that was far from the view has its parts
// take that one change at once, as tests/modeBar.ts does for the chat.
import type { Page } from 'playwright';

export async function cardsAtOnce(page: Page): Promise<void> {
  if (process.env.FENMYR_MOTION_DELAY)
    await page.addStyleTag({ content: '#cards .card, #cards .card * { transition-delay: 0s !important; }' });
}

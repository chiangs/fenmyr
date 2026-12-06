// A page that refuses to close, as it does while something records, reaches Playwright as a beforeunload dialog that
// Electron never shows. Playwright answers it by itself, the answer fails with nobody to catch it and the test ends, so a
// test that makes the page refuse takes the event and catches the failure.
import type { Page } from 'playwright';

export const catchRefusedClose = (page: Page) => {
  page.on('dialog', dialog => void dialog.dismiss().catch(() => {}));
};

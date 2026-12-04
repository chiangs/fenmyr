// A tooltip as the page words it for this computer. The page rewrites ⌥N as Alt+N on Windows and Linux (platform/osWords.ts)
// on any element, a frame after it is set, so a test that needs the spelling asks the page the same way instead of
// writing the Linux form into its own source.
import type { Page } from 'playwright';

export const worded = (page: Page, tip: string) =>
  page.evaluate(async (built): Promise<string> => {
    const probe = document.createElement('i');
    probe.dataset.tip = built;
    document.body.append(probe);
    await new Promise(r => requestAnimationFrame(r));
    const said = probe.dataset.tip ?? '';
    probe.remove();
    return said;
  }, tip);

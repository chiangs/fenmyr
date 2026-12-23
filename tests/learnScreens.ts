// Every chapter of /learn on a screens prototype, walked from the list at the three window sizes the tour is tested at: each step
// rings a seen element, clear of the card, and Chapters goes back to the list.
import { SCREENS_CHAPTERS } from '../src/web/proto/learnScreens.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { walkChapter } from './support/learn.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';
import { size, using } from './support/tour.ts';

const c = checks();
const SIZES = [
  [1440, 900],
  [1280, 800],
  [1100, 720],
] as const;

await using(await launch({ claude: true, settings: { ai: true } }), async (page, app) => {
  await size(app, page, 1440, 900);
  await openPrototype(page, freshRepo('fenmyr-learn-').repo);
  await page.frameLocator('#pr-preview iframe').locator('h1').waitFor({ timeout: 30000 });
  for (const [w, h] of SIZES)
    for (const chapter of SCREENS_CHAPTERS)
      await c.check(`${chapter.name} at ${w}×${h}`, async () => {
        await size(app, page, w, h);
        await still(page);
        await walkChapter(page, chapter);
      });
});
c.done();

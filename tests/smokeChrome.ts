// The smoke checks for the app's chrome: shortcut labels, popups, the cursor, the height grips, the Pieces picker and
// placing pieces from it, in an app of their own.
import { clearButtons, cursorEdge, heightGrips, popups, shortcutLabels } from './smoke/chrome.ts';
import { placing, wireframes } from './smoke/panels.ts';
import { crashed, runSmoke } from './smoke/session.ts';

runSmoke('Smoke test of the chrome', async t => {
  await shortcutLabels(t);
  await popups(t);
  await cursorEdge(t);
  await heightGrips(t);
  await wireframes(t);
  await placing(t);
  await clearButtons(t);
}).catch(crashed('Smoke test of the chrome'));

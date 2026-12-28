// The window has no title bar, so on Windows a new install needs the page's own buttons to close it. On Linux they start
// off, for the compositors that handle windows themselves. A choice someone saved stands everywhere.
import assert from 'node:assert';
import { readSettings } from '../src/web/settings/settings.ts';

for (const [platform, starts] of [
  ['windows', true],
  ['linux', false],
  ['mac', false],
] as const) {
  assert.strictEqual(readSettings({}, platform).winButtons, starts, `${platform}: a new install`);
  assert.strictEqual(
    readSettings({ winButtons: 'yes' }, platform).winButtons,
    starts,
    `${platform}: an unreadable one`,
  );
  for (const chosen of [true, false])
    assert.strictEqual(
      readSettings({ winButtons: chosen }, platform).winButtons,
      chosen,
      `${platform}: ${chosen} saved`,
    );
}
console.log('windowButtonsStart ok');

// Settings → Connections → Claude usage: Claude's own asks in its three rows, a line under them for local models only
// once one has answered, and Reset, which clears both.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const data = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-settings-usage-')));
const file = path.join(data, 'fenmyr', 'usage.json');
const now = Date.now() / 1000;
const claude = [now, 1_000, 500, 0];
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify([claude]));

const l = await launch({ data });
const { page } = l;
const line = page.locator('#usLocal');
const open = async (tab: string) => {
  await page.click(`#setTabs [data-tab="${tab}"]`);
  await quiet(page);
};
const c = checks();

try {
  await page.click('#gearBtn');

  await c.check('with no local answers there is no line for them', async () => {
    await open('connections');
    assert.strictEqual(await page.locator('#usAll').textContent(), '1 ask · 2k tokens');
    assert.strictEqual(await line.isVisible(), false);
  });

  await c.check('local answers get their own line, and Claude’s rows stay as they were', async () => {
    const local = [now - 30 * 86_400, 40_000, 8_000, 0, 'ollama'];
    fs.writeFileSync(file, JSON.stringify([local, claude]));
    await open('general');
    await open('connections');
    assert.strictEqual(await line.textContent(), 'Local models: 1 ask and 48k tokens since you started, at no cost.');
    assert.strictEqual(await line.isVisible(), true);
    assert.strictEqual(await page.locator('#usAll').textContent(), '1 ask · 2k tokens');
  });

  await c.check('Reset clears both', async () => {
    await page.click('#usReset');
    await quiet(page);
    assert.strictEqual(await line.isVisible(), false);
    assert.strictEqual(await page.locator('#usAll').textContent(), 'No asks yet');
  });

  c.done();
} finally {
  await l.close();
  fs.rmSync(data, { recursive: true, force: true });
}

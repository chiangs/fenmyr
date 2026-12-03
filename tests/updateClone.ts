// An install made from the code updates only through Update now, which pulls, builds and reopens: the host can't put
// an update in when Fenmyr quits. So on a clone the update bar says a version is ready without promising it for later,
// nothing is prepared, and Settings → About has no Update automatically switch. An AppImage still does all three.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { everyOfflineCard } from './fixtures/boards.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const l = await launch({ settings: { autoUpdate: true }, boards: [everyOfflineCard()], open: 'every' });
const { page } = l;

const answer = async (a: Record<string, unknown>) => {
  await page.evaluate(x => {
    Reflect.set(window, '__answer', x);
    document.getElementById('suCheck')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }, a);
  await page.waitForFunction(() => !/Checking/.test(document.getElementById('suSub')?.textContent ?? ''));
  await still(page);
};
const bar = async (p: Page) => (await p.textContent('#ubText')) ?? '';
const prepared = () => page.evaluate(() => JSON.stringify(Reflect.get(window, '__calls')).includes('prepare'));

try {
  await page.evaluate(() => {
    const calls: string[] = [];
    Reflect.set(window, '__calls', calls);
    Reflect.set(Fenmyr, 'updateCheck', async () => Reflect.get(window, '__answer') ?? {});
    Reflect.set(Fenmyr, 'updatePrepare', async () => {
      calls.push('prepare');
      return 'ready';
    });
  });
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="about"]');

  await answer({
    repo: true,
    behind: 1,
    since: '2026-12-01',
    notes: ['A new thing'],
    channel: 'beta',
    latest: 'v1.1.0-beta.2',
  });
  assert.strictEqual(await bar(page), 'Fenmyr 1.1.0-beta.2 is ready', 'a clone promises nothing for when it quits');
  assert.strictEqual(await prepared(), false, 'and nothing is prepared, which the host would refuse');
  assert.strictEqual(await page.isVisible('.set-auto'), false, 'and there is no switch for it');

  await answer({ release: true, behind: 1, since: '1.0.0', latest: 'v1.1.0', notes: ['A new thing'] });
  assert.match(await bar(page), /when you quit/, 'an AppImage still puts it in when you quit');
  assert.strictEqual(await prepared(), true, 'and prepares it');
  assert.strictEqual(await page.isVisible('.set-auto'), true, 'with its switch in Settings → About');
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
console.log('UPDATE CLONE OK');

// How the tour ends and starts. With thinking and Claude Code, Myra offers to brainstorm or build; without, she offers to
// set it up, and Set it up opens Settings → Myra with Myra's thinking (AI) drawn out, or Settings → Connections when
// Claude Code is missing; Not now ends with her line. afterOnboarding hears each way out of setup and the tour once:
// finished, ended, I'll explore on my own and Skip setup. /tour in her chat starts the tour.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { appCopy } from './support/appCopy.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { ending, look, next, startTour, status, toStep, using } from './support/tour.ts';

// Her offers here are a release's. This folder says a beta until the first stable release, and the end of a beta's tour
// offers the Beta testing board first, which tests/betaBoard.ts holds.
const release = appCopy('1.0.0');
const launchApp = (more: Parameters<typeof launch>[0] = {}) => launch({ dir: release.dir, ...more });

const failed: string[] = [];
const check = async (name: string, f: () => Promise<void>) => {
  try {
    await f();
    console.log(`ok  ${name}`);
  } catch (e) {
    failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    console.log(`FAIL  ${name}`);
  }
};

// Claude Code nowhere the app looks: not on PATH, and no login shell to find it
const PATH = (process.env.PATH ?? '')
  .split(':')
  .filter(p => !p.includes('.local/bin') && !p.includes('.claude') && !p.includes('nvm'))
  .join(':');
const SET_UP = ['Set it up', 'Not now'];
const offer = (page: Page, label: string) => page.locator('#mActs button', { hasText: label }).click();
const tabOn = (page: Page) =>
  page.evaluate(() => document.querySelector('#setTabs [aria-selected="true"]')?.getAttribute('data-tab'));

await check('thinking off: Set it up opens Settings → Myra and draws out its thinking switch', async () => {
  await using(await launchApp({ settings: { ai: false } }), async page => {
    await status(page, ['Thinking is off']);
    const end = await ending(page);
    assert.strictEqual(
      end.said,
      "And that's me! Without thinking I can tidy notes, set timers, find things and add templates. Type / to see how. Turn on my thinking in Settings → Myra and I can plan and build too.",
    );
    assert.strictEqual(
      end.words,
      "You're ready! I can plan and build too once my thinking is on. Want to set it up now?",
    );
    assert.deepStrictEqual(end.offers, SET_UP);
    await offer(page, 'Set it up');
    await page.waitForFunction(() => document.getElementById('settings')?.classList.contains('on'));
    assert.strictEqual(await tabOn(page), 'myra');
    const row = page.locator('#settings .set-row:has([data-set="ai"])');
    assert.match((await row.getAttribute('class')) ?? '', /\blook-here\b/, 'the row is drawn out');
    assert.ok(await row.isVisible(), 'and in view');
    assert.strictEqual(await row.locator('b').textContent(), "Myra's thinking (AI)");
    // the glow fades and the row is as it was
    await page.waitForFunction(() => !document.querySelector('#settings .look-here'), null, { timeout: 8000 });
  });
});

await check('Claude Code missing: Set it up opens Settings → Connections; Not now ends with her line', async () => {
  await using(await launchApp({ settings: { ai: true, name: 'Sam' }, env: { PATH, SHELL: '/bin/sh' } }), async page => {
    await status(page, ['Needs Claude Code']);
    const end = await ending(page);
    // her thinking is on, so she points at Connections, not at the switch in Settings → Myra
    assert.match(end.said, /^And that's me! I can't find Claude Code yet, .* Connect it in Settings → Connections /);
    assert.strictEqual(
      end.words,
      "You're ready, Sam! I can plan and build too once my thinking is on. Want to set it up now?",
    );
    assert.deepStrictEqual(end.offers, SET_UP);
    await offer(page, 'Set it up');
    await page.waitForFunction(() => document.getElementById('settings')?.classList.contains('on'));
    assert.strictEqual(await tabOn(page), 'connections');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('settings')?.classList.contains('on'));
    await ending(page);
    await offer(page, 'Not now');
    await page.waitForFunction(
      () =>
        document.getElementById('mBubble')?.classList.contains('on') &&
        document.getElementById('mSay')?.textContent === 'Click me whenever you want help ✦',
    );
    assert.ok(!(await look(page)).on, 'the tour is over');
    assert.ok(!(await page.locator('#settings.on').count()), 'and Settings stays shut');
  });
});

await check('thinking on with Claude Code: her two offers', async () => {
  await using(await launchApp({ claude: true, settings: { ai: true } }), async page => {
    await status(page, ['Ready', 'Offline']);
    const end = await ending(page);
    assert.match(end.said, /build screens/);
    assert.strictEqual(end.words, "You're ready! Click me whenever you want help ✦");
    assert.deepStrictEqual(end.offers, ['Brainstorm with me', 'Build me a landing page']);
  });
});

await check("afterOnboarding hears each way out once: finished, ended, I'll explore and Skip setup", async () => {
  await using(await launchApp(), async page => {
    await page.evaluate(() => {
      const heard: string[] = [];
      Reflect.set(window, '__heard', heard);
      window.__fenmyr.afterOnboarding(e => heard.push(e.tour));
    });
    const heard = async () => {
      await still(page);
      return page.evaluate(() => {
        const h: unknown = Reflect.get(window, '__heard');
        return Array.isArray(h) ? h.map(String) : [];
      });
    };
    // finished: Continue through every step
    await startTour(page);
    for (let i = 0; i < 8 && (await look(page)).on; i++) await next(page);
    assert.deepStrictEqual(await heard(), ['finished']);
    // ended early
    await toStep(page, 'connect');
    await page.click('#coachSkip');
    assert.deepStrictEqual(await heard(), ['finished', 'ended']);
    // setup's two ways out without the tour
    const toLast = async () => {
      while (!(await page.evaluate(() => document.getElementById('onboard')?.classList.contains('last'))))
        await page.click('#obNext');
    };
    const toSetup = async () => {
      await page.evaluate(() => window.__fenmyr.openSetup());
      await page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
    };
    await toSetup();
    await page.click('#obSkip');
    assert.deepStrictEqual(await heard(), ['finished', 'ended', 'skipped']);
    await toSetup();
    await toLast();
    await page.click('#obExplore');
    assert.deepStrictEqual(await heard(), ['finished', 'ended', 'skipped', 'skipped']);
    // Show me around is not a way out: the tour it starts is
    await toSetup();
    await toLast();
    await page.click('#obTour');
    await page.waitForFunction(() => document.getElementById('coach')?.classList.contains('on'));
    assert.strictEqual((await heard()).length, 4, 'nothing yet');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));
    assert.deepStrictEqual(await heard(), ['finished', 'ended', 'skipped', 'skipped', 'ended']);
  });
});

await check('/tour in her chat starts the tour on an ordinary board', async () => {
  await using(await launchApp({ settings: { ai: false } }), async page => {
    await page.keyboard.press('m');
    await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
    // the slash menu lists it under In this chat
    await page.fill('#mcInput', '/');
    await page.waitForFunction(() => !!document.querySelector('.slash-menu:not([hidden]) [data-key="tour"]'));
    const group = await page.evaluate(() => {
      const heads = [...document.querySelectorAll('.slash-menu > *')];
      const at = heads.findIndex(e => e.getAttribute('data-key') === 'tour');
      return heads.slice(0, at).findLast(e => e.classList.contains('slash-group'))?.textContent;
    });
    assert.strictEqual(group, 'In this chat');
    await page.fill('#mcInput', '/tour');
    await page.press('#mcInput', 'Enter');
    await page.waitForFunction(() => document.getElementById('coach')?.classList.contains('on'));
    await still(page);
    const m = await look(page);
    assert.strictEqual(m.id, 'tools');
    assert.strictEqual(m.counter, '1 of 6');
    assert.ok(!(await page.locator('#myra.chat').count()), 'the chat closes for the tour');
  });
});

release.remove();
if (failed.length) {
  console.error(failed.join('\n'));
  process.exit(1);
}
console.log('TOUR END OK');

// Opening the chat on nothing makes Myra tilt her head once she has stopped moving, and that tilt belongs to that
// opening. It used to wait for as long as she kept moving, then look only at whether the chat was empty, so a chat that
// had been used and then emptied by New chat got a late tilt. That is the likely cause of the timer smoke test's rare
// failure in CI, where her timer hops could keep the tilt from its first click on her box waiting past a later New chat,
// so her face at a break's end read curious.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 140, r: 0, title: 'A note' };
const board = { id: 'w', name: 'Wonder', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };
const l = await launch({ boards: [board], open: 'w' });
const { page } = l;

const pose = () => page.evaluate(() => window.__fenmyr.currentPose());
const openChat = async () => {
  await page.evaluate(() => document.querySelector<HTMLElement>('#mPill')?.click());
  await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
};
// stands in for a run of hops: while her slot has an animation, the tilt waits
const keepMoving = (ms: number) =>
  page.evaluate(ms => {
    document.getElementById('gooSlot')?.animate([{ opacity: 1 }, { opacity: 1 }], ms);
  }, ms);
const stillSlot = () => page.waitForFunction(() => !document.getElementById('gooSlot')?.getAnimations().length);
const closeChat = async () => {
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('#mcClose')?.click();
    window.__fenmyr.stopAnim();
  });
  await page.waitForFunction(() => !document.getElementById('myra')?.classList.contains('chat'));
};

const c = checks({ before: () => page.evaluate(() => window.__fenmyr.stopAnim()) });
const { check } = c;

try {
  await check('an empty chat opened brings her tilt once she is still', async () => {
    await openChat();
    await page.waitForFunction(() => window.__fenmyr.currentPose() === 'curious');
    await closeChat();
  });

  await check('a chat used while she moved and then emptied by New chat brings no late tilt', async () => {
    await openChat();
    await keepMoving(3000);
    await page.fill('#mcInput', '/timer abc');
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.waitForFunction(() => document.querySelectorAll('#mcList > *').length > 0);
    // New chat tilts her at once; that tilt is its own, so it is stopped to leave only a late one to see
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('#mcNew')?.click();
      window.__fenmyr.stopAnim();
    });
    await stillSlot();
    // sleeps on purpose: the old tilt looked again every 40 ms, so this waits out its next looks
    await page.waitForTimeout(300);
    await still(page);
    assert.strictEqual(await pose(), null, 'no tilt from the first opening');
    await closeChat();
  });
} finally {
  await l.close();
}
c.done();

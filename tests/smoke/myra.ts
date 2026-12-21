import { still } from '../support/settled.ts';
import { animations } from './animations.ts';
import { closeChat, freshChat, landedHome, landedOnPerch, pill, pose, type Smoke, send, until } from './kit.ts';

// her chat closed and her back on her button, whatever she was doing
const rest = async (t: Smoke) => {
  const perched = await t.page.evaluate(() => {
    window.__fenmyr.stopAnim();
    return window.__fenmyr.perched();
  });
  if (perched) await closeChat(t);
};

// Myra herself: perching on the chat, curiosity, Esc and M, and what she does when asked to animate.
export async function myra(t: Smoke) {
  await perch(t);
  await curious(t);
  await curiousOnOpen(t);
  await escAndM(t);
  await animations(t);
}

// with the chat open she hops out of her box and perches at the start of the chat's header; closing sends her home;
// toggling it over and over makes her dizzy; clicking her makes her do something
async function perch(t: Smoke) {
  const { page } = t;
  const where = () =>
    page.evaluate(() => {
      const g = (sel: string) => {
        const b = window.__t.el(sel).getBoundingClientRect();
        return { l: b.left, t: b.top, r: b.right, b: b.bottom };
      };
      return { slot: g('#gooSlot'), perch: g('#mcPerch'), name: g('#mName'), perched: window.__fenmyr.perched() };
    });
  const chatBox = () =>
    page.evaluate(() => {
      const b = window.__t.el('#mChat').getBoundingClientRect();
      return { l: b.left, r: b.right };
    });
  const thinking = (on: boolean) => page.evaluate(on => window.__t.el('#myra').classList.toggle('thinking', on), on);
  await page.evaluate(() => {
    window.__t.el('#myra').classList.remove('chat');
    window.__t.el('#mcInput').blur();
    window.__fenmyr.perchGoo(false);
    window.__fenmyr.dizzyAuto(true);
  });
  await landedHome(t);
  await still(page);
  const home = await where();
  await page.click('#mPill');
  await landedOnPerch(t);
  await still(page);
  const up = await where();
  await page.click('#gooSlot');
  const clicked = await page.evaluate(() => window.__fenmyr.lastAnimName());
  await page.evaluate(() => window.__fenmyr.stopAnim());
  await pill(t);
  await landedHome(t);
  await still(page);
  const back = await where();
  for (let i = 0; i < 5; i++) await pill(t);
  await until(t, () => window.__fenmyr.currentPose() === 'dizzy');
  const dizzy = await pose(t);
  await page.evaluate(() => window.__fenmyr.stopAnim());
  if (await page.evaluate(() => window.__fenmyr.perched())) await pill(t);
  await landedHome(t);
  // while she is thinking her box does not change width, so the chat stays put and she stays in its header
  await page.click('#mPill');
  await landedOnPerch(t);
  const chat0 = await chatBox();
  await thinking(true);
  await still(page);
  const thinkSnap = await where(),
    chat1 = await chatBox();
  await thinking(false);
  await pill(t);
  await landedHome(t);
  await thinking(true);
  await page.click('#mPill');
  await landedOnPerch(t);
  await still(page);
  const lateSnap = await where(),
    chat2 = await chatBox();
  await thinking(false);
  await still(page);
  const afterSnap = await where();
  await pill(t);
  await landedHome(t);
  await page.evaluate(() => window.__fenmyr.dizzyAuto(false));
  type Snap = Awaited<ReturnType<typeof where>>;
  const onPerch = (s: Snap) => Math.abs(s.slot.l - s.perch.l) < 3 && Math.abs(s.slot.t - s.perch.t) < 4;
  // what backHome compares: it failed once in CI with only its name, so a failure now says where she was and by how much
  t.check('perchWhere', true, { home: home.slot, up: up.slot, back: back.slot, backPerched: back.perched });
  t.checkAll('perch', {
    hopsUp: up.perched && onPerch(up),
    namesStay: Math.abs(up.name.l - home.name.l) < 1 && Math.abs(up.name.t - home.name.t) < 1,
    backHome: !back.perched && Math.abs(back.slot.l - home.slot.l) < 2 && Math.abs(back.slot.t - home.slot.t) < 2,
    click: clicked !== '',
    dizzy: dizzy === 'dizzy',
    stillWhenThinking:
      onPerch(thinkSnap) &&
      Math.abs(chat1.l - chat0.l) < 1 &&
      onPerch(lateSnap) &&
      onPerch(afterSnap) &&
      Math.abs(chat2.l - chat0.l) < 1,
  });
}

// a fresh chat: she tilts her head with a question mark
async function curious(t: Smoke) {
  const { page } = t;
  await page.evaluate(() => {
    window.__fenmyr.stopAnim();
    window.__t.el('#myra').classList.add('chat');
  });
  await page.click('#mcNew');
  await until(t, () => window.__fenmyr.currentPose() === 'curious');
  const pose1 = await pose(t);
  // she holds the face for about three seconds and lets it go
  await until(t, () => window.__fenmyr.currentPose() === null);
  const pose2 = await pose(t);
  await page.evaluate(() => {
    window.__t.el('#myra').classList.remove('chat');
    window.__t.el('#mcInput').blur();
  });
  t.checkAll('curious', {
    onNewChat: pose1 === 'curious',
    ends: pose2 === null,
    named: await page.evaluate(
      () => window.__fenmyr.animNames().includes('curious') && window.__fenmyr.animName('hmm') === 'curious',
    ),
  });
}

// opening an empty chat from the button also makes her curious (once she has landed); not when the chat already has something in it
async function curiousOnOpen(t: Smoke) {
  const { page } = t,
    reset = async () => {
      await rest(t);
      await landedHome(t);
    };
  await reset();
  await page.evaluate(() => {
    window.__t.click('#mcNew');
    window.__fenmyr.stopAnim();
  });
  await pill(t);
  await until(t, () => window.__fenmyr.currentPose() === 'curious');
  const empty = await pose(t);
  await send(t, '/fit');
  await reset();
  await pill(t);
  // she tilts her head once she has landed, and only over an empty chat
  await landedOnPerch(t);
  const full = await pose(t);
  await reset();
  await freshChat(t);
  t.checkAll('curiousOnOpen', { empty: empty === 'curious', notWhenNotEmpty: full !== 'curious' });
}

// Esc closes the chat and gives the cursor back to what had it before it opened, here her box, so M opens it again and
// nothing is typed into the hidden box; "Throw a berry party" plays the party even though it has no "can you" in it
async function escAndM(t: Smoke) {
  const { page } = t;
  await rest(t);
  await landedHome(t);
  // a click on her box gives it the cursor before it opens the chat, which the page's own click doesn't do
  await page.evaluate(() => window.__t.el('#mPill').focus());
  await pill(t);
  await landedOnPerch(t);
  await page.evaluate(() => window.__t.el('#mcInput').focus());
  await page.keyboard.press('Escape');
  const closed = await page.evaluate(() => ({
    chat: window.__t.el('#myra').classList.contains('chat'),
    inChat: window.__t.el('#mChat').contains(document.activeElement),
    focused: document.activeElement?.id,
  }));
  await page.keyboard.press('m');
  await until(t, () => window.__t.el('#myra').classList.contains('chat') && document.activeElement?.id === 'mcInput');
  const reopened = await page.evaluate(() => ({
    chat: window.__t.el('#myra').classList.contains('chat'),
    val: window.__t.field('#mcInput').value,
    focused: document.activeElement?.id,
  }));
  await page.evaluate(() => window.__t.el('#mcInput').blur());
  await page.keyboard.press('Escape');
  const outsideEsc = await page.evaluate(() => window.__t.el('#myra').classList.contains('chat'));
  await page.evaluate(() => window.__t.el('#mcInput').focus());
  await page.keyboard.press('Escape');
  await rest(t);
  await landedHome(t);
  const asks = await page.evaluate(() =>
    ['Throw a berry party', 'host a party', 'plan the party board', 'let us celebrate']
      .map(q => window.__fenmyr.animRequest(q))
      .join('|'),
  );
  t.checkAll('escM', {
    closes: !closed.chat && !closed.inChat,
    focusToBox: closed.focused === 'mPill',
    stillOpenOnBoardEsc: outsideEsc,
    mReopens: reopened.chat && reopened.val === '' && reopened.focused === 'mcInput',
    throwParty: asks === 'party|party||party',
  });
}

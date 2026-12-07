import fs from 'node:fs';
import path from 'node:path';
import { chatOpen, type Smoke, send } from './kit.ts';

const note = (i: number, text: string) => ({
  id: `sl${i}`,
  type: 'note' as const,
  x: (i % 2) * 300,
  y: Math.floor(i / 2) * 200,
  w: 220,
  h: 140,
  color: 'white',
  body: text,
  r: 0,
});

// / lists what Myra can do without AI, in groups, Ctrl+F opens her with /find ready; /find opens the find bar over the bottom bar (live search, cycling, closes)
export async function slash(t: Smoke) {
  const { page } = t;
  await page.evaluate(
    cards => {
      const M = window.__fenmyr;
      M.board.cards.length = 0;
      M.board.cards.push(...cards);
      M.renderAll();
    },
    ['Pick cloudberries', 'Buy bread', 'cloudberry jam', 'Plan the trip'].map((x, i) => note(i, x)),
  );
  await page.keyboard.press('Control+f');
  const f1 = await page.evaluate(() => ({
    chat: window.__t.el('#myra').classList.contains('chat'),
    val: window.__t.field('#mcInput').value,
    focus: document.activeElement?.id,
  }));
  await page.keyboard.type('cloud');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const bar = () =>
    page.evaluate(() => {
      const T = window.__t,
        b = T.el('#findBar'),
        d = T.el('#dock').getBoundingClientRect(),
        r = b.getBoundingClientRect(),
        prev = T.el('#fbPrev');
      return {
        shown: !b.hidden,
        count: T.text('#fbCount'),
        focus: document.activeElement?.id,
        dim: document.querySelectorAll('.card.dim').length,
        cur: document.querySelectorAll('.card.find-cur').length,
        above: Math.abs(r.bottom - (d.top - 12)) < 1.5,
        centred: Math.abs(r.left + r.right - (d.left + d.right)) < 3,
        prevOff: prev instanceof HTMLButtonElement && prev.disabled,
      };
    });
  const b1 = await bar();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  const b2 = await bar();
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.press('Shift+Enter');
  await page.waitForTimeout(250);
  const b3 = await bar();
  await page.fill('#fbQ', 'trip');
  await page.waitForTimeout(400);
  const b4 = await bar();
  await page.fill('#fbQ', 'zebra');
  await page.waitForTimeout(400);
  const b5 = await bar();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const b6 = await bar();
  await page.click('#mPill');
  await page.waitForTimeout(200);
  await page.fill('#mcInput', '/');
  const menu = await page.evaluate(() =>
    window.__t
      .all('.slash-menu > *')
      .map(b => b.dataset.key ?? `#${b.textContent}`)
      .join(),
  );
  await page.keyboard.press('Escape');
  const closed = await page.evaluate(
    () => window.__t.el('.slash-menu').hidden && window.__t.el('#myra').classList.contains('chat'),
  );
  await page.fill('#mcInput', '/tidy');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const said = await page.evaluate(() => (window.__t.all('#mcList .mc-msg').pop()?.textContent ?? '').trim());
  t.checkAll('slash', {
    open: f1.chat && f1.val === '/find ' && f1.focus === 'mcInput',
    barOpens: b1.shown && b1.focus === 'fbQ' && b1.count === '1 of 2',
    dims: b1.dim === 2 && b1.cur === 1,
    aboveTheBottomBar: b1.above && b1.centred,
    cycles: b2.count === '2 of 2' && b3.count === '2 of 2',
    live: b4.count === '1 of 1' && b4.prevOff,
    none: b5.count === 'No matches' && b5.dim === 0,
    closes: !b6.shown && b6.dim === 0 && b6.cur === 0,
    menu:
      menu ===
      '#On this board,find,tag,tidy,due,fit,timer,template,#Make something,project,folder,board,vibe,#In this chat,birthday,animate,clear,tour,help',
    closed,
    tidy: /Lined 4 notes/.test(said),
  });
  await page.evaluate(() => {
    window.__t.click('#mcNew');
    window.__fenmyr.stopAnim();
    window.__t.el('#mcInput').blur();
  });
}

// every slash command is in Myra's instructions (the app hands over its own list), so a new command is known to her without editing a prompt file
export async function commandsInPrompt(t: Smoke) {
  const { page } = t;
  const names = await page.evaluate(() => window.__fenmyr.slashNames());
  await chatOpen(t, true);
  await send(t, 'what can you do?', () =>
    /hi from fake claude/.test(document.getElementById('mcList')?.textContent ?? ''),
  );
  const pr = fs.readFileSync(path.join(t.data, 'prompt.txt'), 'utf8');
  await page.evaluate(() => {
    window.__t.el('#myra').classList.remove('chat');
    window.__t.el('#mcInput').blur();
  });
  t.checkAll('cmdsInPrompt', {
    all: names.length >= 8 && names.every(n => pr.includes(`/${n}`)),
    section: pr.includes('SLASH COMMANDS:'),
    examples: pr.includes('/timer 2m10s tea') && pr.includes('[hop, wiggle'),
    notBoardData: !pr.includes('"commands"'),
  });
}

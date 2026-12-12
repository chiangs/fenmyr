// Myra's chat on a prototype board: docked open on the right, her replies inside it, the input's height grip, pictures
// pasted into it going on the board, no way to close it, and a process board's own greeting and starters.
import assert from 'node:assert';
import fs from 'node:fs';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { rect, still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-proto-chat-');
const note = { id: 'n1', type: 'note', x: 40, y: 40, w: 220, h: 120, text: 'People miss the promo field' };
const l = await launch({ boards: [{ id: 'plain', name: 'Plain', cards: [note], links: [], tray: [] }], open: 'plain' });
const { page } = l;
const inputHeight = async () => {
  await still(page);
  return page.evaluate(() => document.getElementById('mcInput')?.offsetHeight ?? 0);
};

try {
  await openPrototype(page, repo);
  await page.waitForFunction(() => window.__fenmyr?.curBoard()?.id === 'pb');
  await still(page);

  const places = await page.evaluate(() => {
    const r = (s: string) => document.querySelector(s)?.getBoundingClientRect();
    return {
      boardLeft: r('[data-p="canvas"]')?.left,
      chatLeft: r('#prChat')?.left,
      codeRight: r('[data-p="code"]')?.right,
      pill: getComputedStyle(document.getElementById('mPill') ?? document.body).display,
      gooInHeader: !!document.querySelector('#prChat .mc-head #gooSlot'),
    };
  });
  assert.ok(
    (places.boardLeft ?? 99) < 5 && (places.chatLeft ?? 0) >= (places.codeRight ?? 9e9),
    'the board is on the left and Myra on the right',
  );
  assert.ok(places.pill === 'none' && places.gooInHeader, 'her button is gone and she sits in the chat header');
  assert.match(
    await page.evaluate(() => document.getElementById('mcList')?.textContent ?? ''),
    /What are we building\?[\s\S]*the preview runs what I build, and the code pane shows its files/,
    'she asks what she’s building',
  );

  await page.evaluate(() => window.__fenmyr.applyMyra({ say: 'A reply for the chat.', next: ['Build it'] }, 'hello'));
  await page.waitForFunction(() => document.getElementById('mcList')?.textContent?.includes('A reply for the chat.'));
  await still(page);
  assert.match(
    await page.evaluate(() => document.getElementById('mcList')?.textContent ?? ''),
    /A reply for the chat\./,
    'her replies land in the chat',
  );
  const inside = await page.evaluate(() => {
    const m = [...document.querySelectorAll('#mcList .mc-msg.myra')].pop()?.getBoundingClientRect(),
      c = document.getElementById('mcList')?.getBoundingClientRect();
    return !!m && !!c && m.left >= c.left && m.right <= c.right && m.top >= c.top && m.bottom <= c.bottom;
  });
  assert.ok(inside, 'and are drawn inside it, not over the board');
  assert.ok(
    !(await page.evaluate(() => document.getElementById('mBubble')?.classList.contains('on'))),
    'never in the bubble',
  );

  await page.fill('#mcInput', '/timer 25 write the intro');
  await page.keyboard.press('Control+Enter');
  await page.waitForSelector('#timerChip:not([hidden])');
  // the chip's countdown bar is a transition that runs for the whole timer, so the page is not still while it counts
  await page.waitForFunction(() => {
    const chip = document.getElementById('timerChip');
    return !!chip && getComputedStyle(chip).opacity === '1' && chip.getAnimations().length === 0;
  });
  const covered = await page.evaluate(() => {
    const t = document.getElementById('timerChip')?.getBoundingClientRect(),
      c = document.getElementById('prChat')?.getBoundingClientRect();
    return !t || !c || (t.left < c.right && t.right > c.left && t.top < c.bottom && t.bottom > c.top);
  });
  await page.click('#tcX');
  assert.ok(!covered, 'a timer’s chip never covers the docked chat');

  assert.strictEqual(
    await page.locator('#prChat .mc-grip.rz-grip svg').count(),
    1,
    'the input’s handle is the panels’ height grip',
  );
  const box = await rect(page, '#prChat .mc-grip');
  const before = await inputHeight();
  await page.mouse.move(box.x + box.width / 2, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 115, { steps: 5 });
  await page.mouse.up();
  const after = await inputHeight();
  assert.ok(after >= before + 100, `dragging the handle makes the input taller (${before} to ${after})`);
  await page.dblclick('#prChat .mc-grip');
  assert.strictEqual(await inputHeight(), before, 'and a double-click puts it back');
  await page.fill('#mcInput', Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n'));
  await still(page);
  const long = await page.evaluate(() => ({
    h: document.getElementById('mcInput')?.offsetHeight ?? 0,
    count: document.getElementById('mcLines')?.hidden === false ? document.getElementById('mcLines')?.textContent : '',
  }));
  assert.deepStrictEqual(
    long,
    { h: before, count: '12 lines' },
    'a long draft scrolls with a count; the box keeps its height',
  );
  await page.fill('#mcInput', '');

  const cards = await page.evaluate(() => window.__fenmyr.curBoard()?.cards.length ?? 0);
  await page.evaluate(() => {
    const png = Uint8Array.from(
      atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
      c => c.charCodeAt(0),
    );
    const dt = new DataTransfer();
    dt.items.add(new File([png], 'sketch.png', { type: 'image/png' }));
    document
      .getElementById('mcInput')
      ?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForFunction(n => {
    const b = window.__fenmyr.curBoard(),
      img = b?.cards.find(c => c.type === 'image');
    return (b?.cards.length ?? 0) > n && !!img && window.__fenmyr.sel.includes(img.id);
  }, cards);
  const pasted = await page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    const img = b?.cards.find(c => c.type === 'image');
    return { n: b?.cards.length ?? 0, selected: !!img && window.__fenmyr.sel.includes(img.id) };
  });
  assert.ok(pasted.n === cards + 1 && pasted.selected, 'a picture pasted into the chat goes on the board, selected');

  await page.keyboard.press('Escape');
  await page.evaluate(() => document.getElementById('mcClose')?.click());
  assert.ok(
    await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat')),
    'neither Esc nor the close button closes it',
  );

  // a process's empty chat is about mapping a process, never screens or wireframes
  await openPrototype(page, repo, { id: 'pp', name: 'Expense approval', kind: 'process' });
  await page.waitForFunction(() => window.__fenmyr?.curBoard()?.id === 'pp');
  await page.waitForFunction(() =>
    document.getElementById('mcList')?.textContent?.includes('What process are we mapping?'),
  );
  const empty = await page.evaluate(() => ({
    text: document.getElementById('mcList')?.textContent ?? '',
    ideas: [...document.querySelectorAll('#mcList .mc-ideas button')].map(b => b.textContent),
  }));
  assert.match(
    empty.text,
    /What process are we mapping\?[\s\S]*The preview runs it case by case/,
    'her process greeting',
  );
  assert.doesNotMatch(empty.text, /wireframe|screen|Mobbin/i, 'no screens on a process board');
  assert.deepStrictEqual(
    empty.ideas,
    ['Help me map a process', 'Which steps should I start with?'],
    'process starters',
  );

  assert.deepStrictEqual(l.errors, []);
  console.log('PROTO CHAT OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}

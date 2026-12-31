// Edit and resend when the chat it is in goes away: another board and back, New chat, Clear all chats, a deleted board,
// a restart. Nothing of a message is held once it can't be edited. And in a prototype's chat, which is the board's own.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { replyBoard } from './fixtures/boards.ts';
import { alive } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { editKit, PNG } from './support/editKit.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';

const c = checks({ progress: true });
const { work, repo } = freshRepo('fenmyr-edit-sent-');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-edit-sent-data-'));
const settings = { chatKeep: 'board' };
let l = await launch({
  boards: [replyBoard('one', 'One'), replyBoard('two', 'Two'), replyBoard('gone', 'Gone')],
  open: 'one',
  claude: true,
  settings,
  data,
});
const { page } = l;
const k = await editKit(l, c);
const { check, edit, under, box, resend, editing, until, mine, inBox, held, stored, stop, begin, go } = k;
const NOTHING = { sent: 0, edits: 0 };
const clearAll = async () => {
  await page.evaluate(() => document.getElementById('clearChats')?.click());
  await until('the chat is empty', async () => !(await mine()).length);
};

try {
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mcInput')?.checkVisibility({ visibilityProperty: true }));
  await still(page);

  await check('an edit belongs to its board and is there on return, in the box it was in', async () => {
    await stop('slow across boards');
    await page.fill('#mcInput', 'the draft of one');
    await edit.click();
    await box.fill('across, reworded');
    await go('two');
    assert.deepStrictEqual([await inBox(), await editing(), await under()], ['', null, []]);
    await go('one');
    const now = await editing();
    assert.deepStrictEqual([now?.of, now?.words, now?.send], ['slow across boards', 'across, reworded', 'Resend']);
    await resend.click();
    await k.sentFor('across, reworded');
    await k.asSend();
    assert.deepStrictEqual(await mine(), [{ words: 'across, reworded', mark: null }]);
    assert.strictEqual(await inBox(), 'the draft of one');
  });

  await check(
    'New chat puts the message away without its Edit, and the words being written go to the box',
    async () => {
      await stop('slow put away');
      await edit.click();
      await box.fill('reworded');
      await page.click('#mcNew');
      assert.strictEqual(await inBox(), 'reworded');
      assert.deepStrictEqual(await held(), NOTHING);
      await page.click('#mcHist');
      await page.locator('.mh-open', { hasText: 'slow put away' }).click();
      assert.deepStrictEqual(await mine(), [{ words: 'slow put away', mark: 'Stopped' }]);
      assert.deepStrictEqual(await under(), []);
      await stop('slow put away too');
      await page.fill('#mcInput', 'my own');
      await edit.click();
      await page.click('#mcNew');
      assert.strictEqual(await inBox(), 'my own', 'unless it holds words already');
    },
  );

  await check('after Clear all chats, or once its board is deleted, nothing of it is held', async () => {
    await k.pick('dot.png', PNG, 'image/png');
    await stop('slow to clear');
    await edit.click();
    assert.deepStrictEqual(await held(), { sent: 1, edits: 1 });
    await clearAll();
    assert.deepStrictEqual(await held(), NOTHING);
    assert.strictEqual(await inBox(), '');
    assert.strictEqual(await editing(), null);

    const pid = await begin('slow while clearing');
    await clearAll();
    await page.click('.mc-send');
    await k.gone(pid);
    k.letGo();
    assert.deepStrictEqual(await held(), NOTHING, 'stopped after the clearing, it is still gone');

    await go('gone');
    await stop('slow on a board that goes');
    await edit.click();
    await go('one');
    assert.deepStrictEqual(await held(), { sent: 1, edits: 1 });
    await page.evaluate(async () => {
      await window.Fenmyr.remove('gone');
      await window.__fenmyr.refreshBoards();
    });
    await go('two');
    assert.deepStrictEqual(await held(), NOTHING);
    await go('one');
  });

  await check('it works in a prototype’s chat', async () => {
    await openPrototype(page, repo);
    await page.waitForFunction(() => window.__fenmyr?.curBoard()?.id === 'pb');
    await still(page);
    const pid = await begin('slow in the prototype');
    await page.locator('#prChat .mc-edit').click();
    await box.fill('in the prototype, again');
    await resend.click();
    await k.gone(pid);
    k.letGo();
    await k.sentFor('in the prototype, again');
    await k.asSend('#prChat .mc-send');
    assert.deepStrictEqual(await mine(), [{ words: 'in the prototype, again', mark: null }]);
    await go('one');
    await page.click('#mPill');
    await still(page);
  });

  await check('after a restart the message is there with no Edit', async () => {
    await stop('slow before a restart');
    await edit.click();
    const line = () => stored('one').chat?.find((m: { stopped?: true }) => m.stopped);
    await until('the file has it', () => !!line());
    assert.deepStrictEqual(Object.keys(line()).sort(), ['stopped', 't', 'text', 'who'], 'the line holds nothing new');
    assert.deepStrictEqual(l.errors, []);
    await l.close();
    l = await launch({ open: 'one', claude: true, settings, data });
    await l.page.click('#mPill');
    await still(l.page);
    assert.strictEqual(await l.page.locator('#mcList .mc-stopped').count(), 1);
    assert.strictEqual(await l.page.locator('#mcList .mc-edit').count(), 0);
  });
  assert.deepStrictEqual(l.errors, []);
} finally {
  k.letGo();
  for (const s of k.started()) if (alive(s.pid)) process.kill(s.pid);
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
  fs.rmSync(data, { recursive: true, force: true });
}
c.done();
console.log('EDIT SENT AWAY OK');

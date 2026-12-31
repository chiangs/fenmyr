// What an edit of the last message must not cost: the focus while it is open, whatever is drawn round it, so no key
// meant for it reaches the board, and what went with the message when that is refused or left behind meanwhile.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { replyBoard } from './fixtures/boards.ts';
import { alive } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { editKit, PNG } from './support/editKit.ts';
import { launch } from './support/launch.ts';
import { longText, pasteIntoChat } from './support/paste.ts';
import { quiet, still } from './support/settled.ts';
import { LINE } from './support/stopKit.ts';

const c = checks({ progress: true });
const l = await launch({
  boards: [replyBoard('one', 'One'), replyBoard('two', 'Two')],
  open: 'one',
  claude: true,
  settings: { chatKeep: 'board' },
});
const { page } = l;
const k = await editKit(l, c);
const { check, edit, under, box, resend, cancel, editing, until, mine, said, inBox, added, select } = k;
const { begin, stop, go } = k;
const focused = () =>
  page.evaluate(() => {
    const at = document.activeElement;
    return at?.closest('.mc-editing') ? 'the edit' : at?.matches('.mc-edit') ? 'its button' : at?.id;
  });
const settled = () => quiet(page, { motion: false });

// the next question is refused when the test says so
async function refusable() {
  await page.evaluate(() => {
    const ask = window.Fenmyr.ask;
    window.Fenmyr.ask = () =>
      new Promise((_, no) => {
        Reflect.set(window, 'refuse', () => {
          window.Fenmyr.ask = ask;
          Reflect.deleteProperty(window, 'refuse');
          no(Object.assign(new Error('Not sent. A stand-in refusal.'), { code: 'not-sent' }));
        });
      });
  });
}
const asked = () => page.waitForFunction(() => Reflect.has(window, 'refuse'));
async function refuse() {
  await page.evaluate(() => Reflect.get(window, 'refuse')());
  await until('she says so', async () => (await said()).some(t => t.startsWith('Not sent.')));
  await settled();
}

try {
  await page.click('#mPill');
  await still(page);

  await check('a new plan drawn during an edit leaves the writing where it was, and the board alone', async () => {
    const plan = (n: number) =>
      until(`plan ${n}`, async () => (await said()).filter(t => t.includes('If you say yes')).length === 1);
    k.reply({ say: 'plan', remove: ['n1', 'n2', 'n4'] });
    await k.send('plan it');
    await plan(1);
    await k.asSend();
    await select(['n3']);
    await begin('slow change the plan');
    await edit.click();
    await box.fill('half typed');
    await page.keyboard.press('ArrowLeft');
    k.reply({ say: 'other plan', remove: ['n1', 'n2'] });
    k.letGo();
    await k.asSend();
    await plan(2);
    await settled();
    k.reply({ say: 'ok' });
    assert.strictEqual(await focused(), 'the edit');
    await page.keyboard.press('Backspace');
    assert.strictEqual((await editing())?.words, 'half typd', 'the key goes where the caret was');
    assert.ok(await page.evaluate(() => window.__fenmyr.board.cards.some((x: { id: string }) => x.id === 'n3')));
  });

  await check('her answer takes the button away and the box at the bottom has the focus', async () => {
    await begin('slow with the button');
    await edit.click();
    await page.keyboard.press('Escape');
    assert.strictEqual(await focused(), 'its button');
    k.letGo();
    await k.asSend();
    await settled();
    assert.deepStrictEqual([await under(), await focused()], [[], 'mcInput']);
  });

  await check('Esc cancels from Cancel and Resend too, and the chat stays', async () => {
    await begin('slow from a button');
    await edit.click();
    await cancel.focus();
    await page.keyboard.press('Escape');
    assert.strictEqual(await editing(), null);
    await edit.click();
    await resend.focus();
    await page.keyboard.press('Escape');
    assert.strictEqual(await editing(), null);
    await still(page);
    assert.ok(await page.locator('#mChat').isVisible());
  });

  await check('a message refused while it is edited comes back whole when the edit is cancelled', async () => {
    await refusable();
    await k.pick('dot.png', PNG, 'image/png');
    await pasteIntoChat(page, longText(85));
    await k.send('refused');
    await asked();
    await edit.click();
    await box.fill('edited words');
    await refuse();
    assert.deepStrictEqual([await inBox(), await added()], ['', []], 'not before');
    await cancel.click();
    await settled();
    assert.strictEqual(await inBox(), 'refused');
    assert.deepStrictEqual(await added(), ['dot.png', 'Pasted text · 85 lines']);
    assert.deepStrictEqual(await under(), [], 'and is not to be edited as well');
  });

  await check('or by New chat, with the words as they were being written', async () => {
    await refusable();
    await k.pick('dot.png', PNG, 'image/png');
    await k.send('refused, then put away');
    await asked();
    await edit.click();
    await box.fill('edited words');
    await refuse();
    await page.click('#mcNew');
    await settled();
    assert.deepStrictEqual([await inBox(), await added()], ['edited words', ['dot.png']]);
    assert.strictEqual(await page.locator('#mcList .mc-empty').count(), 1, 'her greeting is drawn once');
  });

  await check(
    'her line about stopping goes also when the board was left and opened again before the stop',
    async () => {
      const pid = await begin('slow across boards');
      await go('two');
      await go('one');
      await k.asStop();
      await page.click('.mc-send');
      await k.gone(pid);
      k.letGo();
      await k.asSend();
      assert.deepStrictEqual(await mine(), [{ words: 'slow across boards', mark: 'Stopped' }]);
      await edit.click();
      await box.fill('across, reworded');
      await resend.click();
      await k.sentFor('across, reworded');
      await k.asSend();
      assert.deepStrictEqual(await mine(), [{ words: 'across, reworded', mark: null }]);
      assert.strictEqual(await k.lines(LINE), 0);
    },
  );

  await check('the open edit stays in sight as it grows and as a long answer comes under it', async () => {
    k.reply({ say: 'a long answer, line by line. '.repeat(60) });
    await k.answered('go on');
    k.reply({ say: 'ok' });
    await stop('slow under a long one');
    await edit.click();
    await box.fill(Array.from({ length: 10 }, (_, i) => `row ${i}`).join('\n'));
    await settled();
    const seen = () =>
      page.evaluate(() => {
        const list = document.querySelector('#mcList')?.getBoundingClientRect(),
          row = document.querySelector('.mc-editrow')?.getBoundingClientRect();
        return !!list && !!row && row.top >= list.top - 1 && row.bottom <= list.bottom + 1;
      });
    assert.ok(await seen(), 'as it grows');
    // the app's own question goes out, and her dots and then her answer are drawn under the edit
    k.reply({ say: 'a long answer, line by line. '.repeat(60) });
    fs.writeFileSync(k.hold, '');
    await page.evaluate(() => void window.__fenmyr.ask('slow words of the app'));
    await k.running('slow words of the app');
    await settled();
    assert.ok(await seen(), 'under her dots');
    k.letGo();
    await k.asSend();
    await settled();
    assert.ok(await seen(), 'under her answer');
    k.reply({ say: 'ok' });
  });

  await check('a message sent again while her notes are read never brings its first words back', async () => {
    const vault = path.join(l.data, 'vault');
    fs.cpSync(path.join(import.meta.dirname, 'sample-vault'), vault, { recursive: true });
    await page.evaluate(async at => {
      const app = window.__fenmyr,
        added = await window.Fenmyr.vaultAdd(at);
      app.board.vaultAccess = [{ vault: added.id, folders: [''], ai: true, write: false, writeTo: 'Myra' }];
      await app.openVaultPicker();
      document.getElementById('vaultPick')?.remove();
      app.applyToolbar();
      const search = window.Fenmyr.vaultSearch;
      window.Fenmyr.vaultSearch = async (...a) => {
        await new Promise(read => Reflect.set(window, 'readOn', read));
        window.Fenmyr.vaultSearch = search;
        return search(...a);
      };
    }, vault);
    await k.pick('dot.png', PNG, 'image/png');
    await k.chip('vault').click();
    await k.send('cloudberries first words');
    await page.waitForFunction(() => Reflect.has(window, 'readOn'));
    await edit.click();
    await box.fill('cloudberries reworded');
    await resend.click();
    await go('two');
    await page.evaluate(() => Reflect.get(window, 'readOn')());
    await settled();
    await go('one');
    await settled();
    assert.strictEqual(await inBox(), 'cloudberries reworded');
    assert.deepStrictEqual(await added(), ['dot.png']);
  });

  assert.deepStrictEqual(l.errors, []);
} finally {
  k.letGo();
  for (const s of k.started()) if (alive(s.pid)) process.kill(s.pid);
  await l.close();
}
c.done();
console.log('EDIT SENT KEPT OK');

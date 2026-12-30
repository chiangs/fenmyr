// Edit and resend, under the last message sent. The message is edited in its own place in the chat, its words alone, and
// all that went with it (a picture, a long paste, a vault, two cards and no web) goes again as it was. Editing stops
// nothing and leaves the box at the bottom, the strip and the selection alone. Sent again, it ends what she was doing and
// takes the message's place. Once her answer is in, or another line of the person's follows, it is too late: words being
// edited then go as a new message. Through the stand-in Claude Code, so what is sent again is what she is given.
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
  boards: [replyBoard('one', 'One')],
  open: 'one',
  claude: true,
  settings: { chatKeep: 'board', webAccess: true },
});
const { page } = l;
const k = await editKit(l, c);
const { check, edit, under, box, resend, cancel, editing, until, mine, said, inBox, added, selected, select } = k;
const { begin, stop, answered } = k;
const focused = () =>
  page.evaluate(() => document.activeElement?.closest('.mc-editing')?.className ?? document.activeElement?.id);
const LATE = 'This goes as a new message now.';

// what the person has ready for their next message, which an edit leaves alone
async function draft() {
  await select(['n3']);
  await k.pick('plan.md', Buffer.from('A plan'), 'text/markdown');
  await page.fill('#mcInput', 'half a thought');
}
async function isDraft() {
  assert.strictEqual(await inBox(), 'half a thought');
  assert.deepStrictEqual(await added(), ['plan.md']);
  assert.deepStrictEqual(await selected(), ['n3']);
}

try {
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mcInput')?.checkVisibility({ visibilityProperty: true }));
  const vault = path.join(l.data, 'vault');
  fs.cpSync(path.join(import.meta.dirname, 'sample-vault'), vault, { recursive: true });
  await page.evaluate(async vault => {
    const M = window.__fenmyr,
      v = await window.Fenmyr.vaultAdd(vault);
    M.board.vaultAccess = [{ vault: v.id, folders: [''], ai: true, write: false, writeTo: 'Myra' }];
    await M.openVaultPicker();
    document.getElementById('vaultPick')?.remove();
    M.applyToolbar();
  }, vault);
  await k.watchBridge();
  await still(page);

  await check('only its words are edited, nothing is stopped, and the rest goes again as it was', async () => {
    await select(['n1', 'n2']);
    await k.pick('dot.png', PNG, 'image/png');
    await pasteIntoChat(page, longText(90));
    await k.chip('vault').click();
    await page.click('#mcSees [data-chip="web"] .mcs-x');
    const pid = await begin('slow sort these cloudberries');
    assert.deepStrictEqual(await under(), ['slow sort these cloudberries'], 'as soon as it is sent');
    await draft();
    await edit.click();
    const open = { of: 'slow sort these cloudberries', hidden: true, send: 'Resend', note: '' };
    assert.deepStrictEqual(await editing(), { ...open, words: 'slow sort these cloudberries' });
    assert.strictEqual(await focused(), 'mc-editing');
    assert.strictEqual(await edit.count(), 0);
    await isDraft();
    assert.strictEqual((await k.button()).label, 'Stop', 'she goes on with it');

    await box.fill('changed my mind');
    await page.keyboard.press('Escape');
    assert.strictEqual(await editing(), null, 'Esc leaves the edit');
    assert.ok(await page.locator('#mChat').isVisible(), 'and not the chat');
    assert.deepStrictEqual(await mine(), [{ words: 'slow sort these cloudberries', mark: null }]);
    assert.ok(await page.locator('.mc-msg.me').isVisible());
    assert.ok(alive(pid), 'and it cost nothing');
    assert.deepStrictEqual(await k.stops(), []);

    // from the keyboard: the button has the focus again, Enter adds a line and Ctrl+Enter sends
    await page.keyboard.press('Enter');
    assert.strictEqual((await editing())?.words, 'slow sort these cloudberries', 'it starts from what was sent');
    await box.fill('sort these');
    await page.keyboard.press('Enter');
    await page.keyboard.type('by colour, cloudberries first');
    assert.strictEqual((await editing())?.words, 'sort these\nby colour, cloudberries first');
    await page.keyboard.press('Control+Enter');
    await k.gone(pid);
    const sent = await k.sentFor('sort these');
    assert.match(sent.prompt, /by colour, cloudberries first/);
    assert.deepStrictEqual(
      sent.files.map(f => f.name),
      ['dot.png', 'Pasted text.txt'],
      'its picture and its paste reach Claude Code again',
    );
    assert.match(sent.prompt, /"id":"n1"[^}]*"selected":true/, 'so do its cards');
    assert.doesNotMatch(sent.prompt, /"id":"n3"[^}]*"selected":true/, 'and not the one selected since');
    const allowed = sent.args[sent.args.indexOf('--allowedTools') + 1] ?? '';
    assert.ok(allowed.includes('Read') && !allowed.includes('WebSearch'), 'and the web stays out');
    await k.asSend();
    assert.deepStrictEqual(await mine(), [{ words: 'sort these\nby colour, cloudberries first', mark: null }]);
    const lines = await said();
    assert.strictEqual(lines.length, 1, 'one question and one answer, with nothing said of stopping');
    assert.match(lines[0] ?? '', /^ok.*notes from your vault/, 'for which she read the vault');
    await isDraft();
    assert.deepStrictEqual([await under(), await editing()], [[], null], 'her answer is in, so it is too late');
    assert.deepStrictEqual(await k.held(), { sent: 0, edits: 0 }, 'and nothing of it is kept');
    await until('the saved chat is the same two lines', () => k.stored('one').chat?.length === 2);
    assert.deepStrictEqual(Object.keys(k.stored('one').chat[0]).sort(), ['t', 'text', 'who'], 'with nothing new in it');
  });

  await check('an answer that comes during an edit stands, and the words go as a new message', async () => {
    await k.pick('dot.png', PNG, 'image/png');
    await begin('slow answered meanwhile');
    await edit.click();
    await box.fill('too late for that');
    k.letGo();
    await until('she answers', async () => (await said()).includes('ok'));
    await quiet(page, { motion: false });
    assert.deepStrictEqual(await editing(), {
      of: 'slow answered meanwhile',
      hidden: true,
      words: 'too late for that',
      send: 'Send',
      note: LATE,
    });
    assert.strictEqual(await focused(), 'mc-editing', 'the writing isn’t interrupted');
    await resend.click();
    const sent = await k.sentFor('too late for that');
    assert.deepStrictEqual(
      sent.files.map(f => f.name),
      ['dot.png'],
    );
    await k.asSend();
    assert.deepStrictEqual(
      (await mine()).map(m => m.words),
      ['slow answered meanwhile', 'too late for that'],
    );
    assert.ok(await page.locator('.mc-msg.me').first().isVisible(), 'the first is shown again');
  });

  await check('after a stop it stays, and her line about stopping goes with the message', async () => {
    await stop('slow stopped');
    await edit.click();
    await box.fill('  ');
    assert.ok(await resend.isDisabled(), 'no words are nothing to send');
    await page.keyboard.press('Control+Enter');
    assert.ok(await editing());
    await box.fill('stopped, again');
    await resend.click();
    await k.sentFor('stopped, again');
    await k.asSend();
    assert.deepStrictEqual(await mine(), [{ words: 'stopped, again', mark: null }]);
    assert.deepStrictEqual(await said(), ['ok']);
    // stopped by the key while it is being edited
    const pid = await begin('slow by the key');
    await edit.click();
    await page.keyboard.press('Control+.');
    await k.gone(pid);
    k.letGo();
    assert.strictEqual((await editing())?.send, 'Resend', 'the edit goes on');
    await cancel.click();
    assert.strictEqual((await mine()).at(-1)?.mark, 'Stopped');
    assert.deepStrictEqual(await under(), ['slow by the key']);
  });

  await check('only the last message has it, and the one before goes on when that is sent again', async () => {
    const pid = await begin('slow first');
    await k.queue('second');
    assert.deepStrictEqual(await under(), ['second']);
    await edit.click();
    await box.fill('second, reworded');
    await resend.click();
    assert.ok(alive(pid), 'the first is still being answered');
    k.letGo();
    await k.sentFor('second, reworded');
    await k.asSend();
    assert.deepStrictEqual(
      (await mine()).map(m => m.words),
      ['slow first', 'second, reworded'],
    );
    assert.deepStrictEqual(await said(), ['ok', 'ok']);
    assert.ok(!k.begun('second'), 'the one it replaced never reached Claude Code');

    // both stopped: her line is about the first as well, so it stays for it
    const again = await begin('slow third');
    await k.queue('fourth');
    await page.click('.mc-send');
    await k.gone(again);
    k.letGo();
    assert.deepStrictEqual(await under(), ['fourth']);
    await edit.click();
    await box.fill('fourth, reworded');
    await resend.click();
    await k.sentFor('fourth, reworded');
    await k.asSend();
    assert.deepStrictEqual((await mine()).slice(2), [
      { words: 'slow third', mark: 'Stopped' },
      { words: 'fourth, reworded', mark: null },
    ]);
    assert.strictEqual(await k.lines(LINE), 1);
  });

  await check('another line of the person’s, or words the app wrote, are the last line and have none', async () => {
    await stop('slow before another');
    await edit.click();
    await box.fill('kept while another goes');
    await answered('another');
    assert.strictEqual((await editing())?.note, LATE);
    assert.strictEqual((await editing())?.words, 'kept while another goes');
    await cancel.click();
    assert.deepStrictEqual(await under(), []);
    await stop('slow before a command');
    await k.send('/nothing');
    assert.deepStrictEqual(await under(), []);
    fs.writeFileSync(k.hold, '');
    await page.evaluate(() => void window.__fenmyr.ask('slow words of the app'));
    const pid = await k.running('slow words of the app');
    assert.deepStrictEqual(await under(), []);
    await page.click('.mc-send');
    await k.gone(pid);
    assert.deepStrictEqual(await under(), []);
  });

  await check('a message edited into a command runs it', async () => {
    await stop('slow to a command');
    await edit.click();
    await box.fill('/nothing');
    await resend.click();
    await until('she says what she can do', async () => (await said()).some(t => t.includes("I don't know /nothing")));
    assert.deepStrictEqual(await mine(), [{ words: '/nothing', mark: null }]);
    assert.deepStrictEqual(await editing(), null);
  });

  await check('a message refused while it is edited is sent again from there, and given back only once', async () => {
    await page.evaluate(() => {
      const ask = window.Fenmyr.ask;
      window.Fenmyr.ask = () =>
        new Promise((_, no) => {
          Reflect.set(window, 'refuse', () => {
            window.Fenmyr.ask = ask;
            no(Object.assign(new Error('Not sent. A stand-in refusal.'), { code: 'not-sent' }));
          });
        });
    });
    await pasteIntoChat(page, longText(85));
    await k.send('refused itself');
    await page.waitForFunction(() => Reflect.has(window, 'refuse'));
    await edit.click();
    await page.evaluate(() => Reflect.get(window, 'refuse')());
    await until('she says so', async () => (await said()).some(t => t.startsWith('Not sent.')));
    await quiet(page, { motion: false });
    assert.deepStrictEqual([await inBox(), await added()], ['', []]);
    assert.strictEqual((await editing())?.send, 'Resend');
    await box.fill('refused, then sent');
    await resend.click();
    const sent = await k.sentFor('refused, then sent');
    assert.deepStrictEqual(
      sent.files.map(f => f.name),
      ['Pasted text.txt'],
    );
    await k.asSend();
    assert.deepStrictEqual(await mine(), [{ words: 'refused, then sent', mark: null }]);
  });
  assert.deepStrictEqual(l.errors, []);
} finally {
  k.letGo();
  for (const s of k.started()) if (alive(s.pid)) process.kill(s.pid);
  await l.close();
}
c.done();
console.log('EDIT SENT OK');

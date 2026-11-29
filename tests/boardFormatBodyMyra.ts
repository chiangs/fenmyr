// Myra and a note's words (format 6): she is shown them as `body`, a note's and a doc's alike, with a rich note's formatting
// in the markers she writes in, and a note has no `text` for her; an edit with a `body` changes a note's words, and an add
// with one makes the note with them; a `body` with formatting makes the note rich; and her old key for them, `text`, is not
// read on a note, so nothing keeps an alias. Her `text` is still the words of a big title, and a recording's are its transcript. The
// prompt says which key is which (tests/myraPrompt.ts).
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, byId, card, rec } from './support/zipKit.ts';

const RICH = 'Zq **bold** and [a link](https://example.com)\n- Zqitem';
const at = (id: string, type: string, x: number, more: Record<string, unknown>) =>
  card(id, type, { x, y: 120, w: 200, h: 120, r: 0, ...more });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  cards: [
    at('n1', 'note', 0, { title: 'Zqnote', body: 'Zqnotebody', label: 'Zqpill' }),
    at('rn', 'note', 240, { body: RICH, rich: true }),
    at('bt', 'bigTitle', 480, { text: 'Zqbig' }),
    at('d1', 'doc', 720, { title: 'Zqdoc', body: 'Zqdocbody' }),
    at('au', 'voiceMemo', 960, { title: 'Zqmemo', transcript: 'Zqtranscript' }),
  ],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [onPage], open: 'b1', claude: true });
const { page } = l;
const cardsOnPage = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.cards ?? [])));
const stored = async (id: string) => (await cardsOnPage()).find(c => c.id === id) ?? {};
const apply = (reply: Record<string, unknown>) => page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), reply);
const edit = (id: string, more: Record<string, unknown>) => apply({ say: 'Done', edit: [{ id, ...more }] });
const has = (c: Record<string, unknown>, ...keys: string[]) => keys.map(k => k in c);
try {
  // what she is shown
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  const shown = await page.evaluate(async () => {
    let snap: unknown;
    window.Fenmyr.ask = async (_prompt, s) => {
      snap = s;
      return JSON.stringify({ say: 'ok' });
    };
    await window.__fenmyr.ask('what is on the board?');
    return JSON.parse(JSON.stringify(snap ?? null));
  });
  const seen = (id: string) => byId(rec(shown), id);
  assert.deepStrictEqual(
    ['n1', 'rn', 'd1'].map(id => seen(id).body),
    ['Zqnotebody', RICH, 'Zqdocbody'],
    'she is shown a note’s words as body, a rich note’s in her markers, and a doc’s body as it was',
  );
  assert.deepStrictEqual(
    ['n1', 'rn'].map(id => has(seen(id), 'text')),
    [[false], [false]],
    'and a note has no text for her',
  );
  assert.deepStrictEqual(
    [seen('bt').text, has(seen('bt'), 'body'), seen('au').transcript, has(seen('au'), 'body', 'text')],
    ['Zqbig', [false], 'Zqtranscript', [false, false]],
    'a big title’s words are still her text, a recording’s are her transcript, and neither has a body',
  );

  // what she changes
  await edit('n1', { body: 'Zqnotebody Myra' });
  assert.deepStrictEqual(
    [
      (await stored('n1')).body,
      (await stored('n1')).title,
      (await stored('n1')).label,
      has(await stored('n1'), 'text'),
    ],
    ['Zqnotebody Myra', 'Zqnote', 'Zqpill', [false]],
    'an edit with a body changes a note’s words and nothing else, and writes no text',
  );
  await still(page);
  assert.ok(
    (await page.locator('#mcList .m-summary li').allTextContents()).some(t => t.includes('1 note reworded')),
    'and she says a note was reworded',
  );
  await edit('n1', { body: 'Zq **bold** words' });
  assert.deepStrictEqual(
    [(await stored('n1')).body, (await stored('n1')).rich],
    ['Zq **bold** words', true],
    'words with formatting make the note rich, and are kept as she wrote them',
  );
  await edit('rn', { body: 'Zq plain again' });
  assert.deepStrictEqual(
    [(await stored('rn')).body, (await stored('rn')).rich],
    ['Zq plain again', true],
    'a rich note she gives plain words stays rich',
  );
  await edit('n1', { body: '' });
  assert.strictEqual((await stored('n1')).body, '', 'an empty body empties a note');
  await edit('bt', { text: 'Zqbig Myra' });
  await edit('au', { transcript: 'Zqtranscript Myra' });
  assert.deepStrictEqual(
    [(await stored('bt')).text, has(await stored('bt'), 'body'), (await stored('au')).transcript],
    ['Zqbig Myra', [false], 'Zqtranscript Myra'],
    'her text changes a big title’s words and her transcript a memo’s',
  );
  await edit('d1', { body: 'Zqdocbody Myra' });
  assert.strictEqual((await stored('d1')).body, 'Zqdocbody Myra', 'and her body a doc’s, as it did');

  // her old key is not read on a note: no alias
  await edit('rn', { body: 'Zq kept' });
  await edit('rn', { text: 'Zqold way' });
  assert.deepStrictEqual(
    [(await stored('rn')).body, has(await stored('rn'), 'text')],
    ['Zq kept', [false]],
    'her old text changes no note’s words, and is stored nowhere',
  );
  await edit('rn', { text: 'Zqold way', body: 'Zq body wins' });
  assert.deepStrictEqual(
    [(await stored('rn')).body, has(await stored('rn'), 'text')],
    ['Zq body wins', [false]],
    'and with a body beside it, the body is what lands',
  );
  await edit('bt', { body: 'Zqnot a title' });
  assert.deepStrictEqual(
    has(await stored('bt'), 'body'),
    [false],
    'a body on a big title is not read either: it has no words but its text',
  );

  // what she adds
  await apply({
    say: 'Done',
    add: [
      { type: 'note', title: 'Zqadded', body: 'Zqaddedbody', x: 0, y: 700 },
      { type: 'note', title: 'Zqold key', text: 'Zqoldwords', x: 300, y: 700 },
      { type: 'note', title: 'Zqrich', body: 'Zq **bold** list\n- one', x: 600, y: 700 },
      { type: 'bigTitle', text: 'Zqaddedbig', x: 900, y: 700 },
      { type: 'doc', title: 'Zqadded doc', body: 'Zqaddeddocbody', x: 1200, y: 700 },
    ],
    titles: [{ text: 'Zqtitlesbig', x: 0, y: 900 }],
    screens: [{ name: 'Zqscreen', note: 'Zqscreennote', items: [{ piece: 'Heading', text: 'Zqhello' }] }],
  });
  const all = await cardsOnPage();
  const added = (word: string) => all.find(c => JSON.stringify(c).includes(word)) ?? {};
  assert.deepStrictEqual(
    [added('Zqadded"').type, added('Zqaddedbody').body, has(added('Zqaddedbody'), 'text')],
    ['note', 'Zqaddedbody', [false]],
    'a note she adds with a body has its words, in body',
  );
  assert.deepStrictEqual(
    [added('Zqold key').type, has(added('Zqold key'), 'body', 'text')],
    ['note', [false, false]],
    'one she adds with her old text is made with no words, and no text',
  );
  assert.deepStrictEqual(
    [added('Zqrich').body, added('Zqrich').rich],
    ['Zq **bold** list\n- one', true],
    'one she adds with formatting is rich',
  );
  assert.deepStrictEqual(
    [added('Zqaddedbig').type, added('Zqaddedbig').text, has(added('Zqaddedbig'), 'body')],
    ['bigTitle', 'Zqaddedbig', [false]],
    'a big title she adds has its words in text',
  );
  assert.deepStrictEqual(
    [added('Zqtitlesbig').type, added('Zqtitlesbig').text],
    ['bigTitle', 'Zqtitlesbig'],
    'and so does one she adds as a group title',
  );
  assert.deepStrictEqual(
    [added('Zqscreennote').type, added('Zqscreennote').body, has(added('Zqscreennote'), 'text')],
    ['note', 'Zqscreennote', [false]],
    'the note under a screen she makes has its words as body',
  );
  assert.deepStrictEqual(
    [added('Zqadded doc').type, added('Zqadded doc').body],
    ['doc', 'Zqaddeddocbody'],
    'a doc she adds has its body, as before',
  );
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT BODY MYRA OK');
} finally {
  await l.close();
}

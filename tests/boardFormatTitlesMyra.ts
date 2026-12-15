// Myra and the title of a card (format 3): she is shown it as `title` for a note, a checklist, a doc, a canvas, a link, a
// voice memo, a video and a Spotify card, and her `text` is the words of a card made of text, not a note's, which are `body`; an edit with a `title` lands in the
// card's title; an add with one makes the card with it; and her old keys for a title, `name` on a note and `text` on a
// checklist, doc, canvas or link, are not read, so nothing keeps an alias. The prompt says which key is which.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { board, byId, card, itemsSay, rec } from './support/zipKit.ts';

const at = (id: string, type: string, x: number, more: Record<string, unknown>) =>
  card(id, type, { x, y: 120, w: 200, h: 120, r: 0, ...more });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  cards: [
    at('n1', 'note', 0, { title: 'Zqnote', body: 'Zqnotebody' }),
    at('t1', 'checklist', 240, { title: 'Zqlist', items: [{ t: 'Zqitem' }] }),
    at('d1', 'doc', 480, { title: 'Zqdoc', body: 'Zqdocbody' }),
    at('c1', 'canvas', 720, { title: 'Zqcanvas' }),
    at('lk', 'link', 960, { url: 'https://example.com/page', title: 'Zqlink', description: 'Zqdescription' }),
    at('au', 'voiceMemo', 1200, { title: 'Zqmemo', transcript: 'Zqtranscript' }),
    at('vd', 'video', 0, { title: 'Zqvideo', y: 360 }),
    at('sp', 'spotify', 240, { url: 'https://open.spotify.com/track/abc', title: 'Zqsong', y: 360 }),
    at('vn', 'vaultNote', 480, { vault: 'v', path: 'a.md', title: 'Zqvault', y: 360 }),
    at('sc', 'screen', 720, { name: 'Zqscreen', y: 360 }),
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
    ['n1', 't1', 'd1', 'c1', 'lk', 'au', 'vd', 'sp'].map(id => seen(id).title),
    ['Zqnote', 'Zqlist', 'Zqdoc', 'Zqcanvas', 'Zqlink', 'Zqmemo', 'Zqvideo', 'Zqsong'],
    'she is shown the title of a note, a checklist, a doc, a canvas, a link, a memo, a video and a Spotify card as title',
  );
  assert.deepStrictEqual(
    ['n1', 't1', 'd1', 'c1', 'lk', 'au'].map(id => seen(id).text),
    [undefined, undefined, undefined, undefined, undefined, undefined],
    'and none of them has any text for her: a note’s words are its body and a recording’s its transcript',
  );
  assert.strictEqual(seen('au').transcript, 'Zqtranscript', 'a recording’s words are shown as transcript');
  assert.strictEqual(seen('n1').body, 'Zqnotebody', 'a note’s words are shown as body');
  assert.deepStrictEqual(
    [seen('n1').name, seen('d1').body, seen('lk').description, seen('sc').name],
    [undefined, 'Zqdocbody', 'Zqdescription', 'Zqscreen'],
    'a note has no name for her, a doc keeps its body and a link its description, and a screen its name',
  );
  assert.deepStrictEqual(
    Object.keys(seen('vn')).sort(),
    ['h', 'id', 'type', 'w', 'x', 'y'],
    'a vault note is still shown by its place and size alone, so its title stays out of her context',
  );

  // what she changes
  await edit('n1', { title: 'Zqnote Myra' });
  await edit('t1', { title: 'Zqlist Myra' });
  await edit('d1', { title: 'Zqdoc Myra' });
  await edit('c1', { title: 'Zqcanvas Myra' });
  await edit('lk', { title: 'Zqlink Myra' });
  await edit('au', { title: 'Zqmemo Myra' });
  await edit('vd', { title: 'Zqvideo Myra' });
  await edit('sp', { title: 'Zqsong Myra' });
  await edit('vn', { title: 'Zqvault Myra' });
  assert.deepStrictEqual(
    (await Promise.all(['n1', 't1', 'd1', 'c1', 'lk', 'au', 'vd', 'sp', 'vn'].map(stored))).map(c => c.title),
    [
      'Zqnote Myra',
      'Zqlist Myra',
      'Zqdoc Myra',
      'Zqcanvas Myra',
      'Zqlink Myra',
      'Zqmemo Myra',
      'Zqvideo Myra',
      'Zqsong Myra',
      'Zqvault',
    ],
    'an edit with a title lands in the title of each, but a vault note keeps its file’s',
  );
  assert.deepStrictEqual(
    [
      has(await stored('n1'), 'name', 'text'),
      has(await stored('t1'), 'name', 'text'),
      has(await stored('d1'), 'name', 'text'),
      has(await stored('c1'), 'name', 'text'),
      has(await stored('lk'), 'name', 'text'),
    ],
    [
      [false, false],
      [false, false],
      [false, false],
      [false, false],
      [false, false],
    ],
    'and writes neither a name nor any text',
  );
  assert.strictEqual((await stored('n1')).body, 'Zqnotebody', 'a note’s words are left as they were');

  // her body is a note's words and her transcript a recording's, and no other card is given any
  await edit('n1', { body: 'Zqnote words Myra' });
  await edit('au', { transcript: 'Zqtranscript Myra' });
  assert.deepStrictEqual(
    [
      (await stored('n1')).body,
      (await stored('n1')).title,
      (await stored('au')).transcript,
      (await stored('au')).title,
    ],
    ['Zqnote words Myra', 'Zqnote Myra', 'Zqtranscript Myra', 'Zqmemo Myra'],
    'her body changes a note’s words and her transcript a memo’s, and not their titles',
  );
  for (const id of ['t1', 'd1', 'c1', 'lk']) await edit(id, { text: 'Zqold way' });
  assert.deepStrictEqual(
    (await Promise.all(['t1', 'd1', 'c1', 'lk'].map(stored))).map(c => [c.title, 'text' in c]),
    [
      ['Zqlist Myra', false],
      ['Zqdoc Myra', false],
      ['Zqcanvas Myra', false],
      ['Zqlink Myra', false],
    ],
    'her old key for their title is not read: a checklist, a doc, a canvas and a link keep theirs, and gain no text',
  );
  await edit('n1', { name: 'Zqold way' });
  assert.deepStrictEqual(
    [(await stored('n1')).title, 'name' in (await stored('n1'))],
    ['Zqnote Myra', false],
    'nor is name on a note, so there is no alias',
  );

  // what she adds
  await apply({
    say: 'Done',
    add: [
      { type: 'note', title: 'Zqadded note', body: 'Zqadded words', x: 0, y: 700 },
      { type: 'checklist', title: 'Zqadded list', items: ['a'], x: 240, y: 700 },
      { type: 'doc', title: 'Zqadded doc', body: 'B', x: 480, y: 700 },
      { type: 'note', name: 'Zqold way', body: 'Zqkept words', x: 720, y: 700 },
      { type: 'font', font: 'Figtree', sample: 'Zqsample', title: 'Zqnot a title', x: 960, y: 700 },
    ],
    titles: [{ text: 'Zqbig title', x: 0, y: 900 }],
  });
  const all = await cardsOnPage();
  const added = (word: string) => all.find(c => JSON.stringify(c).includes(word)) ?? {};
  assert.deepStrictEqual(
    [added('Zqadded note').title, added('Zqadded note').body, has(added('Zqadded note'), 'name')],
    ['Zqadded note', 'Zqadded words', [false]],
    'a note she adds with a title has it, and its words',
  );
  assert.deepStrictEqual(
    [added('Zqadded list').title, has(added('Zqadded list'), 'text', 'name'), itemsSay(added('Zqadded list').items)],
    ['Zqadded list', [false, false], [{ t: 'a', done: false }]],
    'a checklist has its title and items and no text',
  );
  assert.deepStrictEqual(
    [added('Zqadded doc').title, has(added('Zqadded doc'), 'text', 'name'), added('Zqadded doc').body],
    ['Zqadded doc', [false, false], 'B'],
    'and a doc its title and body',
  );
  const oldWay = added('Zqkept words');
  assert.deepStrictEqual(
    [oldWay.type, has(oldWay, 'title', 'name')],
    ['note', [false, false]],
    'a note she adds with a name has no title, and no name either',
  );
  assert.deepStrictEqual(
    [has(added('Zqsample'), 'title'), added('Zqsample').sample],
    [[false], 'Zqsample'],
    'a title sent for a card that has none is not kept',
  );
  assert.strictEqual(added('Zqbig title').text, 'Zqbig title', 'a big title is still words, in text');
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT TITLES MYRA OK');
} finally {
  await l.close();
}

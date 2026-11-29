// Myra and a font's sample, a recording's words and a card's `text` (format 7): she is shown a font's words as `sample` and a
// memo's and a video's as `transcript`, and a big title's, a shape's and a text's as `text`, each with none of the others; an
// edit with the part's own name changes it, and an add with `sample` makes a font with that sample; her old key for them,
// `text`, is not read on a font or a recording, and not on a card of any other kind either, so nothing keeps an alias. Her
// `text` is only the words of a big title, a shape and a text. The prompt says which key is which (tests/myraPrompt.ts).
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { askStandIn } from './support/askStandIn.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, byId, card, rec } from './support/zipKit.ts';

const at = (id: string, type: string, x: number, more: Record<string, unknown>) =>
  card(id, type, { x, y: 120, w: 200, h: 120, r: 0, ...more });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  cards: [
    at('f', 'font', 0, { font: 'Figtree', sample: 'Zqsample' }),
    at('au', 'voiceMemo', 240, { title: 'Zqmemo', transcript: 'Zqmemowords' }),
    at('vd', 'video', 480, { title: 'Zqvideo', transcript: 'Zqvideowords', src: 'beta/welcome.mp4' }),
    at('bt', 'bigTitle', 720, { text: 'Zqbig' }),
    at('sh', 'shape', 960, { shape: 'rect', text: 'Zqshape' }),
    at('tx', 'text', 1200, { text: 'Zqloose' }),
    at('n1', 'note', 0, { y: 400, title: 'Zqnote', body: 'Zqnotebody' }),
    at('st', 'stamp', 240, { y: 400, emoji: '⭐' }),
    at('d1', 'doc', 480, { y: 400, title: 'Zqdoc', body: 'Zqdocbody' }),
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
const WORDS = ['text', 'sample', 'transcript'];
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
    [seen('f').sample, seen('au').transcript, seen('vd').transcript],
    ['Zqsample', 'Zqmemowords', 'Zqvideowords'],
    'she is shown a font’s sample as sample, and a memo’s words and a video’s as transcript',
  );
  assert.deepStrictEqual(
    [seen('bt').text, seen('sh').text, seen('tx').text],
    ['Zqbig', 'Zqshape', 'Zqloose'],
    'and a big title’s, a shape’s and a text’s words as text',
  );
  assert.deepStrictEqual(
    ['f', 'au', 'vd', 'bt', 'sh', 'tx', 'n1', 'st', 'd1'].map(id => has(seen(id), ...WORDS).filter(Boolean).length),
    [1, 1, 1, 1, 1, 1, 0, 0, 0],
    'each of them has exactly one of text, sample and transcript, and a note, a stamp and a doc have none',
  );
  assert.deepStrictEqual(
    [has(seen('f'), 'text'), has(seen('au'), 'text', 'sample'), has(seen('vd'), 'text', 'sample')],
    [[false], [false, false], [false, false]],
    'so a font, a memo and a video have no text for her',
  );
  assert.deepStrictEqual(
    [seen('n1').body, seen('d1').body],
    ['Zqnotebody', 'Zqdocbody'],
    'a note’s words and a doc’s are still her body',
  );

  // what she changes: each part by its own name, and nothing else
  await edit('f', { sample: 'Zqsample Myra' });
  assert.deepStrictEqual(
    [(await stored('f')).sample, (await stored('f')).font, has(await stored('f'), 'text')],
    ['Zqsample Myra', 'Figtree', [false]],
    'an edit with a sample changes a font’s sample and nothing else, and writes no text',
  );
  await still(page);
  assert.ok(
    (await page.locator('#mcList .m-summary li').allTextContents()).some(t => t.includes('1 font reworded')),
    'and she says a font was reworded',
  );
  await apply({
    say: 'Done',
    edit: [
      { id: 'au', transcript: 'Zqmemowords Myra' },
      { id: 'vd', transcript: 'Zqvideowords Myra' },
    ],
  });
  assert.deepStrictEqual(
    [(await stored('au')).transcript, (await stored('au')).title, (await stored('vd')).transcript],
    ['Zqmemowords Myra', 'Zqmemo', 'Zqvideowords Myra'],
    'an edit with a transcript changes a memo’s words and a video’s, and not their titles',
  );
  assert.deepStrictEqual(
    [has(await stored('au'), 'text'), has(await stored('vd'), 'text')],
    [[false], [false]],
    'and writes no text',
  );
  await still(page);
  assert.ok(
    (await page.locator('#mcList .m-summary li').allTextContents()).some(t => t.includes('2 cards reworded')),
    'and she says both were reworded',
  );
  await edit('bt', { text: 'Zqbig Myra' });
  await edit('sh', { text: 'Zqshape Myra' });
  await edit('tx', { text: 'Zqloose Myra' });
  assert.deepStrictEqual(
    (await Promise.all(['bt', 'sh', 'tx'].map(stored))).map(c => [c.text, has(c, 'sample', 'transcript', 'body')]),
    [
      ['Zqbig Myra', [false, false, false]],
      ['Zqshape Myra', [false, false, false]],
      ['Zqloose Myra', [false, false, false]],
    ],
    'her text still changes a big title’s, a shape’s and a text’s words',
  );

  // her old key is not read on a font or a recording, nor is any part on a card that has not got it: no alias
  await edit('f', { text: 'Zqold way' });
  await edit('au', { text: 'Zqold way' });
  await edit('vd', { text: 'Zqold way' });
  assert.deepStrictEqual(
    [(await stored('f')).sample, (await stored('au')).transcript, (await stored('vd')).transcript],
    ['Zqsample Myra', 'Zqmemowords Myra', 'Zqvideowords Myra'],
    'her old text changes no font’s sample and no recording’s words',
  );
  assert.deepStrictEqual(
    (await Promise.all(['f', 'au', 'vd'].map(stored))).map(c => has(c, 'text')),
    [[false], [false], [false]],
    'and is stored nowhere',
  );
  await edit('f', { text: 'Zqold way', sample: 'Zqsample wins' });
  assert.deepStrictEqual(
    [(await stored('f')).sample, has(await stored('f'), 'text')],
    ['Zqsample wins', [false]],
    'with a sample beside it, the sample is what lands',
  );
  await edit('f', { transcript: 'Zqwrong part', body: 'Zqwrong part' });
  await edit('au', { sample: 'Zqwrong part', body: 'Zqwrong part' });
  await edit('bt', { sample: 'Zqwrong part', transcript: 'Zqwrong part', body: 'Zqwrong part' });
  await edit('sh', { sample: 'Zqwrong part', transcript: 'Zqwrong part' });
  assert.deepStrictEqual(
    (await Promise.all(['f', 'au', 'bt', 'sh'].map(stored))).map(c => has(c, 'body', 'sample', 'transcript')),
    [
      [false, true, false],
      [false, false, true],
      [false, false, false],
      [false, false, false],
    ],
    'a part on a card whose type keeps its words elsewhere is not read: a font keeps only its sample, a memo only its transcript',
  );
  await edit('st', { text: 'Zqstray', sample: 'Zqstray', transcript: 'Zqstray' });
  await edit('n1', { text: 'Zqstray', sample: 'Zqstray', transcript: 'Zqstray' });
  await edit('d1', { text: 'Zqstray', sample: 'Zqstray', transcript: 'Zqstray' });
  assert.deepStrictEqual(
    (await Promise.all(['st', 'n1', 'd1'].map(stored))).map(c => has(c, ...WORDS)),
    [
      [false, false, false],
      [false, false, false],
      [false, false, false],
    ],
    'and a stamp, a note and a doc take none of them, where her text once landed on a stamp',
  );

  // what she adds
  await apply({
    say: 'Done',
    add: [
      { type: 'font', font: 'Figtree', sample: 'Zqaddedsample', x: 0, y: 700 },
      { type: 'font', font: 'Lora', text: 'Zqoldsample', x: 300, y: 700 },
      { type: 'font', font: 'Figtree', sample: 'Zqboth', text: 'Zqoldboth', transcript: 'Zqnot here', x: 600, y: 700 },
      { type: 'bigTitle', text: 'Zqaddedbig', sample: 'Zqnot here', x: 900, y: 700 },
      { type: 'note', title: 'Zqaddednote', body: 'Zqaddedbody', sample: 'Zqnot here', x: 1200, y: 700 },
    ],
    titles: [{ text: 'Zqtitlesbig', x: 0, y: 900 }],
  });
  const all = await cardsOnPage();
  const added = (word: string) => all.find(c => JSON.stringify(c).includes(word)) ?? {};
  assert.deepStrictEqual(
    [added('Zqaddedsample').type, added('Zqaddedsample').sample, has(added('Zqaddedsample'), 'text')],
    ['font', 'Zqaddedsample', [false]],
    'a font she adds with a sample has it as sample, and no text',
  );
  assert.deepStrictEqual(
    [added('Zqboth').sample, has(added('Zqboth'), 'text', 'transcript')],
    ['Zqboth', [false, false]],
    'with her old text beside it, the sample is what lands, and a transcript on a font is not read',
  );
  const oldWay = all.find(c => c.type === 'font' && c.font === 'Lora') ?? {};
  assert.deepStrictEqual(
    [oldWay.sample, has(oldWay, 'text')],
    ['', [false]],
    'a font she adds with her old text has no sample, and no text',
  );
  assert.deepStrictEqual(
    [added('Zqaddedbig').type, added('Zqaddedbig').text, has(added('Zqaddedbig'), 'sample')],
    ['bigTitle', 'Zqaddedbig', [false]],
    'a big title she adds has its words in text, and a sample on it is not read',
  );
  assert.deepStrictEqual(
    [added('Zqtitlesbig').type, added('Zqtitlesbig').text],
    ['bigTitle', 'Zqtitlesbig'],
    'and so does one she adds as a group title',
  );
  assert.deepStrictEqual(
    [added('Zqaddedbody').type, added('Zqaddedbody').body, has(added('Zqaddedbody'), 'text', 'sample')],
    ['note', 'Zqaddedbody', [false, false]],
    'a note she adds has its words as body, as before, and a sample on it is not read',
  );
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
} finally {
  await l.close();
}

// a board too big to send whole has its long words cut at 300 characters for her, a font's sample and a recording's
// transcript as a big title's text and a note's body, each marked cut, and a selected card goes whole
const LONG = 1_500;
const words = (i: number) => `Word ${i}: `.padEnd(LONG, 'abcdefghij');
const crowd = Array.from({ length: 120 }, (_, i) => {
  const kind = i % 4;
  const more =
    kind === 0
      ? { type: 'font', font: 'Figtree', sample: words(i) }
      : kind === 1
        ? { type: 'voiceMemo', title: `Memo ${i}`, transcript: words(i) }
        : kind === 2
          ? { type: 'video', title: `Video ${i}`, transcript: words(i), src: 'beta/welcome.mp4' }
          : { type: 'bigTitle', text: words(i) };
  return card(`c${i}`, String(more.type), {
    ...more,
    x: (i % 10) * 260,
    y: Math.floor(i / 10) * 180,
    w: 220,
    h: 140,
    r: 0,
  });
});
const cutBoard = board('big', { v: BOARD_FORMAT, cards: crowd, view: { x: 0, y: 0, z: 1 } });
const k = await launch({ boards: [cutBoard], open: 'big', claude: true });
try {
  const { sentFor } = askStandIn(k);
  await k.page.click('#mPill');
  await k.page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  const sent = async (q: string) => {
    await k.page.evaluate(async q => {
      await window.__fenmyr.ask(q);
    }, q);
    const line = (await sentFor(q)).prompt.split('\n').find(s => s.startsWith('{"today"'));
    assert.ok(line, 'the prompt holds the board');
    const cards: unknown = JSON.parse(line).cards;
    return Array.isArray(cards) ? cards.map(rec) : [];
  };
  const lengths = (cards: Record<string, unknown>[], key: string) =>
    cards.filter(c => typeof c[key] === 'string').map(c => [String(c[key]).length, c.cut]);
  const cut = await sent('cut');
  assert.deepStrictEqual(
    ['sample', 'transcript', 'text'].map(key => new Set(lengths(cut, key).map(([n, c]) => `${n} ${c}`))),
    [new Set(['300 true']), new Set(['300 true']), new Set(['300 true'])],
    'a font’s sample, a recording’s transcript and a big title’s text are each cut to 300 characters and marked cut',
  );
  assert.deepStrictEqual(
    ['sample', 'transcript', 'text'].map(key => lengths(cut, key).length),
    [30, 60, 30],
    'and each is under its own name: the thirty fonts, the sixty recordings and the thirty big titles',
  );
  await k.page.evaluate(() => window.__fenmyr.selectOnly(['c0', 'c1']));
  const one = await sent('one whole');
  assert.deepStrictEqual(
    ['c0', 'c1'].map(id => [
      String(byId({ cards: one }, id).sample ?? byId({ cards: one }, id).transcript).length,
      byId({ cards: one }, id).cut,
    ]),
    [
      [LONG, undefined],
      [LONG, undefined],
    ],
    'a selected font and a selected memo go whole, and are not marked cut',
  );
  assert.deepStrictEqual(k.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT PARTS MYRA OK');
} finally {
  await k.close();
}

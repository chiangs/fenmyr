// What Fenmyr sends a model on this computer fits its small window, and what it cuts or leaves out to get there is named.
import assert from 'node:assert';
import { rankCards } from '../src/shared/contextFit.ts';
import { checkEdits } from '../src/shared/localEdits.ts';
import { LOCAL_FIGURES, type LocalFigures } from '../src/shared/localFigures.ts';
import { localBoard, namedIn, rewriteFits, rewriteSeconds, roomForBoard } from '../src/shared/localFit.ts';
import { type Card, isRecord, type Wire } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';

// figures of the test's own, so a trial that changes the app's changes nothing here
const { rewrite, ask } = LOCAL_FIGURES.jobs;
const figuresAt = (charsPerToken: number): LocalFigures => ({
  ...LOCAL_FIGURES,
  jobs: { rewrite: { ...rewrite, prompt: 300, answer: 2_000 }, ask: { ...ask, prompt: 1_000, answer: 2_000 } },
  margin: 0.1,
  charsPerToken,
});
const figures = figuresAt(3);
// at one character a token, a room is a length
const chars = figuresAt(1);

const at = (id: string, x = 0, y = 0, w = 220, h = 140) => ({ id, x, y, w, h });
const note = (id: string, x = 0, y = 0, title = `T${id}`): Card => ({ ...at(id, x, y), type: 'note', title });
const bodies = (words: Record<string, string> = {}) => ({ bodyOf: (c: Card) => words[c.id] ?? '', figures: chars });
const HUGE = 1_000_000;

function fit(cards: Card[], room: number, opts = bodies(), selected: string[] = [], wires: Wire[] = []) {
  const got = localBoard({ cards, wires }, new Set(selected), room, opts);
  if (!got) assert.fail(`no board at room ${room}`);
  return got;
}
type Fitted = ReturnType<typeof fit>;
function sent(got: Fitted) {
  const json: unknown = JSON.parse(got.board);
  assert.ok(Array.isArray(json) && json.every(isRecord), got.board);
  return new Map(json.filter(isRecord).map(c => [String(c.id), c]));
}
const ids = (got: Fitted) => [...sent(got).keys()].sort();
const sorted = (list: readonly string[]) => [...list].sort();

const c = checks();

await c.check('the board has the window less its margin, the prompt, the answer and the person’s words', () => {
  const room = (window: number, said = 300) => roomForBoard(window, said, figures);
  assert.deepStrictEqual(
    [4_000, 8_000, 16_000, 32_000].map(w => room(w)),
    [500, 4_100, 11_300, 25_700],
  );
  assert.strictEqual(room(4_000, 0), 600);
  assert.strictEqual(room(4_000, 301), 499);
  assert.strictEqual(room(4_001), 500, 'whole');
  assert.strictEqual(room(3_000), 0, 'never under 0');
  assert.strictEqual(room(4_000, 3_000), 0, 'never under 0');
});

await c.check('a rewrite fits when its prompt and answer fit the window and its text is under the answer', () => {
  const fits = (prompt: number, text: number, window = 10_000) =>
    rewriteFits('p'.repeat(prompt), 't'.repeat(text), window, figures);
  // 10,000 less its margin is 9,000, and less the answer 7,000 tokens of prompt
  assert.strictEqual(fits(21_000, 3), true, 'a prompt that just fits');
  assert.strictEqual(fits(21_001, 3), false, 'a prompt a token over');
  assert.strictEqual(fits(21_000, 3, 9_990), false, 'the same in a smaller window');
  // the answer less the margin share is 1,800 tokens
  assert.strictEqual(fits(7_000, 5_400), true, 'a text as long as the answer less its margin');
  assert.strictEqual(fits(7_000, 5_401), false, 'a text a token longer than that');
});

await c.check('a longer selection is given longer to be rewritten', () => {
  const { done } = LOCAL_FIGURES.jobs.rewrite.seconds,
    { charsPerToken, slowest } = LOCAL_FIGURES;
  assert.strictEqual(rewriteSeconds('', LOCAL_FIGURES), done);
  assert.strictEqual(rewriteSeconds('a'.repeat(charsPerToken * slowest * 20), LOCAL_FIGURES), done + 20);
});
await c.check('a card is sent with only what the model is told of it', () => {
  const cards: Card[] = [
    { ...at('n1', 10.6, 20.4), type: 'note', title: 'Milk', color: 'mint', label: 'buy', due: '2027-01-02' },
    { ...at('n2', 0, 0, 300, 200), type: 'note', title: 'Wide', body: 'stale' },
    { ...at('big', 0, 0, 320, 50), type: 'bigTitle', text: 'Plans', color: 'pink' },
    { ...at('doc', 0, 0, 240, 52), type: 'doc', title: 'Spec', body: 'stale', font: 'serif' },
    { ...at('col', 0, 0, 288, 200), type: 'collection', name: 'Food', kids: ['n1'] },
    { ...at('sec', 5, 5), type: 'section', name: 'Later' },
    { ...at('tall', 0, 0, 220, 200), type: 'note', title: 'Tall' },
    // as big as a note is made, so only a note goes without its size
    { ...at('plain'), type: 'doc', title: 'Plain' },
    { ...at('head'), type: 'bigTitle', text: 'Head' },
  ];
  const got = fit(cards, HUGE, bodies({ n1: 'Oat', doc: 'Words of the doc' }), ['n1']);
  const wanted = [
    {
      id: 'n1',
      type: 'note',
      x: 11,
      y: 20,
      title: 'Milk',
      body: 'Oat',
      color: 'mint',
      label: 'buy',
      due: '2027-01-02',
      selected: true,
    },
    { id: 'n2', type: 'note', x: 0, y: 0, w: 300, h: 200, title: 'Wide' },
    { id: 'big', type: 'bigTitle', x: 0, y: 0, w: 320, h: 50, text: 'Plans' },
    { id: 'doc', type: 'doc', x: 0, y: 0, w: 240, h: 52, title: 'Spec', body: 'Words of the doc' },
    { id: 'col', type: 'collection', x: 0, y: 0, w: 288, h: 200, name: 'Food', kids: ['n1'] },
    { id: 'sec', type: 'section', x: 5, y: 5, w: 220, h: 140, name: 'Later' },
    { id: 'tall', type: 'note', x: 0, y: 0, w: 220, h: 200, title: 'Tall' },
    { id: 'plain', type: 'doc', x: 0, y: 0, w: 220, h: 140, title: 'Plain' },
    { id: 'head', type: 'bigTitle', x: 0, y: 0, w: 220, h: 140, text: 'Head' },
  ];
  const have = sent(got);
  assert.strictEqual(have.size, wanted.length);
  for (const want of wanted) {
    const card = { ...have.get(want.id) };
    // a note with no words may go with an empty body
    if (card.body === '') delete card.body;
    assert.deepStrictEqual(card, want);
  }
  assert.deepStrictEqual(JSON.parse(got.board), JSON.parse(JSON.stringify(got.seen)), 'board is seen');
  assert.deepStrictEqual([got.left, got.shortened], [[], []]);
});

await c.check('what stays on the board is nowhere in what is sent', () => {
  const cards: Card[] = [
    { ...at('d'), type: 'drawing', pts: [[1, 2]], pen: 'ZQpen', ink: 'ZQink', ow: 1, oh: 1 },
    { ...at('u'), type: 'unknown', original: { secret: 'ZQunknown' } },
    { ...at('l'), type: 'link', title: 'Site', url: 'https://ZQurl.example', image: 'data:ZQlinkimage' },
    { ...at('s'), type: 'spotify', title: 'Song', url: 'https://ZQsong.example', image: 'data:ZQcover', sid: 'ZQsid' },
    { ...at('i'), type: 'image', src: 'data:image/png;base64,ZQpixels' },
    {
      ...at('v', 3, 4, 300, 270),
      type: 'vaultNote',
      title: 'ZQtitle',
      excerpt: 'ZQexcerpt',
      vault: 'ZQvault',
      path: 'ZQpath.md',
      tags: ['ZQtag'],
      props: [['ZQkey', 'ZQvalue']],
    },
    { ...at('doc'), type: 'doc', title: 'Spec', font: 'ZQfont', body: 'ZQstalebody', tags: ['ZQdoctag'] },
    { ...at('n'), type: 'note', title: 'Milk', tags: ['ZQnotetag'] },
    { ...at('list'), type: 'checklist', title: 'Shop', items: [{ t: 'ZQitem' }] },
    { ...at('memo'), type: 'voiceMemo', title: 'Memo', transcript: 'ZQtranscript' },
    { ...at('film'), type: 'video', title: 'Film', transcript: 'ZQfilmtranscript' },
    { ...at('face'), type: 'font', sample: 'ZQsample' },
    { ...at('page'), type: 'link', title: 'Page', url: 'https://ZQpage.example', description: 'ZQdescription' },
    { ...at('paint'), type: 'colour', name: 'Teal', hex: '#ZQhex' },
    {
      ...at('tune'),
      type: 'spotify',
      title: 'Tune',
      description: 'ZQsongwords',
      by: 'ZQby',
      album: 'ZQalbum',
      released: 'ZQreleased',
      seconds: 987_654_321,
      genres: ['ZQgenre'],
      moodTags: ['ZQmood'],
      about: 'ZQabout',
      lyricThemes: 'ZQtheme',
    },
  ];
  const wires: Wire[] = [{ id: 'ZQwire', a: 'l', b: 's', label: 'ZQwirewords' }];
  const got = fit(cards, HUGE, bodies({ v: 'ZQvaultbody' }), [], wires);
  assert.deepStrictEqual(got.board.match(/ZQ\w*/g), null);
  assert.ok(!got.board.includes('987654321'), 'a song’s length');
  assert.deepStrictEqual(ids(got), sorted(cards.slice(2).map(k => k.id)));
  assert.deepStrictEqual(sent(got).get('v'), { id: 'v', type: 'vaultNote', x: 3, y: 4, w: 300, h: 270, cut: true });
  assert.deepStrictEqual(got.left, []);
});

await c.check('a title that is only an address is sent as its host name', () => {
  const titles = {
    a: 'https://x.example/doc?token=SECRET',
    b: 'http://y.example:8080/private',
    c: 'See https://z.example/doc?page=2',
    d: 'https://w.example/a and more',
  };
  const cards: Card[] = Object.entries(titles).map(([id, title]) =>
    id === 'b' ? { ...at(id), type: 'link', title, url: title } : note(id, 0, 0, title),
  );
  const got = fit(cards, HUGE);
  assert.deepStrictEqual(
    ['a', 'b', 'c', 'd'].map(id => sent(got).get(id)?.title),
    ['x.example', 'y.example', titles.c, titles.d],
  );
  assert.ok(!/SECRET|private/.test(got.board), got.board);
});

await c.check('a card with words the model isn’t sent is marked cut, and is not named as shortened', () => {
  const withWords: Card[] = [
    { ...at('list'), type: 'checklist', title: 'Shop', items: [{ t: 'Eggs' }] },
    { ...at('memo'), type: 'voiceMemo', title: 'Memo', transcript: 'Said' },
    { ...at('film'), type: 'video', title: 'Film', transcript: 'Said' },
    { ...at('face'), type: 'font', sample: 'Hamburg' },
    { ...at('page'), type: 'link', title: 'Page', url: 'https://x.example', description: 'About it' },
    { ...at('tune'), type: 'spotify', title: 'Tune', url: 'https://x.example', by: 'Someone' },
    { ...at('vault'), type: 'vaultNote', title: 'Kept' },
  ];
  const without: Card[] = [
    note('note'),
    { ...at('doc'), type: 'doc', title: 'Spec' },
    { ...at('picture'), type: 'image', src: 'data:image/png;base64,AAAA' },
    { ...at('empty'), type: 'checklist', title: 'Shop', items: [] },
    { ...at('quiet'), type: 'voiceMemo', title: 'Memo' },
    { ...at('plain'), type: 'font' },
    { ...at('bare'), type: 'link', title: 'Page', url: 'https://x.example' },
  ];
  const cards = [...withWords, ...without],
    opts = bodies({ note: 'Oat', doc: 'Words' });
  for (const selected of [[], cards.map(k => k.id)]) {
    const got = fit(cards, HUGE, opts, selected);
    assert.deepStrictEqual(
      [...sent(got)]
        .filter(([, k]) => k.cut === true)
        .map(([id]) => id)
        .sort(),
      sorted(withWords.map(k => k.id)),
      `${selected.length} selected`,
    );
    assert.deepStrictEqual([got.shortened, got.left], [[], []]);
  }
});

const LONG = 'abcdefghij'.repeat(100);

await c.check('words over 350 characters are cut to 300 before any card is left out', () => {
  const cards: Card[] = [
    note('sel'),
    note('lng', 300),
    note('edg', 600),
    note('ovr', 900),
    { ...at('big', 1_200), type: 'bigTitle', text: LONG },
  ];
  const opts = bodies({ sel: LONG, lng: LONG, edg: LONG.slice(0, 350), ovr: LONG.slice(0, 351) });
  const whole = fit(cards, HUGE, opts, ['sel']);
  const same = fit(cards, whole.tokens, opts, ['sel']);
  assert.deepStrictEqual([same.board, same.shortened, same.left], [whole.board, [], []], 'whole when it fits');
  const cut = fit(cards, whole.tokens - 1, opts, ['sel']);
  assert.deepStrictEqual([sorted(cut.shortened), cut.left], [['big', 'lng', 'ovr'], []]);
  const have = sent(cut);
  for (const [id, key] of [
    ['lng', 'body'],
    ['ovr', 'body'],
    ['big', 'text'],
  ] as const) {
    assert.strictEqual(have.get(id)?.[key], LONG.slice(0, 300), id);
    assert.strictEqual(have.get(id)?.cut, true, id);
  }
  assert.deepStrictEqual([have.get('sel')?.body, have.get('sel')?.cut], [LONG, undefined]);
  assert.deepStrictEqual([have.get('edg')?.body, have.get('edg')?.cut], [LONG.slice(0, 350), undefined]);
  const exact = fit(cards, cut.tokens, opts, ['sel']);
  assert.deepStrictEqual(exact.left, [], 'nothing left out when cutting is enough');
  assert.ok(fit(cards, cut.tokens - 1, opts, ['sel']).left.length > 0);
});

await c.check('a cut never leaves half of a pair', () => {
  const words = `${'a'.repeat(299)}🌱${'b'.repeat(100)}`;
  const cards: Card[] = [note('n'), { ...at('big', 300), type: 'bigTitle', text: words }];
  const opts = bodies({ n: words });
  const cut = fit(cards, fit(cards, HUGE, opts).tokens - 1, opts);
  assert.deepStrictEqual(
    [sent(cut).get('n')?.body, sent(cut).get('big')?.text],
    [words.slice(0, 299), words.slice(0, 299)],
  );
});

await c.check('a long name is sent whole', () => {
  const cards: Card[] = [note('n'), { ...at('sec', 300), type: 'section', name: LONG }];
  const opts = bodies({ n: LONG });
  const got = fit(cards, fit(cards, HUGE, opts).tokens - 1, opts);
  assert.deepStrictEqual(got.shortened, ['n']);
  assert.deepStrictEqual([sent(got).get('sec')?.name, sent(got).get('sec')?.cut], [LONG, undefined]);
});

await c.check('a card left out really didn’t fit', () => {
  const sizes = [5, 900, 60, 340, 2, 180, 700, 30];
  const cards = sizes.map((_, i) => note(`k${i}`, i * 300));
  const opts = bodies(Object.fromEntries(sizes.map((n, i) => [`k${i}`, 'w'.repeat(n)])));
  // each as it goes once long words are cut
  const length = new Map(
    cards.map(k => {
      const whole = fit([k], HUGE, opts);
      const small = localBoard({ cards: [k], wires: [] }, new Set(), whole.tokens - 1, opts) ?? whole;
      return [k.id, small.board.length - 2];
    }),
  );
  let tried = 0;
  for (let room = 60; room < fit(cards, HUGE, opts).tokens; room += 7) {
    const got = localBoard({ cards, wires: [] }, new Set(), room, opts);
    if (!got) continue;
    for (const id of got.left) {
      tried++;
      const withIt: number = got.board.length + 1 + (length.get(id) ?? 0);
      assert.ok(withIt > room, `room ${room}: ${id} left out, and with it the board is ${withIt}`);
    }
  }
  assert.ok(tried > 50, String(tried));
});

await c.check('the lowest ranked cards are left out first', () => {
  // given out of order: the selected card reads last and the wired one next to last
  const cards = [
    note('c3', 600, 0),
    note('c5', 100, 900),
    note('c1', 100, 0),
    note('c4', 100, 450),
    note('c2', 300, 150),
  ];
  const wires: Wire[] = [{ id: 'w', a: 'c4', b: 'c5' }];
  const ranked = rankCards(cards, new Set(['c5']), wires).map(k => k.id);
  assert.deepStrictEqual(ranked, ['c5', 'c4', 'c1', 'c2', 'c3']);
  for (let n = 1; n < cards.length; n++) {
    const keep = ranked.slice(0, n);
    // a little over what those cards take alone, and less than one more card does
    const room =
      fit(
        cards.filter(k => keep.includes(k.id)),
        HUGE,
        bodies(),
        ['c5'],
        wires,
      ).tokens + 10;
    const got = fit(cards, room, bodies(), ['c5'], wires);
    assert.deepStrictEqual([ids(got), sorted(got.left)], [sorted(keep), sorted(ranked.slice(n))], `room for ${n}`);
  }
});

await c.check('a smaller card stays when a bigger one above it doesn’t fit', () => {
  const cards = [note('huge', 0, 0, 'x'.repeat(2_000)), note('tiny', 300)];
  const got = fit(cards, 200);
  assert.deepStrictEqual([ids(got), got.left], [['tiny'], ['huge']]);
});

await c.check('a selected card is never cut or left out, and when they don’t fit there is no board', () => {
  const long = 'word '.repeat(200);
  const cards = [note('a'), note('sel', 300), note('b', 600)];
  const opts = bodies({ a: long, sel: long, b: long });
  const alone = fit([note('sel', 300)], HUGE, opts, ['sel']);
  const got = fit(cards, alone.tokens, opts, ['sel']);
  assert.deepStrictEqual([ids(got), sorted(got.left)], [['sel'], ['a', 'b']]);
  assert.strictEqual(sent(got).get('sel')?.body, long);
  assert.strictEqual(localBoard({ cards, wires: [] }, new Set(['sel']), alone.tokens - 1, opts), undefined);
});

await c.check('when no card fits, there is no board, and not an empty one', () => {
  const cards = [note('a'), note('b', 300)];
  assert.strictEqual(localBoard({ cards, wires: [] }, new Set(), 20, bodies()), undefined);
});

await c.check('a board with nothing to show is an empty list', () => {
  const drawing: Card = { ...at('d'), type: 'drawing', pts: [], ow: 1, oh: 1 };
  assert.deepStrictEqual(namedIn([drawing, note('n'), note('o')], new Set(['d', 'n'])), [{ id: 'n', title: 'Tn' }]);
  const own: Card = { ...at('v'), type: 'vaultNote', title: 'Salary', path: 'Salary.md' };
  assert.deepStrictEqual(
    namedIn([own], new Set(['v'])),
    [{ id: 'v', title: undefined }],
    'nor a vault note’s title said',
  );
  for (const cards of [[], [drawing]]) {
    const got = fit(cards, 100);
    assert.deepStrictEqual([got.board, got.left, got.shortened, got.tokens], ['[]', [], [], 2]);
  }
});

await c.check('words the model saw cut short can’t be written back over', () => {
  const cards: Card[] = [note('n'), { ...at('big', 300), type: 'bigTitle', text: LONG }];
  const opts = bodies({ n: LONG });
  const whole = fit(cards, HUGE, opts);
  const cut = fit(cards, whole.tokens - 1, opts);
  const box = { x: 0, y: 0, w: 1_000, h: 1_000 };
  const answer = JSON.stringify({
    edit: [
      { id: 'n', title: 'New', body: 'short' },
      { id: 'big', text: 'short' },
    ],
  });
  const edits = (got: Fitted) => {
    const checked = checkEdits(answer, { cards: got.seen, box }, false);
    if (checked.kind !== 'ok') assert.fail(JSON.stringify(checked));
    return checked.reply.edit;
  };
  assert.deepStrictEqual(edits(whole), [
    { id: 'n', title: 'New', body: 'short' },
    { id: 'big', text: 'short' },
  ]);
  assert.deepStrictEqual(edits(cut), [{ id: 'n', title: 'New' }]);
});

c.done();
console.log('LOCAL FIT OK');

// A group and its cards in what a local model is sent: they go together, what stays behind is counted, and the size holds
// over many boards.
import assert from 'node:assert';
import { checkEdits } from '../src/shared/localEdits.ts';
import { LOCAL_FIGURES, type LocalFigures } from '../src/shared/localFigures.ts';
import { localBoard } from '../src/shared/localFit.ts';
import { type Card, isRecord, type Wire } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';

const figuresAt = (charsPerToken: number): LocalFigures => ({ ...LOCAL_FIGURES, charsPerToken });
// at one character a token, a room is a length
const chars = figuresAt(1);

const at = (id: string, x = 0, y = 0, w = 220, h = 140) => ({ id, x, y, w, h });
const note = (id: string, x = 0, y = 0, title = `T${id}`): Card => ({ ...at(id, x, y), type: 'note', title });
const group = (id: string, kids: string[], name = `G${id}`): Card => ({ ...at(id), type: 'collection', name, kids });
const bodies = (words: Record<string, string> = {}) => ({ bodyOf: (c: Card) => words[c.id] ?? '', figures: chars });
const HUGE = 1_000_000;
// how much sooner than strictly needed a board may come back for each group
const SPARE = 25;

function board(cards: Card[], room: number, opts = bodies(), selected: string[] = [], wires: Wire[] = []) {
  return localBoard({ cards, wires }, new Set(selected), room, opts);
}
function fit(cards: Card[], room: number, opts = bodies(), selected: string[] = [], wires: Wire[] = []) {
  const got = board(cards, room, opts, selected, wires);
  if (!got) assert.fail(`no board at room ${room}`);
  return got;
}
type Fitted = ReturnType<typeof fit>;
function sent(got: Fitted) {
  const json: unknown = JSON.parse(got.board);
  assert.ok(Array.isArray(json) && json.every(isRecord), got.board);
  return new Map(json.filter(isRecord).map(c => [String(c.id), c]));
}
const sorted = (list: readonly string[]) => [...list].sort();
const kidsOf = (card: Record<string, unknown> | undefined) =>
  Array.isArray(card?.kids) ? card.kids.map(String) : assert.fail(`no kids in ${JSON.stringify(card)}`);

const c = checks();

await c.check('a group is sent with the kids that are sent, and how many others it has', () => {
  const cards: Card[] = [
    group('g', ['in1', 'in2', 'odd', 'pen']),
    note('in1', 0, 300),
    note('in2', 0, 600, 'x'.repeat(2_000)),
    { ...at('odd'), type: 'unknown', original: {} },
    { ...at('pen'), type: 'drawing', pts: [], ow: 1, oh: 1 },
    group('all', ['in3']),
    note('in3', 0, 900),
    group('none', []),
  ];
  const got = fit(cards, 800, bodies(), ['g']);
  const have = sent(got);
  assert.deepStrictEqual(got.left, ['in2']);
  assert.deepStrictEqual([kidsOf(have.get('g')), have.get('g')?.more], [['in1'], 3]);
  assert.deepStrictEqual([kidsOf(have.get('all')), have.get('all')?.more], [['in3'], undefined]);
  assert.deepStrictEqual([kidsOf(have.get('none')), have.get('none')?.more], [[], undefined]);
});

await c.check('a card in a group that isn’t sent isn’t sent either', () => {
  const cards = [group('g', ['in'], 'x'.repeat(2_000)), note('in', 0, 300), note('out', 0, 600)];
  const got = fit(cards, 300);
  assert.deepStrictEqual([[...sent(got).keys()], sorted(got.left)], [['out'], ['g', 'in']]);
});

await c.check('a selected card brings its group, and there is no board when the two don’t fit', () => {
  const cards = [note('a'), note('b', 300), group('g', ['sel']), note('sel', 0, 900)];
  const two = fit([group('g', ['sel']), note('sel', 0, 900)], HUGE, bodies(), ['sel']);
  const got = fit(cards, two.tokens + SPARE, bodies(), ['sel']);
  assert.deepStrictEqual(
    [sorted([...sent(got).keys()]), sorted(got.left)],
    [
      ['g', 'sel'],
      ['a', 'b'],
    ],
  );
  assert.strictEqual(board(cards, two.tokens - 1, bodies(), ['sel']), undefined);
  const heavy = [note('a'), group('g', ['sel'], 'x'.repeat(2_000)), note('sel', 0, 900)];
  assert.strictEqual(board(heavy, 500, bodies(), ['sel']), undefined);
});

await c.check('a group is not charged for kids that don’t go', () => {
  const kids = Array.from({ length: 300 }, (_, i) => `k${i}`),
    big = group('g', kids),
    sel = note('sel', 0, 300),
    cards = [big, sel, ...kids.map((id, i) => note(id, i * 300, 900))],
    opts = bodies({ sel: 'w'.repeat(9_000) }),
    bare = fit([group('g', []), sel], HUGE, opts, ['g', 'sel']).tokens;
  for (const extra of [40, 600]) {
    const room = bare + extra,
      got = fit(cards, room, opts, ['g', 'sel']),
      have = sent(got),
      inIt = kidsOf(have.get('g'));
    assert.ok(got.tokens <= room, `${got.tokens} of ${room}`);
    assert.strictEqual(have.get('sel')?.body, 'w'.repeat(9_000));
    assert.strictEqual(inIt.length + Number(have.get('g')?.more), 300);
    assert.strictEqual(inIt.length, 300 - got.left.length);
    // what is left over is less than one more kid and what may be held back for the group
    assert.ok(room - got.tokens < 100 + SPARE, `${room - got.tokens} unused`);
    if (extra === 600) assert.ok(inIt.length > 3, `${inIt.length} kids`);
  }
});

await c.check('a card the model saw in a group can’t be moved', () => {
  const cards = [group('g', ['in']), note('in', 0, 300), note('out', 0, 600)];
  const got = fit(cards, HUGE);
  const answer = JSON.stringify({
    move: [
      { id: 'in', x: 1, y: 1 },
      { id: 'out', x: 1, y: 1 },
    ],
  });
  const checked = checkEdits(answer, { cards: got.seen, box: { x: 0, y: 0, w: 1_000, h: 1_000 } }, false);
  if (checked.kind !== 'ok') assert.fail(JSON.stringify(checked));
  assert.deepStrictEqual(checked.reply.move, [{ id: 'out', x: 1, y: 1 }]);
});

// mulberry32: the same boards every run
function seeded(seed: number) {
  let a = seed;
  return (below: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4_294_967_296) * below);
  };
}
const WORDS = [
  'a',
  'of',
  'the',
  'garden',
  'Zürich',
  'naïve',
  '日本語',
  '🌱',
  'quoted "so"',
  'line\nend',
  'x'.repeat(60),
];

// every other board has groups, and no card is in two
function randomBoard(seed: number) {
  const rand = seeded(seed),
    words = (most: number) => Array.from({ length: rand(most) }, () => WORDS[rand(WORDS.length)]).join(' '),
    body: Record<string, string> = {},
    cards = Array.from({ length: 1 + rand(12) }, (_, i): Card => {
      const id = `k${i}`,
        place = at(id, rand(3_000) - 500 + 0.4, rand(2_000), rand(2) ? 220 : 100 + rand(300), 140),
        long = () => words(rand(4) ? 15 : 250);
      body[id] = long();
      const made: Card[] = [
        { ...place, type: 'note', title: words(6), color: 'sky' },
        { ...place, type: 'doc', title: words(6) },
        { ...place, type: 'bigTitle', text: long() },
        { ...place, type: 'checklist', title: words(6), items: rand(2) ? [{ t: words(5) }] : [] },
        { ...place, type: 'link', title: words(30), url: 'https://example.com' },
        { ...place, type: 'vaultNote', title: words(6) },
        { ...place, type: 'drawing', pts: [], ow: 1, oh: 1 },
        { ...place, type: 'unknown', original: {} },
      ];
      return made[rand(made.length)] ?? note(id);
    });
  const groups: (Card & { type: 'collection' })[] = [];
  if (seed % 4 < 2) {
    for (let i = 0; i < 1 + rand(3); i++)
      groups.push({ ...at(`g${i}`, rand(3_000), rand(2_000)), type: 'collection', name: words(4), kids: [] });
    for (const k of cards) if (rand(2)) groups[rand(groups.length)]?.kids.push(k.id);
  }
  const all = [...cards, ...groups],
    some = () => all[rand(all.length)]?.id ?? 'k0',
    wires: Wire[] = Array.from({ length: rand(4) }, (_, i) => ({ id: `w${i}`, a: some(), b: some() })),
    selected = all.filter(() => !rand(8)).map(k => k.id);
  return { cards: all, groups, wires, selected, body, rand };
}

// the words of a card that may be cut, as they are on the board
function own(k: Card, body: Record<string, string>) {
  if (k.type === 'note' || k.type === 'doc') return { key: 'body', words: body[k.id] ?? '' };
  return k.type === 'bigTitle' ? { key: 'text', words: k.text ?? '' } : undefined;
}
const unsent = (k: Card) => k.type === 'vaultNote' || (k.type === 'checklist' && !!k.items?.length);

await c.check('over many boards the answer is within its room and accounts for every card', () => {
  const seenKinds = { whole: 0, shortened: 0, left: 0, none: 0, more: 0, leftAlone: 0 };
  for (let seed = 1; seed <= 1_200; seed++) {
    const { cards, groups, wires, selected, body, rand } = randomBoard(seed),
      charsPerToken = seed % 2 ? 3 : 2.5,
      opts = {
        bodyOf: (k: Card) => (k.type === 'note' || k.type === 'doc' ? (body[k.id] ?? '') : ''),
        figures: figuresAt(charsPerToken),
      },
      shown = cards.filter(k => k.type !== 'drawing' && k.type !== 'unknown'),
      groupOf = (id: string) => groups.find(g => g.kids.includes(id)),
      whole = fit(cards, HUGE, opts, selected, wires),
      room = 1 + rand(whole.tokens + 10),
      got = board(cards, room, opts, selected, wires),
      why = `seed ${seed}, room ${room}`;
    if (!got) {
      // a selected card that can be sent brings its group
      const brings = (k: Card) =>
          k.type === 'collection' && shown.some(s => k.kids.includes(s.id) && selected.includes(s.id)),
        needed = shown.filter(k => selected.includes(k.id) || brings(k)),
        must = fit(needed, HUGE, opts, selected),
        held = SPARE * needed.filter(k => k.type === 'collection').length;
      // or no card fits by itself
      const alone = shown.some(k => k.type !== 'collection' && !groupOf(k.id) && board([k], room, opts, selected));
      assert.ok(must.tokens + held > room || !alone, `${why}: no board, and what must go takes ${must.tokens}`);
      seenKinds.none++;
      continue;
    }
    const have = sent(got);
    assert.ok(got.tokens <= room, `${why}: ${got.tokens} tokens`);
    assert.strictEqual(Math.ceil(got.board.length / charsPerToken), got.tokens, why);
    assert.deepStrictEqual(JSON.parse(got.board), JSON.parse(JSON.stringify(got.seen)), why);
    assert.deepStrictEqual(sorted([...have.keys(), ...got.left]), sorted(shown.map(k => k.id)), why);

    const short: string[] = [];
    for (const k of shown) {
      const out = have.get(k.id);
      if (!out) {
        assert.ok(!selected.includes(k.id), `${why}: selected ${k.id} left out`);
        continue;
      }
      const mine = own(k, body),
        words = mine ? String(out[mine.key] ?? '') : '',
        cut = !!mine && words !== mine.words;
      if (cut) {
        assert.ok(mine.words.length > 350 && words.length >= 299 && words.length <= 300, `${why}: ${k.id} cut`);
        assert.ok(mine.words.startsWith(words) && !/[\ud800-\udbff]$/.test(words), `${why}: ${k.id} words`);
        short.push(k.id);
      }
      assert.strictEqual(out.cut === true, cut || unsent(k), `${why}: cut on ${k.id}`);
      assert.strictEqual(out.selected === true, selected.includes(k.id), `${why}: selected ${k.id}`);
      assert.ok(!cut || !selected.includes(k.id), `${why}: selected ${k.id} cut`);
      const g = groupOf(k.id);
      assert.ok(!g || have.has(g.id), `${why}: ${k.id} sent without its group`);
    }
    assert.deepStrictEqual(sorted(got.shortened), sorted(short), why);
    assert.ok(!got.shortened.some(id => got.left.includes(id)), `${why}: shortened and left`);

    for (const g of groups) {
      const out = have.get(g.id);
      if (!out) continue;
      const inIt = g.kids.filter(id => have.has(id)),
        others = g.kids.length - inIt.length;
      assert.deepStrictEqual(sorted(kidsOf(out)), sorted(inIt), `${why}: kids of ${g.id}`);
      assert.strictEqual(out.more, others || undefined, `${why}: more of ${g.id}`);
      if (others) seenKinds.more++;
    }

    // with no groups, a card left out would have gone over the room in the shortest form it has
    if (!groups.length)
      for (const k of shown.filter(k => got.left.includes(k.id))) {
        const full = fit([k], HUGE, opts),
          small = board([k], full.tokens - 1, opts) ?? full,
          withIt: number = got.board.length + 1 + small.board.length - 2;
        assert.ok(Math.ceil(withIt / charsPerToken) > room, `${why}: ${k.id} left out, and it fits`);
        seenKinds.leftAlone++;
      }
    seenKinds[got.left.length ? 'left' : got.shortened.length ? 'shortened' : 'whole']++;
  }
  // the boards have to reach every step for the above to mean anything
  assert.ok(
    Object.values(seenKinds).every(n => n > 10),
    JSON.stringify(seenKinds),
  );
});

c.done();
console.log('LOCAL FIT GROUPS OK');

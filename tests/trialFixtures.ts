// The boards and the tasks of the trial of local models are what they say they are: boards the app would open unchanged,
// and tasks whose cards, names and numbers are all there.
import assert from 'node:assert';
import { LOCAL_FIGURES } from '../src/shared/localFigures.ts';
import { localBoard, rewriteFits, roomForBoard } from '../src/shared/localFit.ts';
import { rewritePrompt } from '../src/shared/localPrompts.ts';
import { type Card, parseBoard, type StoredBoard } from '../src/shared/model.ts';
import { canonical } from '../src/web/richtext/dialect.ts';
import { holds } from '../tools/local-trial/holds.ts';
import { BOARDS, EDITS, REWRITES, type Want } from '../tools/local-trial/tasks.ts';
import { checks } from './support/checks.ts';

const c = checks();
const boards: [string, StoredBoard][] = Object.entries(BOARDS);
const cardsOf = (b: StoredBoard): Card[] => b.cards ?? [];
const kidsIn = (b: StoredBoard) => new Set(cardsOf(b).flatMap(c => (c.type === 'collection' ? c.kids : [])));
const wordsOf = (c: Card | undefined) => (c?.type === 'note' ? `${c.title}\n${c.body ?? ''}` : '');

await c.check('each board is one the app reads as it is', () => {
  for (const [name, board] of boards) {
    const file: unknown = JSON.parse(JSON.stringify(board));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(parseBoard(file))), file, name);
    const ids = cardsOf(board).map(c => c.id);
    assert.strictEqual(new Set(ids).size, ids.length, `${name} has an id twice`);
    assert.ok(
      ids.every(id => /^[a-z0-9]{8}$/.test(id)),
      `${name}'s ids look like the app's`,
    );
  }
});

await c.check('each board has the cards the plan says', () => {
  const count = (b: StoredBoard) => {
    const held = kidsIn(b),
      of = (type: string) => cardsOf(b).filter(c => c.type === type);
    return {
      cards: cardsOf(b).length,
      groups: of('collection').length,
      lists: of('checklist').length,
      loose: of('note').filter(c => !held.has(c.id)).length,
      wires: b.wires?.length,
    };
  };
  assert.deepStrictEqual(Object.fromEntries(boards.map(([name, b]) => [name, count(b)])), {
    small: { cards: 10, groups: 0, lists: 0, loose: 10, wires: 0 },
    medium: { cards: 60, groups: 3, lists: 2, loose: 12, wires: 0 },
    large: { cards: 300, groups: 0, lists: 0, loose: 300, wires: 0 },
    'long-notes': { cards: 20, groups: 0, lists: 0, loose: 20, wires: 0 },
    grouped: { cards: 40, groups: 4, lists: 0, loose: 8, wires: 25 },
    instructions: { cards: 30, groups: 0, lists: 0, loose: 30, wires: 0 },
  });
  for (const c of cardsOf(BOARDS['long-notes'])) {
    const words = wordsOf(c).split(/\s+/).length;
    assert.ok(words >= 150 && words <= 400, `${c.id} has ${words} words`);
  }
});

await c.check('no two loose cards or groups lie on each other', () => {
  for (const [name, board] of boards) {
    const held = kidsIn(board),
      top = cardsOf(board).filter(c => !held.has(c.id));
    for (const [i, a] of top.entries())
      for (const b of top.slice(i + 1))
        assert.ok(
          a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
          `${name}: ${a.id} and ${b.id}`,
        );
  }
});

const named = (want: Want): readonly string[] => {
  switch (want.do) {
    case 'change':
      return [want.id];
    case 'sort':
    case 'move-right':
    case 'remove':
      return want.ids;
    case 'file':
      return Object.entries(want.into).flat();
    case 'add':
    case 'cannot':
      return [];
    default: {
      const never: never = want;
      throw new Error(`no such task: ${JSON.stringify(never)}`);
    }
  }
};

await c.check('every card a task names is on its board, and each task has a name of its own', () => {
  for (const t of EDITS) {
    const ids = new Set(cardsOf(BOARDS[t.board]).map(c => c.id));
    for (const id of [...named(t.want), ...t.selected]) assert.ok(ids.has(id), `${t.id}: ${id}`);
  }
  const names = [...EDITS, ...REWRITES].map(t => t.id);
  assert.strictEqual(new Set(names).size, names.length);
  assert.deepStrictEqual([REWRITES.length, EDITS.length], [6, 22]);
});

await c.check(
  'a card to be changed has the words that must go and the ones that must stay, and not the new ones',
  () => {
    for (const { id, board, want } of EDITS) {
      if (want.do !== 'change') continue;
      const words = wordsOf(cardsOf(BOARDS[board]).find(c => c.id === want.id));
      for (const w of [...want.gone, ...want.keeps]) assert.ok(holds(words, w), `${id}: ${w}`);
      assert.ok(!want.says.every(w => holds(words, w)), `${id} is already done`);
    }
  },
);

await c.check('the cards to sort are in no group, and the ones to move neither', () => {
  for (const { id, board, want } of EDITS) {
    if (want.do !== 'sort' && want.do !== 'file' && want.do !== 'move-right') continue;
    const held = kidsIn(BOARDS[board]),
      cards = want.do === 'file' ? Object.keys(want.into) : want.ids;
    assert.ok(cards.length && !cards.some(c => held.has(c)), id);
  }
});

const sentAt = (window: number, board: StoredBoard, ask = '', selected: readonly string[] = []) =>
  localBoard(
    { cards: cardsOf(board), wires: board.wires ?? [] },
    new Set(selected),
    roomForBoard(window, ask.length, LOCAL_FIGURES),
    { bodyOf: c => (c.type === 'note' ? canonical(c.body ?? '') : ''), figures: LOCAL_FIGURES },
  );

await c.check('every card a task names is sent, at the smallest window that edits are tried at too', () => {
  for (const window of [8_000, 16_000])
    for (const t of EDITS) {
      const seen = new Set(sentAt(window, BOARDS[t.board], t.ask, t.selected)?.seen.map(c => c.id));
      assert.ok(seen.size, `${t.id} at ${window}`);
      for (const id of named(t.want)) assert.ok(seen.has(id), `${t.id} at ${window}: ${id}`);
    }
});

await c.check('the large board is too big for the trial’s window, and the long notes for the smallest', () => {
  assert.ok(sentAt(16_000, BOARDS.large)?.left.length, 'cards are left out');
  assert.ok(sentAt(8_000, BOARDS['long-notes'])?.shortened.length, 'words are cut');
});

await c.check('every name and number to keep is in the text, which the app would send', () => {
  for (const t of REWRITES) {
    for (const k of t.keep) assert.ok(holds(t.text, k), `${t.id}: ${k}`);
    assert.ok(rewriteFits(rewritePrompt(t), t.text, LOCAL_FIGURES.jobs.rewrite.window, LOCAL_FIGURES), t.id);
  }
});

await c.check('a name or a number is kept however it is written, and not when it is another', () => {
  const kept = [
    ['from 3 to 28 March', '3'],
    ['Open from 8 am until 10.', '08:00'],
    ['Open from 8 am until 10:00.', '10:00'],
    ['Vi starter kl. 10.', '10.00'],
    ['It carried 412,300 vehicles.', '412 300'],
    ['It carried 412\u00a0300 vehicles.', '412 300'],
    ['Up 6.4% on last year', '6.4'],
    ['nine times the year before', '9'],
    ['You get two keys.', '2'],
    ['Jons suppe', 'Jon'],
    ['**Marit Lie**, who runs it', 'Marit Lie'],
    ['i NORGE og Norway.', 'norway'],
    ['In 2024, 23 crossings', '23'],
    ['In 2024, 23 crossings', '2024'],
  ] as const;
  for (const [words, what] of kept) assert.ok(holds(words, what), `${what} is in "${words}"`);
  const lost = [
    ['200 kroner', '20'],
    ['at 19:30', '19:00'],
    ['at 14:30', '14'],
    ['6.41 per cent', '6.4'],
    ['64 per cent', '6.4'],
    ['387 500 vehicles', '387'],
    ['Lie, Marit', 'Marit Lie'],
    ['one of the tenants went to the fire', '1'],
    ['one of the tenants went to the fire', '2'],
    ['one of the tenants went to the fire', '4'],
    ['', '9'],
  ] as const;
  for (const [words, what] of lost) assert.ok(!holds(words, what), `${what} is not in "${words}"`);
});

c.done();
console.log('TRIAL FIXTURES OK');

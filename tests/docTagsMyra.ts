// Myra can tag a Doc as she tags a note (#1109): a tag in her add or edit of a Doc stays on the card, and an edit's empty
// list takes them off. Her prompt tells her so, in the three lines that used to say notes only. In Node: the plan works
// on a copy of the board's lists.
import './support/nodePage.ts';
import assert from 'node:assert';
import { ask } from '../src/host/prompts.ts';
import type { Card } from '../src/shared/model.ts';
import { session } from '../src/web/core/state.ts';
import { type Lists, note, planned } from './support/chartPlan.ts';
import { checks } from './support/checks.ts';

const doc = (id: string, tags?: string[]): Card => ({
  id,
  type: 'doc',
  x: 0,
  y: 0,
  w: 240,
  h: 52,
  body: 'Reference',
  ...(tags ? { tags } : {}),
});
const board = (...cards: Card[]): Lists => ({ cards, tray: [], wires: [] });
const tagsOf = (c: Card | undefined) => c?.tags;
// the board her tags are spelled against
session.board = { id: 'tags', name: 'Tags', cards: [], wires: [], tray: [] };
const c = checks();

await c.check('a Doc she adds with tags keeps them, as a note does', () => {
  const { b } = planned(board(), {
    add: [
      { type: 'doc', body: 'Reference', tags: ['ignore', 'later'] },
      { type: 'note', title: 'A note', tags: ['ignore'] },
    ],
  });
  assert.deepStrictEqual(tagsOf(b.cards.find(x => x.type === 'doc')), ['ignore', 'later']);
  assert.deepStrictEqual(tagsOf(b.cards.find(x => x.type === 'note')), ['ignore']);
});

await c.check('an edit of a Doc sets its tags, and an empty list takes them off', () => {
  const start = board(doc('d'), note('n'));
  const set = planned(start, { edit: [{ id: 'd', tags: ['ignore'] }] }).b;
  assert.deepStrictEqual(tagsOf(set.cards.find(x => x.id === 'd')), ['ignore']);
  const off = planned(board(doc('d', ['ignore']), note('n')), { edit: [{ id: 'd', tags: [] }] }).b;
  assert.strictEqual(tagsOf(off.cards.find(x => x.id === 'd')), undefined);
});

await c.check('a card that takes no tags still ignores them', () => {
  const { b } = planned(board(note('n')), { add: [{ type: 'checklist', tags: ['ignore'] }] });
  assert.strictEqual(tagsOf(b.cards.find(x => x.type === 'checklist')), undefined);
});

await c.check('her prompt names Docs beside notes where it speaks of tags', () => {
  const words = ask({
    request: 'tag the reference Doc #ignore',
    boardJSON: '{}',
    style: { name: 'Myra', chat: 'normal', emoji: true },
    commands: undefined,
    confirmed: false,
    mobbin: false,
    higgs: false,
    web: false,
    vaultNotes: [],
    vaultTasks: undefined,
    canVault: false,
    prototype: false,
    files: [],
    plan: undefined,
  });
  assert.ok(words.includes('"optional, notes and Docs only: short keywords"'), 'the add line says notes alone');
  assert.ok(words.includes('"notes and Docs only: the full new list of tags'), 'the edit line says notes alone');
  assert.ok(words.includes('a note or a Doc can have "tags"'), 'the TAGS paragraph speaks of a note alone');
});

c.done();

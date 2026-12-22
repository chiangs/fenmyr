// What a build does to the numbers a simulation is made from (src/kit/process/engine/unaskedNumbers.ts). A number that changed
// or went whose cards are as they were, and that the request doesn't speak of, goes back as it was; one whose card changed
// stays, and so does one the request says, which a builder may mark `source: "request"` and no card; one with no card and no
// word of the request behind it is made up and comes off the file, in a first build too, but for a step's time, which every
// step needs: it stays, and who was said to give it comes off. In Node, with no app.
import assert from 'node:assert';
import fs from 'node:fs';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { checks } from './support/checks.ts';

const c = checks();

type Raw = Record<string, unknown>;
const PILOTS: Raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/pilots.flow.json', 'utf8'));
const note = (id: string, title: string) => ({ id, type: 'note' as const, title });
const CARDS: BoardBrief['cards'] = [
  note('intake', 'Ideas come in at 6 a week'),
  note('goal', 'Goal: six weeks'),
  note('triage-sent-back', 'About a third are sent back'),
  note('triage-load', 'Triage handles 3 a day'),
  note('legal-load', 'Legal handles 3 a week'),
  note('board-meets', 'The board meets every 4 weeks, up to 10 ideas'),
  note('triage-step', 'Triage the idea'),
];
const BOARD: BoardBrief = { v: 1, cards: CARDS };
const reworded = (id: string): BoardBrief => ({
  v: 1,
  cards: CARDS.map(x => (x.id === id ? { ...x, title: `${x.title}, reworded` } : x)),
});

// when the fixture's cases come in, which a volume that replaces its own says again
const ARRIVE = { at: 'office', cards: ['intake'] };
const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const clone = (): Raw => structuredClone(PILOTS);
const listOf = (flow: Raw, key: string): Raw[] => {
  const list = flow[key];
  if (!Array.isArray(list)) throw new Error(`${key} is not a list`);
  return list;
};
const change = (flow: Raw, key: string, id: string, patch: Raw): Raw => ({
  ...flow,
  [key]: listOf(flow, key).map(x => (x.id === id ? { ...x, ...patch } : x)),
});
const nameOf = (flow: Raw, key: string, id: string): Raw => {
  const found = listOf(flow, key).find(x => x.id === id);
  if (!found) throw new Error(`no ${key} ${id}`);
  return found;
};

const run = (flow: Raw, board: BoardBrief = BOARD, request = '') =>
  unasked({ board: BOARD, flow: PILOTS }, { board, flow }, request);
const back = (flow: Raw, board?: BoardBrief, request?: string) => {
  const r = run(flow, board, request);
  assert.equal(r.unread, false);
  return r;
};
const lines = (r: ReturnType<typeof run>) => r.parts.map(p => [p.part, p.id, p.kind, p.words]);

await c.check('the fixture the numbers are tried on reads, and a build that changes none puts back none', () => {
  assert.equal(parseFlow(PILOTS).kind, 'ok');
  assert.deepEqual(back(clone()).parts, []);
});

await c.check('a number the build changed, whose cards did not, goes back unless the request speaks of it', () => {
  const flow = change(clone(), 'people', 'legal', { handles: { cases: 5, per: 'week', cards: ['legal-load'] } });
  const r = back(flow);
  assert.deepEqual(lines(r), [['people', 'legal', 'changed', 'what Legal handles 3 a week']]);
  assert.deepEqual(r.flow, PILOTS, 'the file is as it was');
  assert.deepEqual(back(flow, reworded('legal-load')).parts, [], 'the card that said it changed');
  assert.deepEqual(back(flow, BOARD, 'Legal can do 5 a week now').parts, [], 'the request says the new figure');
  assert.deepEqual(back(flow, BOARD, 'Change what Legal does').parts, [], 'the request names the person');
  assert.equal(back(flow, BOARD, 'Add a reminder').parts.length, 1, 'a request that does not');
  assert.equal(back(flow, reworded('goal')).parts.length, 1, 'another card changing says nothing of it');
});

await c.check(
  'a number that went with its cards as they were comes back, and one that came with its cards stays',
  () => {
    const gone = nameOf(clone(), 'people', 'legal');
    const { handles: _, ...bare } = gone;
    const r = back(change(clone(), 'people', 'legal', { handles: undefined, ...bare }));
    assert.deepEqual(lines(r), [['people', 'legal', 'removed', 'what Legal handles 3 a week']]);
    assert.deepEqual(r.flow, PILOTS);
    const added = change(clone(), 'people', 'owner', { handles: { cases: 2, per: 'day', cards: ['triage-load'] } });
    assert.deepEqual(back(added).parts, [], 'a number with a card is the build’s own to add');
  },
);

await c.check('the volume goes back the same way, and the words of a request that speak of it keep it', () => {
  const more = {
    ...clone(),
    volume: { perWeek: 9, weeks: 26, one: 'idea', many: 'ideas', cards: ['intake'], arrive: ARRIVE },
  };
  const r = back(more);
  assert.deepEqual(lines(r), [['volume', '', 'changed', 'how many ideas come in, 6 ideas a week for 26 weeks']]);
  assert.deepEqual(r.flow, PILOTS);
  assert.deepEqual(back(more, reworded('intake')).parts, []);
  assert.deepEqual(back(more, BOARD, 'Nine ideas a week come in').parts, [], 'the figure is said, in words');
  assert.deepEqual(back(more, BOARD, 'Change how many come in').parts, [], 'a way a person speaks of it');
  const { volume: _, ...none } = clone();
  assert.deepEqual(lines(back(none)), [
    ['volume', '', 'removed', 'how many ideas come in, 6 ideas a week for 26 weeks'],
    ['volume', '', 'removed', 'when ideas come in, in the office day, Monday to Friday'],
  ]);
});

await c.check('a share goes back by the cards that said it, not by the cards of its move', () => {
  // the move from triage to detail joins two cards, and its share was said by a third
  const flow = change(clone(), 'moves', 'triage-detail', {
    share: { of: 0.5, cards: ['triage-sent-back'] },
  });
  const r = back(flow);
  assert.deepEqual(lines(r), [
    ['moves', 'triage-detail', 'changed', 'how often Send back for detail is made after Triage the idea, 35%'],
  ]);
  assert.deepEqual(r.flow, PILOTS);
  assert.deepEqual(
    back(flow, reworded('triage-sent-back')).parts,
    [],
    'the card that said it changed, the move’s did not',
  );
  assert.deepEqual(
    back(flow, reworded('triage-step')).parts.length,
    1,
    'a card of the move changing is not the card of the share',
  );
  assert.deepEqual(back(flow, BOARD, 'Half are sent back').parts, [], 'a half is said in words');
  assert.deepEqual(back(flow, BOARD, '50% need sending back').parts, []);
});

await c.check('a mix goes back the same way', () => {
  const field = { id: 'amount', label: 'Amount', type: 'money', cards: ['intake'] };
  const withMix = (mix: Raw) => ({ ...clone(), fields: [{ ...field, mix }] });
  const before = withMix({ from: 20, to: 900, cards: ['intake'] });
  const after = withMix({ from: 20, to: 500, cards: ['intake'] });
  const r = unasked({ board: BOARD, flow: before }, { board: BOARD, flow: after });
  assert.deepEqual(lines(r), [['fields', 'amount', 'changed', 'how Amount varies, £20 to £900']]);
  assert.deepEqual(r.flow, before);
  const said = unasked({ board: BOARD, flow: before }, { board: BOARD, flow: after }, 'Claims are £20 to £500');
  assert.deepEqual(said.parts, [], 'the request says both ends');
});

await c.check(
  'a number with no card and none in the request is made up, and comes off the file with the rest as it was',
  () => {
    const flow = change(clone(), 'people', 'owner', { handles: { cases: 5, per: 'day', cards: [] } });
    const r = back(flow);
    assert.deepEqual(lines(r), [
      ['people', 'owner', 'made up', 'a number no card or request gave: what Idea owner handles 5 a day'],
    ]);
    assert.deepEqual(r.flow, PILOTS);
    // a number that changed, with no card, goes back to what it was, a guess or not
    const guess = change(clone(), 'moves', 'triage-decline', { share: { of: 0.3, cards: [] } });
    const g = back(guess);
    assert.deepEqual(
      lines(g).map(l => l.slice(0, 3)),
      [['moves', 'triage-decline', 'made up']],
    );
    assert.deepEqual(g.flow, PILOTS);
    // and a number that came with a source of the request but whose figure the request never said
    const lie = {
      ...clone(),
      volume: { perWeek: 12, weeks: 26, one: 'idea', many: 'ideas', cards: [], source: 'request', arrive: ARRIVE },
    };
    assert.equal(back(lie, BOARD, 'Build the process').parts.length, 1);
    assert.equal(back(lie, BOARD, 'There are 12 ideas a week').parts.length, 0);
  },
);

await c.check(
  'a number the request gave is the person’s: it stays with `source`, and with none too, though it reads as a guess',
  () => {
    const noCards: string[] = [];
    const owner = { cases: 5, per: 'day', cards: noCards };
    const marked = change(clone(), 'people', 'owner', { handles: { ...owner, source: 'request' } });
    assert.deepEqual(back(marked, BOARD, 'Assume the idea owner handles 5 a day').parts, []);
    const unmarked = change(clone(), 'people', 'owner', { handles: owner });
    assert.deepEqual(
      back(unmarked, BOARD, 'Assume the idea owner handles 5 a day').parts,
      [],
      'the builder forgot the mark',
    );
    assert.equal(
      back(marked, BOARD, 'Assume the idea owner handles 4 a day').parts.length,
      1,
      'a figure the request lacks',
    );
    const meets = change(clone(), 'people', 'board', {
      meets: { everyWeeks: 2, upTo: 10, cards: [], source: 'request' },
    });
    assert.deepEqual(back(meets, BOARD, 'the board meets every 2 weeks, up to 10').parts, [], 'every figure is said');
    assert.equal(back(meets, BOARD, 'the board meets every 2 weeks').parts.length, 1, 'a figure of the pair is not');
    assert.deepEqual(back(meets, BOARD, 'the board meets fortnightly and takes ten').parts, [], 'in words');
  },
);

await c.check('a number the request says of a month or a quarter is the one the flow has of a week, rounded', () => {
  const volume = { perWeek: 5.8, weeks: 26, one: 'idea', many: 'ideas', cards: [], source: 'request', arrive: ARRIVE };
  assert.deepEqual(back({ ...clone(), volume }, BOARD, 'We get 25 a month').parts, []);
  assert.equal(back({ ...clone(), volume }, BOARD, 'We get 40 a month').parts.length, 1, 'not any figure of a month');
  const owner = change(clone(), 'people', 'owner', {
    handles: { cases: 3, per: 'week', cards: [], source: 'request' },
  });
  assert.deepEqual(back(owner, BOARD, 'The idea owner handles 12 a month').parts, []);
  assert.equal(back(owner, BOARD, 'The idea owner handles 30 a month').parts.length, 1);
  const board = change(clone(), 'people', 'board', {
    meets: { everyWeeks: 4, upTo: 8, cards: [], source: 'request' },
  });
  assert.deepEqual(back(board, BOARD, 'The board meets every month and takes 8').parts, []);
});

await c.check('a first build is checked too, with no flow and no board before it', () => {
  const first = { v: 1, name: 'Process', people: [], steps: [], ends: [], moves: [] };
  const empty = { v: 1 as const, cards: [] };
  // what a first build writes when every number has a card: the fixture's two guesses, which no card says, are left out
  const said = change(change(clone(), 'moves', 'triage-decline', { share: undefined }), 'moves', 'assess-decline', {
    share: undefined,
  });
  const built = { ...said, volume: { perWeek: 12, weeks: 26, one: 'idea', many: 'ideas', cards: [] } };
  const r = unasked({ board: empty, flow: first }, { board: BOARD, flow: built });
  assert.deepEqual(
    lines(r).map(l => l.slice(0, 3)),
    [['volume', '', 'made up']],
  );
  assert.ok(isRecord(r.flow) && !('volume' in r.flow), 'it is off the file');
  assert.equal(parseFlow(r.flow).kind, 'ok');
  const fine = unasked({ board: empty, flow: first }, { board: BOARD, flow: said });
  assert.deepEqual(fine.parts, [], 'every number has a card');
  assert.equal(fine.flow, undefined, 'and no file is given');
  // the fixture's own guesses, which no card says, are nobody's in a first build
  const guesses = unasked({ board: empty, flow: first }, { board: BOARD, flow: clone() });
  assert.deepEqual(
    lines(guesses).map(l => l.slice(0, 3)),
    [
      ['moves', 'triage-decline', 'made up'],
      ['moves', 'assess-decline', 'made up'],
    ],
  );
});

await c.check(
  'a step always keeps its time: one nobody gave stays as a guess, and only an unasked change goes back',
  () => {
    const empty = { v: 1 as const, cards: [] };
    const first = { v: 1, name: 'Process', people: [], steps: [], ends: [], moves: [] };
    const step = (f: Raw, id: string) => nameOf(f, 'steps', id);
    // a first build that says a card gave a time no card or request did: the time stays, and who gave it comes off
    const claimed = change(clone(), 'steps', 'detail', { takesSaid: { cards: [] } });
    const r = unasked({ board: empty, flow: first }, { board: BOARD, flow: claimed });
    assert.deepEqual(
      lines(r).filter(l => l[0] === 'steps'),
      [
        [
          'steps',
          'detail',
          'made up',
          'a number no card or request gave: how long Add the missing detail takes, 2 days, which is now a guess',
        ],
      ],
    );
    assert.ok(isRecord(r.flow));
    assert.deepEqual(step(r.flow, 'detail'), step(PILOTS, 'detail'), 'its takes kept, and no takesSaid');
    assert.equal(parseFlow(r.flow).kind, 'ok');
    // the request said it, so it is the person's
    const asked = change(clone(), 'steps', 'detail', { takes: 36, takesSaid: { cards: [], source: 'request' } });
    assert.deepEqual(back(asked, BOARD, 'The idea owner takes a day and a half, 36 hours').parts, []);
    assert.deepEqual(back(asked, BOARD, 'Adding the detail takes 1.5 days').parts, [], 'in days');
    // the request names the step and gives no figure: the build's time stays, as a guess
    const lie = back(asked, BOARD, 'Make Add the missing detail quicker');
    assert.deepEqual(
      lines(lie).map(l => l.slice(0, 3)),
      [['steps', 'detail', 'made up']],
    );
    assert.ok(isRecord(lie.flow));
    assert.deepEqual([step(lie.flow, 'detail').takes, step(lie.flow, 'detail').takesSaid], [36, undefined]);
    // a guess that changed while its step's card did not, and that the request says nothing of, goes back
    const quicker = change(clone(), 'steps', 'detail', { takes: 24 });
    const q = back(quicker);
    assert.deepEqual(lines(q), [['steps', 'detail', 'changed', 'how long Add the missing detail takes, 2 days']]);
    assert.deepEqual(q.flow, PILOTS);
    const moved: BoardBrief = { v: 1, cards: [...CARDS, note('detail-step', 'Add the missing detail, by Friday')] };
    const was: BoardBrief = { v: 1, cards: [...CARDS, note('detail-step', 'Add the missing detail')] };
    const ok = unasked({ board: was, flow: PILOTS }, { board: moved, flow: quicker });
    assert.deepEqual(ok.parts, [], 'its step’s card changed, so the new guess stays');
    assert.deepEqual(back(quicker, BOARD, 'Change Add the missing detail').parts, [], 'and the request names it');
    // one a card gave goes back by that card, not the step's own
    const sped = change(clone(), 'steps', 'triage', { takes: 1 });
    assert.deepEqual(lines(back(sped)), [['steps', 'triage', 'changed', 'how long Triage the idea takes, 2 h']]);
    assert.deepEqual(back(sped, reworded('triage-step')).parts, []);
    // and a time kept that gains the card that gave it changes no figure, as the first build on a newer kit gives
    const sourced = change(clone(), 'steps', 'detail', { takesSaid: { cards: ['detail-step'] } });
    assert.deepEqual(back(sourced).parts, []);
  },
);

await c.check(
  'a part that goes back keeps the numbers that stay, and a number with its part gone comes back with it',
  () => {
    // Legal's role changed with no card of its own, and its handles changed with the card that said them
    const flow = change(clone(), 'people', 'legal', {
      role: 'Reviewing',
      handles: { cases: 5, per: 'week', cards: ['legal-load'] },
    });
    const r = back(flow, reworded('legal-load'));
    assert.deepEqual(
      lines(r).map(l => l.slice(0, 3)),
      [['people', 'legal', 'changed']],
    );
    assert.ok(isRecord(r.flow));
    const legal = nameOf(r.flow, 'people', 'legal');
    assert.equal(legal.role, 'Legal review', 'the part is as it was');
    assert.deepEqual(legal.handles, { cases: 5, per: 'week', cards: ['legal-load'] }, 'and the asked number stays');
    // a move that goes carries its share with it
    const { moves, ...rest } = clone();
    const without = { ...rest, moves: listOf({ moves }, 'moves').filter(m => m.id !== 'triage-detail') };
    const gone = run(without);
    assert.ok(gone.parts.every(p => p.part !== 'moves' || p.id !== 'triage-detail' || p.kind !== 'made up'));
  },
);

await c.check('what no card or request gave is the only thing a build puts back from a flow it did not touch', () => {
  assert.deepEqual(back(clone(), reworded('intake')).parts, []);
  assert.deepEqual(back(clone(), reworded('triage-sent-back'), 'Build it').parts, []);
});

c.done();

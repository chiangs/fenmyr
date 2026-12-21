// What a build does to how far a step's time varies (src/kit/process/engine/unaskedNumbers.ts), as to a field's mix: a range a
// card gave stays; one the build changed while its cards did not goes back; one no card or request gave is made up and comes
// off the file, in a first build too, and the step then varies as a single figure does, which is a guess. A range the request
// says ("2 to 5 days") is the person's. The builder is told a range from a single figure. In Node, with no app.
import assert from 'node:assert';
import fs from 'node:fs';
import { NUMBERS, NUMBERS_IN_PLACE } from '../src/host/processNumbers.ts';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { checks } from './support/checks.ts';

const c = checks();

type Raw = Record<string, unknown>;
const PILOTS: Raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/pilots.flow.json', 'utf8'));
const note = (id: string, title: string) => ({ id, type: 'note' as const, title });
const CARDS: BoardBrief['cards'] = [note('detail-step', 'Add the missing detail'), note('detail-range', '2 to 5 days')];
const BOARD: BoardBrief = { v: 1, cards: CARDS };
const reworded: BoardBrief = {
  v: 1,
  cards: CARDS.map(x => (x.id === 'detail-range' ? { ...x, title: '1 to 6 days' } : x)),
};

const listOf = (flow: Raw, key: string): Raw[] => {
  const list = flow[key];
  if (!Array.isArray(list)) throw new Error(`${key} is not a list`);
  return list;
};
const withDetail = (flow: Raw, patch: Raw): Raw => ({
  ...flow,
  steps: listOf(flow, 'steps').map(x => (x.id === 'detail' ? { ...x, ...patch } : x)),
});
const RANGED = withDetail(structuredClone(PILOTS), {
  takes: 76,
  takesRange: { from: 48, to: 120, cards: ['detail-range'] },
});
const fromRanged = (flow: Raw, board: BoardBrief = BOARD, request = '') => {
  const r = unasked({ board: BOARD, flow: RANGED }, { board, flow }, request);
  assert.equal(r.unread, false);
  return r;
};
const lines = (r: ReturnType<typeof fromRanged>) => r.parts.map(p => [p.part, p.id, p.kind, p.words]);
const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const detailOf = (flow: unknown): Raw => listOf(isRecord(flow) ? flow : {}, 'steps').find(x => x.id === 'detail') ?? {};

await c.check('a range a card gave stays, and one the build changed whose card did not goes back', () => {
  assert.equal(parseFlow(RANGED).kind, 'ok');
  assert.deepEqual(fromRanged(structuredClone(RANGED)).parts, []);
  const wider = withDetail(structuredClone(RANGED), { takesRange: { from: 24, to: 144, cards: ['detail-range'] } });
  const r = fromRanged(wider);
  assert.deepEqual(lines(r), [
    ['steps', 'detail', 'changed', 'how much Add the missing detail varies, 2 days to 5 days'],
  ]);
  assert.deepEqual(r.flow, RANGED, 'the file is as it was');
  assert.deepEqual(fromRanged(wider, reworded).parts, [], 'the card that said it changed');
});

await c.check('a range no card or request gave comes off, and the step’s spread is then a guess', () => {
  const invented = withDetail(structuredClone(PILOTS), { takesRange: { from: 24, to: 96, cards: [] } });
  const r = unasked({ board: BOARD, flow: PILOTS }, { board: BOARD, flow: invented }, 'Build it');
  assert.deepEqual(lines(r), [
    [
      'steps',
      'detail',
      'made up',
      'a number no card or request gave: how much Add the missing detail varies, 1 day to 4 days',
    ],
  ]);
  assert.ok(!('takesRange' in detailOf(r.flow)), 'off the file');
  const p = parseFlow(r.flow);
  const spread = p.kind === 'ok' ? assumptions(p.flow).find(a => a.kind === 'spread' && a.id === 'detail') : undefined;
  assert.deepEqual(spread && [spread.guess, spread.kind === 'spread' && spread.given], [true, false]);
  const claimed = withDetail(structuredClone(PILOTS), {
    takesRange: { from: 24, to: 96, cards: [], source: 'request' },
  });
  const said = unasked({ board: BOARD, flow: PILOTS }, { board: BOARD, flow: claimed }, 'Build the process');
  assert.ok(!('takesRange' in detailOf(said.flow)), 'one said to come from a request that never said it');
});

await c.check('a range the request says is the person’s', () => {
  const asked = withDetail(structuredClone(PILOTS), {
    takesRange: { from: 48, to: 120, cards: [], source: 'request' },
  });
  const back = (request: string) =>
    unasked({ board: BOARD, flow: PILOTS }, { board: BOARD, flow: asked }, request).parts;
  assert.deepEqual(back('Adding the detail takes 2 to 5 days'), []);
  assert.deepEqual(back('Adding the detail takes two to five days'), [], 'in words');
  assert.equal(back('Adding the detail takes 2 to 6 days').length, 1, 'one end the request lacks');
});

await c.check('the builder is told a range from a single figure, and that one nobody gave comes off', () => {
  for (const says of [
    '"2 to 5 days" is a range, "takesRange": {"from": 48, "to": 120, "cards": [that card\'s id]}',
    'with "takes" the usual time within it',
    'a single figure is not a range, so it has no "takesRange"',
    'a "work" of 0, an "allWork" and a "takesRange" too',
  ])
    assert.ok(NUMBERS.includes(says), `the builder is told: ${says}`);
  assert.ok(NUMBERS_IN_PLACE.includes('"takesRange"'), 'a change build keeps it in place');
  const comment = fs.readFileSync('src/kit/process/engine/flow.ts', 'utf8');
  assert.ok(comment.includes('"2 to 5 days" is a\n//   range') && comment.includes('a single figure is not a range'));
});

c.done();

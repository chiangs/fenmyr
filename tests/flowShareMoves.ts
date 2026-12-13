// What the other choices at a step do when a control sets how often one is made. Where some choice takes what is left they stay
// as they are and the shares may not pass 100%. Where every choice says how often and they add up to 100%, the ones not set
// move with the one that is, each keeping its proportion to the others, worked out again from what the cards said so that the
// controls can come in any order and be put back one at a time; and a step whose choices are all set but add up to less is
// refused with why. No app runs.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { isFull } from '../src/kit/process/engine/shareMoves.ts';
import { sharesAt } from '../src/kit/process/engine/shares.ts';
import { checks } from './support/checks.ts';
import { NUMBERED, ok, flow as open, refused, set } from './support/numbered.ts';
import { readFlow as read } from './support/readFlow.ts';
import { edit, said } from './support/simFlow.ts';

const c = checks();

// the review's three choices all say how often: Pass 0.5, Send back 0.2 and Refuse 0.3
const full: Flow = read(edit(NUMBERED, 'moves', 'review-refused', { share: said(0.3) }));
const CHECK = 'flow.moves.review-check.share';
const SIGN = 'flow.moves.review-sign.share';
const REFUSED = 'flow.moves.review-refused.share';

const at = (from: Flow, step = 'review') => sharesAt(from, step).map(s => [s.choice, s.share, s.from]);
const total = (from: Flow, step = 'review') => sharesAt(from, step).reduce((sum, s) => sum + s.share, 0);

await c.check('a step moves together only when every choice says how often and they add up to 100%', () => {
  assert.equal(isFull(full.moves, 'review'), true);
  assert.equal(isFull(open.moves, 'review'), false, 'Refuse takes what is left there');
  assert.equal(isFull(full.moves, 'sign'), false, 'and a step with no shares has nothing to move');
  assert.equal(isFull(full.moves, 'check'), false, 'nor has one with no choice');
});

await c.check('the choices not set move with the one that is, in proportion, and keep what the cards said', () => {
  const out = ok({ [CHECK]: 0.4 }, full);
  assert.deepEqual(at(out), [
    ['Pass', 0.375, 'moved'],
    ['Refuse', 0.225, 'moved'],
    ['Send back', 0.4, 'control'],
  ]);
  assert.ok(Math.abs(total(out) - 1) < 1e-9, 'the step still adds up to 100%');
  assert.deepEqual(out.moves.find(m => m.id === 'review-sign')?.share, {
    of: 0.375,
    cards: ['pass-card'],
    source: 'moved',
  });
  assert.equal(out.moves.find(m => m.id === 'review-done')?.share, undefined, 'a move with no share still has none');
  assert.deepEqual(at(full), [
    ['Pass', 0.5, 'cards'],
    ['Refuse', 0.3, 'cards'],
    ['Send back', 0.2, 'cards'],
  ]);
  const lower = ok({ [SIGN]: 0.1 }, full);
  assert.deepEqual(
    at(lower).map(([, share]) => share),
    [0.1, 0.54, 0.36],
    'lowering one raises the others in proportion',
  );
});

await c.check('the order the controls are set in decides nothing, and one that holds no more is put back alone', () => {
  const both = ok({ [CHECK]: 0.4, [SIGN]: 0.3 }, full);
  assert.deepEqual(at(both), [
    ['Pass', 0.3, 'control'],
    ['Refuse', 0.3, 'cards'],
    ['Send back', 0.4, 'control'],
  ]);
  assert.deepEqual(ok({ [SIGN]: 0.3, [CHECK]: 0.4 }, full), both);
  // put back to what it was, a control changes nothing, and what moved with it goes back
  assert.deepEqual(ok({ [CHECK]: 0.2 }, full), full);
  // but typed as it was while another is set, it is held there, and the one left over takes the rest
  assert.deepEqual(at(ok({ [CHECK]: 0.2, [SIGN]: 0.3 }, full)), [
    ['Pass', 0.3, 'control'],
    ['Refuse', 0.5, 'moved'],
    ['Send back', 0.2, 'control'],
  ]);
  assert.deepEqual(ok({ [SIGN]: 0.3, [CHECK]: 0.2 }, full), ok({ [CHECK]: 0.2, [SIGN]: 0.3 }, full));
});

await c.check('choices all set that would add up to less or more than 100% are refused with why, and say which', () => {
  const short = set(full, { [CHECK]: 0.4, [SIGN]: 0.3, [REFUSED]: 0.2 });
  assert.deepEqual(short.ignored, [
    `${REFUSED}: would leave the shares of the choices at Review adding up to 90%, not 100%: change another choice there too`,
  ]);
  assert.deepEqual(
    at(short.flow).map(([, share]) => share),
    [0.3, 0.3, 0.4],
    'the one that cannot be taken leaves the others as they were',
  );
  const three = ok({ [CHECK]: 0.4, [SIGN]: 0.3, [REFUSED]: 0.3 }, full);
  assert.deepEqual(
    at(three).map(([, share]) => share),
    [0.3, 0.3, 0.4],
  );
  const past = set(full, { [CHECK]: 0.6, [SIGN]: 0.6 });
  assert.deepEqual(past.ignored, [
    `${SIGN}: would make the shares of the choices at Review add up to 120%, more than 100%: lower another choice first`,
  ]);
  assert.deepEqual(at(past.flow), [
    ['Pass', 0.25, 'moved'],
    ['Refuse', 0.15, 'moved'],
    ['Send back', 0.6, 'control'],
  ]);
});

await c.check(
  'a choice taking what is left follows, and one whose share is taken away makes the step as it was',
  () => {
    const alone = ok({ [CHECK]: 0.3 });
    assert.deepEqual(at(alone), [
      ['Pass', 0.5, 'cards'],
      ['Refuse', 0.2, 'rest'],
      ['Send back', 0.3, 'control'],
    ]);
    refused(
      { [REFUSED]: 0.4 },
      'would make the shares of the choices at Review add up to 110%, more than 100%: lower another choice first',
    );
    // with Refuse's share taken away it takes what is left, so the others stay as the cards said
    const away = ok({ [REFUSED]: null, [CHECK]: 0.3 }, full);
    assert.deepEqual(at(away), [
      ['Pass', 0.5, 'cards'],
      ['Refuse', 0.2, 'rest'],
      ['Send back', 0.3, 'control'],
    ]);
    assert.equal(total(ok({ [CHECK]: 0.3, [REFUSED]: null }, full)) > 0.999, true, 'and either order gives the same');
  },
);

await c.check(
  'choices that moved add up to exactly what is left, whatever they were, and share it evenly when they had none',
  () => {
    const thirds = read(
      edit(edit(NUMBERED, 'moves', 'review-refused', { share: said(0.1) }), 'moves', 'review-check', {
        share: said(0.4),
      }),
    );
    for (const to of [0.1, 0.17, 0.333, 0.45, 0.9]) {
      const out = ok({ [SIGN]: to }, thirds);
      assert.ok(Math.abs(total(out) - 1) < 1e-9, `${to}: ${total(out)}`);
    }
    // Send back 1 leaves Pass and Refuse nothing at all
    const zero = ok({ [CHECK]: 1 }, thirds);
    assert.deepEqual(
      at(zero).map(([, share]) => share),
      [0, 0, 1],
    );
  },
);

c.done();

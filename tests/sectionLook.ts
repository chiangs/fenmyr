// A section's look is a sketch's or nothing: a board file and a copy or template keep look: sketch on a section and drop any
// other word.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { type Card, parseBoard, readCards } from '../src/shared/model.ts';

const sections = (looks: unknown[]) =>
  looks.map((look, i) => ({ id: `s${i}`, type: 'section', x: 0, y: 0, w: 200, h: 100, name: 'Sign up', look }));
const looks = (cards: Card[] | undefined) => cards?.map(c => (c.type === 'section' ? c.look : 'not a section'));

assert.deepStrictEqual(
  looks(parseBoard({ id: 'b1', name: 'Plan', cards: sections(['sketch', 'x', 3, undefined]) })?.cards),
  ['sketch', undefined, undefined, undefined],
  'a board file keeps look: sketch on a section and drops any other look',
);
assert.deepStrictEqual(
  looks(readCards(sections(['sketch', 'x']), BOARD_FORMAT)),
  ['sketch', undefined],
  'a copy or a template reads a section the same way',
);
console.log('SECTION LOOK OK');

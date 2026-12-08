// A test run fails the page when a save leaves a wire naming a card that is gone, and says what, so a path that forgets
// to clean up is found by any test that goes through it. A save of a sound board raises nothing.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { LOCK, lockKit, note, VIEW } from './support/lockKit.ts';
import { still } from './support/settled.ts';
import { board } from './support/zipKit.ts';

const onPage = board('b1', {
  v: BOARD_FORMAT,
  name: 'Save invariants',
  view: VIEW,
  cards: [note('A', 0, 0), note('B', 1, 0)],
});
const l = await launch({
  boards: [onPage],
  open: 'b1',
  pageErrors: {
    allow: /^The board broke an invariant on save: /,
    why: 'the test saves a board with a wire to a card that is gone, which fails the page in a test run',
  },
});
const { page } = l;
const { select, press } = lockKit(page, l.data);
const named = () => l.errors.filter(e => e.includes('broke an invariant'));

try {
  await still(page);
  await select('A');
  await press(LOCK);
  assert.deepStrictEqual(named(), [], 'a save of a sound board raises nothing');

  await page.evaluate(() => window.__fenmyr.curBoard()?.wires.push({ id: 'W', a: 'A', b: 'gone' }));
  await press(LOCK);
  assert.strictEqual(named().length, 1, 'a save with a wire to no card raises one error');
  assert.ok(
    named()[0]?.includes('"kind":"wireEnd"') && named()[0]?.includes('"card":"gone"'),
    'which names the wire end',
  );

  await page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    if (b) b.wires = [];
  });
  await press(LOCK);
  assert.strictEqual(named().length, 1, 'and once the wire is gone a save raises nothing more');
  console.log('SAVE INVARIANTS OK');
} finally {
  await l.close();
}

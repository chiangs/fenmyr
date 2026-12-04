// The order the tool panel shows from a person's saved order: the bottom bar's old order, saved by Settings when a
// person only switched a tool off, gives the table's order and groups, and an order the person chose is kept, the old
// bar order too once it was saved since.
import assert from 'node:assert';
import { TOOLBAR } from '../src/web/ui/toolbarTable.ts';

const table = TOOLBAR.tools.map(t => t.id);
const bar =
  'pointer note vnote doc todo title coll canvas frame link image audio video swatch shape stamp tpl pen draw'.split(
    ' ',
  );
const rowsOf = (order: readonly string[]) => TOOLBAR.rows(order, 5, false);

assert.deepStrictEqual(TOOLBAR.order([], false), table, 'no saved order is the table');
assert.deepStrictEqual(TOOLBAR.order(bar, false), table, 'the old bar order, from before Icon, is the table');
assert.deepStrictEqual(
  TOOLBAR.order([...bar, 'icon'], false),
  table,
  'the old bar order with Icon after it is the table',
);
assert.deepStrictEqual(
  TOOLBAR.order(
    bar.filter(k => k !== 'canvas'),
    false,
  ),
  table,
  'the old bar order before Canvas too',
);
assert.strictEqual(rowsOf(TOOLBAR.order([...bar, 'icon'], false)), 4, 'the old bar order takes four rows of five');

const chosen = ['swatch', 'audio', ...table.filter(k => k !== 'swatch' && k !== 'audio')];
assert.deepStrictEqual(TOOLBAR.order(chosen, false), chosen, 'an order the person chose is kept');
const moved = [...table.filter(k => k !== 'tpl'), 'tpl'];
assert.deepStrictEqual(TOOLBAR.order(moved, false), moved, 'Templates moved to the end on purpose stays there');
assert.deepStrictEqual(
  TOOLBAR.order(['gone', ...chosen.filter(k => k !== 'icon')], false),
  chosen,
  'an id that is no longer a tool goes, and a new tool slots in where the table puts it',
);

assert.deepStrictEqual(TOOLBAR.order(bar, true), bar.concat('icon'), 'the old bar order chosen since is kept');
assert.deepStrictEqual(TOOLBAR.saved(table), [], 'switching a tool off saves no order');
assert.deepStrictEqual(TOOLBAR.saved(chosen), chosen, 'a reordered panel saves its order');

console.log('toolbarOrder: ok');

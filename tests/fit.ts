// How the prototype board's columns fold as the window narrows.
import assert from 'node:assert';
import { DEFAULT_LAYOUT, defaultLayout, fit } from '../src/web/proto/fit.ts';

assert.deepStrictEqual(fit(DEFAULT_LAYOUT, 1440), [], 'a laptop-wide window shows every column');
assert.deepStrictEqual(fit(DEFAULT_LAYOUT, 1300), ['canvas'], 'the canvas folds first');
assert.deepStrictEqual(fit(DEFAULT_LAYOUT, 900), ['canvas', 'code'], 'then the code');
assert.deepStrictEqual(fit(DEFAULT_LAYOUT, 500), ['canvas', 'code'], 'the preview never folds');
assert.deepStrictEqual(
  fit({ ...DEFAULT_LAYOUT, closed: ['code'] }, 1600),
  ['code'],
  'what the person folds stays folded',
);

// a board nobody has laid out: a process's code starts folded, a screens board's column starts open
assert.deepStrictEqual(defaultLayout(true).closed, ['code'], 'a process board starts with its code folded');
assert.deepStrictEqual(defaultLayout(false).closed, [], 'a screens board starts with every column open');
assert.deepStrictEqual(fit(defaultLayout(true), 1600), ['code'], 'and a wide window leaves it folded');
assert.deepStrictEqual(fit(defaultLayout(false), 1600), [], 'where a screens board has room for all of them');
assert.deepStrictEqual(
  { ...defaultLayout(true), closed: [] },
  { ...defaultLayout(false) },
  'the widths are the same either way',
);
assert.notStrictEqual(defaultLayout(true).closed, defaultLayout(true).closed, 'each board gets a list of its own');
console.log('FIT OK');

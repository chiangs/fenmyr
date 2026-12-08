import assert from 'node:assert';
import ts from 'typescript';
import { findSilentCatches, MARKER } from '../tools/silentCatches.ts';

const find = (...lines: string[]) =>
  findSilentCatches(ts.createSourceFile('x.ts', lines.join('\n'), ts.ScriptTarget.Latest, true));
const silent = (...lines: string[]) => find(...lines).silent;
const why = `// ${MARKER}: storage can be full or blocked; the setting stays in memory`;

assert.deepStrictEqual(silent('try {', '  a();', '} catch {}'), [3], 'an empty catch is counted at its keyword');
assert.deepStrictEqual(silent('try {', '  a();', '} catch (e) {', '}'), [3], 'with or without a parameter');
assert.deepStrictEqual(
  silent('try {', '  a();', '} catch {', '  // the folder is not there yet', '}'),
  [3],
  'a catch holding only a comment is counted',
);
assert.deepStrictEqual(silent('try {', '  a();', `  ${why}`, '} catch {}'), [], 'a reason above the catch excuses it');
assert.deepStrictEqual(
  silent('try {', '  a();', `  ${why}`, '} catch {', '}'),
  [],
  'whether the block is written on one line or two',
);
assert.deepStrictEqual(
  silent('try {', '  a();', `  ${why}`, '  // and so on, for a long reason', '} catch {}'),
  [],
  'a reason may run on to the lines below the marker',
);
assert.deepStrictEqual(
  silent('try {', '  a();', '  // not JSON', `  ${why}`, '} catch {}'),
  [],
  'or sit under another comment',
);
assert.deepStrictEqual(
  silent('try {', '  a();', '} catch {', `  ${why}`, '}'),
  [3],
  'a reason inside the block is not above the catch, so it excuses nothing',
);
assert.deepStrictEqual(
  silent(why, 'try {', '  a();', '} catch {}'),
  [4],
  'a reason above the try is not above the catch either',
);
assert.deepStrictEqual(
  silent('try {', '  a();', `  // ${MARKER}:`, '} catch {}'),
  [4],
  'a marker with no reason excuses nothing',
);
assert.deepStrictEqual(silent('try {', '  a();', `  // ${MARKER}`, '} catch {}'), [4], 'nor does one with no colon');
assert.deepStrictEqual(
  find('try {', '  a();', `  // ${MARKER}:`, '} catch {}').bareMarkers,
  [3],
  'it is listed as bare',
);
assert.deepStrictEqual(find('try {', '  a();', `  ${why}`, '} catch {}').bareMarkers, [], 'a reason is not bare');

assert.deepStrictEqual(
  silent('try {', '  a();', '} catch {', '  return null;', '}'),
  [],
  'a fallback handles the error',
);
assert.deepStrictEqual(silent('try {', '  a();', '} catch (e) {', '  log(e);', '}'), [], 'logging handles it');
assert.deepStrictEqual(silent('try {', '  a();', '} finally {', '  b();', '}'), [], 'finally swallows nothing');
assert.deepStrictEqual(silent('const s = "} catch {}";', '// } catch {}'), [], 'a string or a comment is not a catch');

assert.deepStrictEqual(silent('log().catch(() => {});'), [1], 'an empty promise handler is counted');
assert.deepStrictEqual(silent(why, 'log().catch(() => {});'), [], 'a reason above it excuses it');
assert.deepStrictEqual(silent('log().catch(function () {});'), [1], 'a function expression too');
assert.deepStrictEqual(silent('log().catch(() => undefined);'), [1], 'undefined is nothing');
assert.deepStrictEqual(silent(why, 'log().catch(() => void 0);'), [], 'void 0 is nothing, and excused above');
assert.deepStrictEqual(silent('log().catch(() => null);', 'log().catch(() => "");'), [], 'a fallback value is not');
assert.deepStrictEqual(silent('log().catch(e => say(e));', 'log().catch(failed);'), [], 'a handler that acts is not');
assert.deepStrictEqual(silent('z.string().catch("x");'), [], 'a value given to a schema is not a handler');
assert.deepStrictEqual(
  silent('log()', '  .then(ok, () => {})', '  .finally(done);'),
  [2],
  'the second argument of then is a handler, counted at its own line',
);
assert.deepStrictEqual(
  silent('log()', `  ${why}`, '  .then(ok, () => {})', '  .finally(done);'),
  [],
  'and excused above it in the chain',
);
assert.deepStrictEqual(
  silent('log().then(', '  ok,', `  ${why}`, '  () => {},', ');'),
  [],
  'a handler on a line of its own takes the reason above that line',
);
assert.deepStrictEqual(silent('log().then(() => {});'), [], 'the first argument of then is not');

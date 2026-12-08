// What a handler lets in as an id, a path or a list: the gate every bridge argument that names something passes first. No
// app runs here, because the check is a pure function of the value.
import assert from 'node:assert';
import { need } from '../src/host/util.ts';

// each throws a bad-args error whose words name the argument, and never echoes the value
const refusal = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    assert(e instanceof Error, 'a refusal is an Error');
    assert.strictEqual(Reflect.get(e, 'code'), 'bad-args');
    return e.message;
  }
  return assert.fail('it was accepted');
};

// text: any string, an empty one too
for (const ok of ['', 'x', 'two words', '../anything']) assert.strictEqual(need.text(ok, 'name'), ok);
for (const bad of [undefined, null, 5, true, {}, ['a']])
  assert.match(
    refusal(() => need.text(bad, 'name')),
    /^name must be text, not /,
  );
assert.match(
  refusal(() => need.text(5, 'name')),
  /not a number\.$/,
);
assert.match(
  refusal(() => need.text(undefined, 'name')),
  /not nothing\.$/,
);
assert.match(
  refusal(() => need.text(['a'], 'name')),
  /not a list\.$/,
);

// id: one name. Every id the app makes passes: a board's 8 base36 characters, a vault's 8 hex, a UUID, a media file's
// name with its extension, a word a test or an old board uses
for (const ok of [
  'k3j9x0ab',
  '0f1e2d3c',
  crypto.randomUUID(),
  `${crypto.randomUUID()}.webm`,
  'smoke1',
  'my board',
  'été',
  '.hidden',
])
  assert.strictEqual(need.id(ok, 'id'), ok);
for (const bad of ['', '.', '..', 'a/b', '../x', '/abs', 'a\\b', 'nul\0here'])
  assert.match(
    refusal(() => need.id(bad, 'board id')),
    /^board id /,
    JSON.stringify(bad),
  );
for (const bad of [undefined, null, 5, {}, ['a']])
  assert.match(
    refusal(() => need.id(bad, 'id')),
    /^id must be text/,
  );
assert.match(
  refusal(() => need.id('', 'board id')),
  /can't be empty/,
);
assert.match(
  refusal(() => need.id('a/b', 'board id')),
  /slash/,
);
assert.match(
  refusal(() => need.id('..', 'board id')),
  /"\.\."/,
);
assert(!refusal(() => need.id('../secret', 'board id')).includes('secret'), 'the words do not repeat the value');

// path: a full path
for (const ok of ['/', '/home/me/repo', '/home/me/a b/c.md', '/tmp/../tmp'])
  assert.strictEqual(need.path(ok, 'path'), ok);
for (const bad of ['', 'relative/folder', './here', '../up', '~/repo', 'nul\0here', '/nul\0here'])
  assert.match(
    refusal(() => need.path(bad, 'root')),
    /^root /,
    JSON.stringify(bad),
  );
for (const bad of [undefined, null, 7, {}, ['/a']])
  assert.match(
    refusal(() => need.path(bad, 'root')),
    /^root must be a full path, not /,
  );
// the words the page and the smoke test read for a relative folder
assert.match(
  refusal(() => need.path('relative/folder', 'path')),
  /full path/,
);

// rel: a path from inside a folder, which the module that opens it keeps inside
for (const ok of ['Note.md', 'Folder/Note.md', 'prototypes/one-two', 'src/tweaks.json', '/leading.md'])
  assert.strictEqual(need.rel(ok, 'rel'), ok);
for (const bad of ['', 'a\0b'])
  assert.match(
    refusal(() => need.rel(bad, 'rel')),
    /^rel /,
    JSON.stringify(bad),
  );
for (const bad of [undefined, null, 1, []])
  assert.match(
    refusal(() => need.rel(bad, 'rel')),
    /^rel must be text/,
  );

// strings: a list of text, an empty one too
assert.deepStrictEqual(need.strings([], 'allow'), []);
assert.deepStrictEqual(need.strings([''], 'allow'), ['']);
assert.deepStrictEqual(need.strings(['a', 'b/c'], 'allow'), ['a', 'b/c']);
for (const bad of [undefined, null, 'a', {}, 5])
  assert.match(
    refusal(() => need.strings(bad, 'allow')),
    /^allow must be a list of text, not /,
  );
for (const bad of [['a', 1], [undefined], [null], [['a']], [{}]])
  assert.match(
    refusal(() => need.strings(bad, 'allow')),
    /^allow must be a list of text, but one item is /,
    JSON.stringify(bad),
  );

console.log('ok');

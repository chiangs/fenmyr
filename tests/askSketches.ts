// What the host keeps of the sketch pictures the window sends with a question, with no app: at most 3, each a real PNG
// within the picture size limit, found by its bytes and not its name, and one that is wrong is left out without a word
// and without a throw, since the app drew it and not the person. They are written beside the person's files, numbered on
// from them.
import assert from 'node:assert';
import fs from 'node:fs';
import { parseFiles, parseSketches, writeFiles } from '../src/host/askFiles.ts';
import { FILE_KINDS, MAX_CHAT_SKETCHES } from '../src/shared/askFiles.ts';

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const asData = (bytes: number[] | Buffer, type = 'image/png') =>
  `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
const png = (name: string, extra = 8) => ({ name, data: asData([...PNG_HEAD, ...new Array(extra).fill(7)]) });
const names = (list: unknown) => parseSketches(list).map(s => s.name);

assert.strictEqual(MAX_CHAT_SKETCHES, 3, 'a question goes with three sketches at most');
assert.deepStrictEqual(
  names([1, 2, 3, 4, 5].map(n => png(`sketch s${n}.png`))),
  ['sketch s1.png', 'sketch s2.png', 'sketch s3.png'],
  'five good pictures keep the first three',
);
assert.deepStrictEqual(
  names([
    png('sketch a.png'),
    { name: 'sketch b.png', data: asData([0xff, 0xd8, 0xff, 0xe0, 0, 0], 'image/jpeg') },
    png('sketch c.png'),
  ]),
  ['sketch a.png', 'sketch c.png'],
  'a JPEG is not a PNG, so it is left out and the next one takes its place',
);
assert.deepStrictEqual(
  names([{ name: 'sketch a.png', data: asData(Buffer.from('not a picture at all')) }, png('sketch b.png')]),
  ['sketch b.png'],
  'a file that only says it is a PNG is left out, since the bytes are what count',
);
assert.deepStrictEqual(
  names([{ name: 'sketch a.txt', data: asData(Buffer.from('plain words'), 'text/plain') }, png('sketch b.png')]),
  ['sketch b.png'],
  'and a text file is no sketch',
);

const MAX = FILE_KINDS.picture.maxBytes;
const fits = png('sketch fits.png', MAX - PNG_HEAD.length),
  over = png('sketch over.png', MAX - PNG_HEAD.length + 1);
assert.deepStrictEqual(
  names([over, fits]),
  ['sketch fits.png'],
  'one a byte past the limit is left out, one at it is kept',
);
assert.deepStrictEqual(
  names([{ name: 'sketch huge.png', data: `data:image/png;base64,${'A'.repeat(MAX * 2)}` }, png('sketch b.png')]),
  ['sketch b.png'],
  'and one far past it is left out before it is decoded',
);
assert.deepStrictEqual(
  names([png('sketch a.png'), png('sketch b.png'), png('sketch c.png'), over, png('sketch d.png')]),
  ['sketch a.png', 'sketch b.png', 'sketch c.png'],
  'three are kept first, so a bad one after them is never looked at',
);

for (const nothing of [
  undefined,
  null,
  'sketch',
  7,
  {},
  [],
  [null, 5, 'x', {}, { name: 3, data: 4 }, { name: 'a.png' }, { data: 'x' }],
])
  assert.deepStrictEqual(parseSketches(nothing), [], `${JSON.stringify(nothing)} is no sketches, and not an error`);

// beside the person's files, which the same call reads and which are numbered first
const added = parseFiles([png('dot.png')]),
  written = writeFiles([...added, ...parseSketches([png('sketch Login.png')])]);
try {
  assert.deepStrictEqual(
    written.files.map(f => [f.name, f.kind, f.path.endsWith('.png')]),
    [
      ['dot.png', 'picture', true],
      ['sketch Login.png', 'picture', true],
    ],
    'the sketch is written after the file, as a picture',
  );
  assert.deepStrictEqual(
    [...fs.readFileSync(written.files[1]?.path ?? '').subarray(0, 8)],
    PNG_HEAD,
    'with the bytes it was sent',
  );
} finally {
  fs.rmSync(written.dir, { recursive: true, force: true });
}
console.log('ASK SKETCHES OK');

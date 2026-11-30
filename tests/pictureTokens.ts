// What a picture costs in tokens follows its size, as the vision docs ("How Claude resizes and pads images") work it
// out: a picture too big is shrunk to the model's limits, then each 28 px square costs one. No app runs here. The sizes
// and costs are the docs' own tables, for the high-resolution tier current models use and for the standard tier that
// the docs' code takes by default.
import assert from 'node:assert';
import { PICTURE_TOKENS, pictureTokens, resizedSize } from '../src/shared/contextFit.ts';

const high: [number, number, number][] = [
  [200, 200, 64],
  [1000, 1000, 1_296],
  [1092, 1092, 1_521],
  [1920, 1080, 2_691],
  [2000, 1500, 3_888],
  [3840, 2160, 4_784],
];
for (const [w, h, tokens] of high) assert.strictEqual(pictureTokens(w, h), tokens, `${w} by ${h} costs ${tokens}`);

assert.strictEqual(pictureTokens(210, 80), 24, 'a sketched button costs 24, not the most a picture can');
assert.strictEqual(pictureTokens(400, 700), 375, 'a sketched phone screen');
assert.strictEqual(pictureTokens(1_200, 800), 1_247, 'a big page doodle');
// shrunk to its limits, a picture far bigger than them costs no more than the most a picture can
assert(pictureTokens(8_000, 6_000) <= PICTURE_TOKENS, 'a wide one');
assert.strictEqual(pictureTokens(6_000, 8_000), pictureTokens(8_000, 6_000), 'and a tall one the same');

// the standard tier, which the docs' code takes by default
assert.deepStrictEqual(resizedSize(1_920, 1_080), [1_456, 819], 'a wide picture is shrunk to the standard tier');
assert.deepStrictEqual(resizedSize(1_075, 1_520), [924, 1_307], 'a tall one too, with its sides kept in step');
assert.deepStrictEqual(resizedSize(400, 152), [400, 152], 'a small one stays as it is');

console.log('PICTURE TOKENS OK');

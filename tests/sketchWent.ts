// Which screens out of view a build says went as a sketch, with no app: only one whose sketch is among the pictures the
// builder is given. One with nothing drawn on it, one whose sketch was too big to send, and one whose sketch was left out
// to fit are screens out of view and no more.
import assert from 'node:assert';
import { fitBuild, type Sent } from '../src/host/buildFit.ts';
import { BOARD_SHARE, PICTURE_TOKENS } from '../src/shared/contextFit.ts';

// a picture whose bytes don't say its size, which costs the most a picture can
const sketch = (id: string) => ({ id, name: `sketch on ${id}`, data: 'data:image/png;base64,AAAA' });
const sent: Sent = {
  request: 'Build it',
  purpose: '',
  device: '',
  errors: '',
  design: '',
  myra: '',
  guides: { rules: { text: '', ignoreRepo: false }, design: { text: '', ignoreRepo: false } },
  vibe: false,
  cards: [],
  pictures: [],
  unseen: [],
  tooBig: [],
  over: [],
};
// a window whose share for the board holds the request and this many pictures
const roomFor = (pictures: number) => Math.ceil((pictures * PICTURE_TOKENS + 100) / BOARD_SHARE);

const all = fitBuild({ ...sent, unseen: ['a', 'bare', 'big'], tooBig: ['big'], pictures: [sketch('a')] }, roomFor(3));
assert.deepStrictEqual(all.use.unseen, ['a', 'bare', 'big'], 'every screen out of view is kept');
assert.deepStrictEqual(all.use.sketched, ['a'], 'and only the one whose sketch was sent went as one');

const tight = fitBuild({ ...sent, unseen: ['a', 'b'], pictures: [sketch('a'), sketch('b')] }, roomFor(1));
assert.deepStrictEqual(
  [tight.pictures.map(p => p.id), tight.use.pictures, tight.use.sketched],
  [['a'], ['b'], ['a']],
  'a sketch left out to fit did not go',
);

const seen = fitBuild({ ...sent, pictures: [sketch('c')] }, roomFor(3));
assert.deepStrictEqual(seen.use.sketched, [], 'a picture of a screen in view is no sketch');
console.log('SKETCH WENT OK');

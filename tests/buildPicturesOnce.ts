// A build sends each picture once, as a file, and not again as base64 text among the cards: a board of 2 notes and 6
// ordinary images (20 to 400 KB each) fits a build whole, and no card in the list carries a data: URL or a stroke's points.
import assert from 'node:assert';
import { fitBuild, type Sent } from '../src/host/buildFit.ts';
import type { Card } from '../src/shared/model.ts';
import { brief, screensOf, wiresOf } from '../src/web/proto/brief.ts';
import { idOf, sendList } from '../src/web/proto/sketchSend.ts';

const note = (i: number): Card => ({ id: `n${i}`, type: 'note', x: 0, y: 0, w: 200, h: 100, body: `Note ${i}` });
const image = (i: number, kb: number): Card => ({
  id: `i${i}`,
  type: 'image',
  x: 0,
  y: 0,
  w: 200,
  h: 100,
  src: `data:image/png;base64,${'A'.repeat(kb * 1024)}`,
});
const drawing: Card = {
  id: 'd1',
  type: 'drawing',
  x: 0,
  y: 0,
  w: 100,
  h: 100,
  pts: Array.from({ length: 5_000 }, (_, i): [number, number, number] => [i, i, i]),
  ow: 100,
  oh: 100,
};
const cards: Card[] = [note(1), note(2), ...[20, 60, 120, 200, 300, 400].map((kb, i) => image(i, kb)), drawing];
const items = sendList(cards, cards),
  screens = screensOf(cards),
  wires = wiresOf(items, []);
const listed = items.map(c => ({ id: idOf(c), text: JSON.stringify(brief(c, screens, wires)) }));

for (const c of listed) {
  assert(!c.text.includes('data:'), `${c.id} carries no data: URL`);
  assert(!c.text.includes('"pts"'), `${c.id} carries no drawing points`);
}
assert(listed.find(c => c.id === 'n1')?.text.includes('Note 1'), 'a note keeps its words');
assert.strictEqual(
  listed.find(c => c.id === 'd1')?.text,
  '{"id":"d1","type":"sketch","strokes":1}',
  'a stroke is a sketch',
);

const blank: Sent = {
  request: '',
  purpose: '',
  device: '',
  errors: '',
  design: '',
  myra: '',
  guides: { rules: { text: '', ignoreRepo: false }, design: { text: '', ignoreRepo: false } },
  vibe: false,
  cards: listed,
  pictures: cards
    .filter(c => c.type === 'image')
    .map(c => ({ id: c.id, name: `${c.id}.png`, data: 'data:image/png;base64,AAAA' })),
  unseen: [],
  tooBig: [],
  over: [],
};
const fitted = fitBuild(blank, 200_000);
assert.deepStrictEqual(fitted.use.left, [], 'nothing is left out');
assert.strictEqual(fitted.pictures.length, 6, 'all six pictures go');
console.log('ok');

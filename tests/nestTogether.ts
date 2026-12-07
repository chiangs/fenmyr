// Two boards dropped into one other board at once both land there, whether it is closed or open: each change waits for
// the one before it, so neither is read before the other is written. Before the queue the closed one kept only the
// card of whichever save came last.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const l = await launch({
  boards: [
    board('open', { v: BOARD_FORMAT, cards: [card('n', 'note', { x: 0, y: 0, w: 220, h: 140, r: 0 })] }),
    ...['shut', 'k1', 'k2', 'k3', 'k4'].map(id => board(id, { v: BOARD_FORMAT })),
  ],
  open: 'open',
});
const { page } = l;

const fileOf = (id: string) => JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8'));
const canvasesIn = (id: string): unknown[] =>
  fileOf(id)
    .cards.filter((c: { type: string }) => c.type === 'canvas')
    .map((c: { board: string }) => c.board)
    .sort();
const nestTogether = (ids: string[], into: string) =>
  page.evaluate(({ ids, into }) => Promise.all(ids.map(id => window.__fenmyr.nestBoard(id, into))), { ids, into });
const drawnCards = () => page.evaluate(() => document.querySelectorAll('#cards .card').length);

try {
  assert.deepStrictEqual(await nestTogether(['k1', 'k2'], 'shut'), [true, true]);
  assert.deepStrictEqual(canvasesIn('shut'), ['k1', 'k2'], 'both boards dropped into a closed board are on it');
  assert.deepStrictEqual([fileOf('k1').parent, fileOf('k2').parent], ['shut', 'shut'], 'and both know where they are');

  assert.deepStrictEqual(await nestTogether(['k3', 'k4'], 'open'), [true, true]);
  await still(page);
  assert.strictEqual(await drawnCards(), 3, 'the note and both boards dropped into the open board are drawn on it');
  assert.deepStrictEqual(canvasesIn('open'), ['k3', 'k4'], 'and saved with it');
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('NEST TOGETHER OK');
} finally {
  await l.close();
}

// Opening another board leaves nothing of the board left behind (resetForBoard, src/web/library/resetForBoard.ts). With a
// wire selected, a video and a voice memo playing, the board opened has no wire selected, both players are stopped and
// their entries gone, and an undo brings none of the left board's cards into it: not one pressed as the board opens,
// before its first undo step is taken, nor one pressed once it has settled. The clip is a 30 s silent webm in fixtures.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { launch, ROOT } from './support/launch.ts';
import { quiet } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const CLIP = 'resetclip.webm';
const src = `fenmyrmedia://media/${CLIP}`;
const note = (id: string, x: number, y: number) =>
  card(id, 'note', { x, y, w: 220, h: 140, r: 0, color: 'butter', name: `Zq${id}`, text: 'words' });
const boards = [
  board('ba', {
    v: BOARD_FORMAT,
    name: 'Left board',
    view: { x: 0, y: 0, z: 1 },
    cards: [
      note('a1', 300, 100),
      note('a2', 640, 100),
      card('v1', 'video', { x: 300, y: 320, w: 280, h: 200, r: 0, title: 'Zqv1', src, dur: 30 }),
      card('m1', 'voiceMemo', { x: 640, y: 320, w: 290, h: 150, r: 0, title: 'Zqm1', src, dur: 30 }),
    ],
    wires: [{ id: 'w1', a: 'a1', b: 'a2' }],
  }),
  board('bb', { v: BOARD_FORMAT, name: 'Opened board', view: { x: 0, y: 0, z: 1 }, cards: [note('b1', 300, 100)] }),
];

const l = await launch({ boards, open: 'bb' });
const { page } = l;
const c = checks();
fs.copyFileSync(path.join(ROOT, 'tests/fixtures/clip.webm'), path.join(l.data, 'fenmyr', 'media', CLIP));
const fileCards = (id: string): string[] =>
  JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8')).cards.map(
    (k: { id: string }) => k.id,
  );

try {
  await page.evaluate(() => window.__fenmyr.openBoard('ba'));
  await page.waitForSelector('#cards [data-id="v1"] video.vd-v');
  await quiet(page);
  await page.evaluate(() => window.__fenmyr.selectWire('w1'));
  await page.locator('#cards [data-id="v1"] .vd-play').click();
  await page.locator('#cards [data-id="m1"] .memo-play').click();
  await page.waitForFunction(() =>
    [...window.__fenmyr.videoPlayers(), ...window.__fenmyr.memoPlayers()].every(([, p]) => p.currentTime > 0),
  );
  const before = await page.evaluate(() => ({
    wire: window.__fenmyr.selWire,
    playing: [...window.__fenmyr.videoPlayers(), ...window.__fenmyr.memoPlayers()]
      .filter(([, p]) => !p.paused)
      .map(([id]) => id),
  }));
  assert.deepEqual(before, { wire: 'w1', playing: ['v1', 'm1'] }, 'the left board is set up as the test needs');

  // Ctrl+Z lands in the same task as the switch, as a key pressed while a big board draws does
  const after = await page.evaluate(async () => {
    const left = [...window.__fenmyr.videoPlayers(), ...window.__fenmyr.memoPlayers()];
    await window.__fenmyr.openBoard('bb');
    const seen = {
      board: window.__fenmyr.curBoard()?.id,
      wire: window.__fenmyr.selWire,
      playing: left.filter(([, p]) => !p.paused).map(([id]) => id),
      players: [...window.__fenmyr.videoPlayers(), ...window.__fenmyr.memoPlayers()].map(([id]) => id),
    };
    dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    return { ...seen, cards: window.__fenmyr.curBoard()?.cards.map(k => k.id) };
  });
  assert.equal(after.board, 'bb');

  await c.check('no wire stays selected', () => assert.equal(after.wire, null));
  await c.check('the left board’s video and voice memo stop', () => assert.deepEqual(after.playing, []));
  await c.check('their players are forgotten', () => assert.deepEqual(after.players, []));
  await c.check('an undo as the board opens brings back none of the left board', () =>
    assert.deepEqual(after.cards, ['b1']),
  );
  await quiet(page);
  await c.check('the opened board’s file holds only its own cards', () => assert.deepEqual(fileCards('bb'), ['b1']));
  await c.check('an undo once it has settled brings back none of the left board', async () => {
    await page.keyboard.press('Control+z');
    await quiet(page);
    assert.deepEqual(await page.evaluate(() => window.__fenmyr.curBoard()?.cards.map(k => k.id)), ['b1']);
    assert.deepEqual(fileCards('bb'), ['b1']);
  });
  c.done();
} finally {
  await l.close();
}

// Where Look it up stops short (#699 part 3b). A song already looked up is not offered, and when every one is, her reading
// has no offer under it. A lookup that finds nothing says so in one line, leaves the reading that waits as it is and asks
// her nothing more, and its card counts as looked up, so it isn't offered again. When another board opens meanwhile, or a
// correction replaces the reading, nothing is stored and nothing is read again. A button of an earlier reading says that
// reading was replaced and asks for nothing, and so does one pressed after its songs left the board.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { launch } from './support/launch.ts';
import { ALBUM, FISHES, FOUND, lookupKit, NO_SPOTIFY, reading, song, TRACK } from './support/lookupKit.ts';
import { freshRepo } from './support/prototype.ts';

const { repo } = freshRepo('fenmyr-vibe-lookup-edges-');
const l = await launch({ claude: true, flags: NO_SPOTIFY });
const k = lookupKit(l.page);
const colour = { id: 'c', type: 'colour' as const, x: 0, y: 0, w: 120, h: 150, hex: '#f0b04a', name: 'cloudberry' };
const fishes = (more = {}) => song('t1', 150, { ...FISHES, seconds: 318, ...more });
const rainbows = () => song('a1', 500, { url: ALBUM, title: 'In Rainbows', by: 'Radiohead' });
const board = (id: string, name: string) => ({
  id,
  name,
  prototype: true,
  cards: [colour, fishes(), rainbows()],
});
const NOT_FOUND = 'I didn’t find anything to add to those cards, so the reading stays as it is.';
const RAINBOWS =
  'I can look up In Rainbows on MusicBrainz and Wikipedia for its genres, mood tags and background. Nothing from your board goes out except its Spotify link, to MusicBrainz.';
const details = async (id: string) =>
  Object.keys((await k.cardOf(id)) ?? {})
    .filter(key => ['genres', 'moodTags', 'about', 'aboutUrl', 'lookedUp'].includes(key))
    .sort();

try {
  await k.setup(repo, [
    {
      id: 'b1',
      name: 'Half done',
      prototype: true,
      cards: [colour, fishes({ lookedUp: true, genres: ['art rock'] }), rainbows()],
    },
    board('b2', 'Switch'),
    board('b3', 'Replaced'),
    board('b4', 'Gone'),
    board('b5', 'Earlier'),
  ]);
  execFileSync('git', ['-C', repo, 'add', '-A']);
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', 'commit', '-qm', 'start']);

  // 1. a song already looked up isn't offered, and a lookup that finds nothing leaves the reading as it is
  await k.queue(reading('Calm'));
  const mark1 = await k.typed('/vibe landing page');
  const said1 = await k.heard(mark1, 'I can look up');
  assert.strictEqual(said1.at(-1)?.text, RAINBOWS, 'only the album that was not looked up is named');
  const asks = (await k.sent()).length;
  await k.press('Look it up');
  await k.heard(mark1, NOT_FOUND);
  assert.deepStrictEqual(
    (await k.looked()).map(x => x.url),
    [ALBUM],
    'only it was looked up, once, and the song that was is not asked for again',
  );
  assert.strictEqual((await k.sent()).length, asks, 'she is asked nothing more: the reading stays as it is');
  assert.strictEqual(await k.buttons('Build it'), 1, 'and it still waits behind Build it');
  assert.deepStrictEqual(await details('a1'), ['lookedUp'], 'the album counts as looked up, with nothing else on it');
  assert.deepStrictEqual(await details('t1'), ['genres', 'lookedUp'], 'and the song is as it was');
  assert.strictEqual((await k.meLines()).length, 1, 'no line of the person’s');
  // with every card looked up there is nothing to offer, on that reading or the next
  await k.queue(reading('Warm'));
  const mark2 = await k.typed('warmer, please');
  const said2 = await k.heard(mark2, 'Mood: Warm');
  assert.strictEqual(said2.length, 2, 'her line and her reading: no offer under it');
  await k.queue(reading('Bright'));
  const mark3 = await k.typed('/vibe sleep tracker');
  const said3 = await k.heard(mark3, 'Mood: Bright');
  assert.strictEqual(said3.length, 2, 'a new /vibe has none either, even though nothing was found for the album');
  assert.strictEqual((await k.looked()).length, 1, 'and nothing more was looked up');

  // 2. another board opens while a lookup runs: nothing is stored and nothing is read again
  await k.goTo('b2');
  await k.answer(TRACK, FOUND);
  await k.queue(reading('Calm'));
  const mark4 = await k.typed('/vibe landing page');
  await k.heard(mark4, 'I can look up');
  const before = (await k.sent()).length;
  await k.hold();
  await k.press('Look it up');
  await k.heard(mark4, 'Looking');
  await k.goTo('b1');
  await k.release();
  await k.answered(3);
  assert.strictEqual((await k.sent()).length, before, 'she is asked nothing');
  assert.deepStrictEqual(
    (await k.stored('b2')).flatMap(c => Object.keys(c).filter(key => ['genres', 'lookedUp'].includes(key))),
    [],
    'and nothing is written on the board it was asked on',
  );
  await k.goTo('b2');
  assert.deepStrictEqual(
    [await details('t1'), await details('a1')],
    [[], []],
    'which has none of it when it is opened again',
  );

  // 3. a correction replaces the reading while a lookup runs: the same
  await k.goTo('b3');
  await k.queue(reading('Calm'));
  const mark5 = await k.typed('/vibe landing page');
  await k.heard(mark5, 'I can look up');
  await k.hold();
  await k.press('Look it up');
  await k.heard(mark5, 'Looking');
  await k.queue(reading('Warm'));
  const mark6 = await k.typed('warmer, please');
  await k.heard(mark6, 'Mood: Warm');
  const asked = (await k.sent()).length;
  await k.release();
  await k.answered(5);
  assert.strictEqual((await k.sent()).length, asked, 'she is asked nothing more');
  assert.deepStrictEqual([await details('t1'), await details('a1')], [[], []], 'the cards are as they were');

  // 4. a button of an earlier reading says it was replaced, and asks for nothing
  await k.goTo('b5');
  await k.queue(reading('Calm'));
  const mark7 = await k.typed('/vibe landing page');
  await k.heard(mark7, 'I can look up');
  await k.queue(reading('Warm'));
  const mark8 = await k.typed('warmer, please');
  await k.heard(mark8, 'Mood: Warm');
  const calls = (await k.looked()).length;
  await k.press('Look it up', 0);
  await k.heard(mark8, 'That reading was replaced by the one below.');
  assert.strictEqual((await k.looked()).length, calls, 'nothing is looked up');
  assert.deepStrictEqual(await details('t1'), [], 'nor stored');

  // 5. the songs left the board before the button was pressed: there is nothing to look up
  await k.goTo('b4');
  await k.queue(reading('Calm'));
  const mark9 = await k.typed('/vibe landing page');
  await k.heard(mark9, 'I can look up');
  await l.page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    b.cards = b.cards.filter(c => c.type !== 'spotify');
    window.__fenmyr.renderAll();
  });
  const done = (await k.looked()).length;
  await k.press('Look it up');
  const gone = await k.heard(mark9, NOT_FOUND);
  assert.strictEqual((await k.looked()).length, done, 'nothing is looked up');
  assert(!gone.some(m => m.text.startsWith('Looking')), 'and she does not say she is looking');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeLookupEdges: ok');
} finally {
  await l.close();
}

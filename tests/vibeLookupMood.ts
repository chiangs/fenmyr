// Look it up on a board that isn't a prototype (#699 part 3b). Her reading comes with the card that offers a new prototype
// board, and her line with Look it up and Not now under it. After Look it up the board is read again and the new reading comes
// with a new card, the first no longer offering Start and build. Start and build copies the looked-up song with what was
// found and that it was looked up, the builder is sent them, and a /vibe on that board offers no lookup for it. The lyrics
// the lookup returned go with the one ask that reads the board again, and are in no card, no chat line, no later ask and no
// file.
import assert from 'node:assert';
import { buildStandIn } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';
import {
  ALBUM,
  FISHES,
  FOUND,
  LYRIC,
  lookupKit,
  NO_SPOTIFY,
  NOTHING,
  reading,
  song,
  TRACK,
} from './support/lookupKit.ts';
import { freshRepo } from './support/prototype.ts';

const { repo } = freshRepo('fenmyr-vibe-lookup-mood-');
const l = await launch({ claude: true, flags: NO_SPOTIFY });
const standIn = buildStandIn(l);
const k = lookupKit(l.page);
const { page } = l;
const hers = (name: string) => ({ name, stack: 'react', device: 'desktop', from: [], build: 'something else' });
// each of her lines in the open chat with the offer cards under it and every button
const chat = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#mcList .mc-msg.myra:not(.typing)')].map(m => ({
      text: m.firstChild?.textContent ?? '',
      heads: [...m.querySelectorAll('.m-summary.offer b')].map(b => b.textContent ?? ''),
      buttons: [...m.querySelectorAll('.m-acts button')].map(b => b.textContent ?? ''),
    })),
  );
const OFFER =
  'I can look up Weird Fishes / Arpeggi and In Rainbows on MusicBrainz and Wikipedia for their genres, mood tags and background, and read the lyrics of Weird Fishes / Arpeggi on LRCLIB for their themes. Nothing from your board goes out except their Spotify links, to MusicBrainz, and the song’s title, artist, album and length, to LRCLIB. The lyrics come to me for this one reading and aren’t kept.';

try {
  await k.setup(repo, [
    {
      id: 'mood',
      name: 'Mood',
      prototype: false,
      cards: [
        { id: 'c', type: 'colour', x: 0, y: 0, w: 120, h: 150, hex: '#f0b04a', name: 'cloudberry' },
        song('t1', 150, { ...FISHES, seconds: 318 }),
        song('a1', 500, { url: ALBUM, title: 'In Rainbows', by: 'Radiohead' }),
      ],
    },
  ]);
  await k.openChat();

  // 1. her reading comes with the offer card, and her line with the lookup under it
  await k.queue(reading('Calm', hers('Calm landing')));
  const mark = await k.typed('/vibe landing page');
  await k.heard(mark, 'I can look up');
  const first = await chat();
  const [, one, offer] = first.slice(-3);
  assert.deepStrictEqual(one?.heads, ['New prototype board: Calm landing'], 'the reading has the card for a new board');
  assert.deepStrictEqual(one?.buttons, ['Start and build', 'Not now']);
  assert.strictEqual(offer?.text, OFFER, 'and under it her offer to look the songs up');
  assert.deepStrictEqual(offer?.buttons, ['Look it up', 'Not now']);
  assert.deepStrictEqual(offer?.heads, [], 'which is a line of her own, with no card');
  assert.deepStrictEqual(await k.looked(), [], 'nothing is looked up yet');

  // 2. Look it up reads the board again, and the new reading comes with a new card
  await k.answer(TRACK, FOUND);
  await k.answer(ALBUM, { ...NOTHING, genres: ['rock'] });
  await k.queue(reading('Warm', hers('Warm landing')));
  await k.press('Look it up');
  await k.heard(mark, 'Mood: Warm');
  assert.strictEqual((await k.looked()).length, 2, 'once for each song and album');
  const asks = await k.sent();
  assert.strictEqual(asks.length, 2, 'she was asked once more');
  assert.match(asks[1]?.prompt ?? '', /^Read the board again: what the lookup found on its songs/);
  assert.strictEqual(asks[1]?.vibe?.what, 'landing page', 'for the same words');
  assert(asks[1]?.vibe?.waiting.includes('Mood: Calm'), 'with the reading that waited');
  assert.deepStrictEqual(asks[1] && k.selected(asks[1]), ['c', 't1', 'a1'], 'and the same cards');
  assert.deepStrictEqual(await k.meLines(), ['/vibe landing page'], 'with no line of the person’s');
  const second = (await chat()).findLast(m => m.text.includes('Mood: Warm'));
  assert.deepStrictEqual(second?.heads, ['New prototype board: Warm landing'], 'the new reading has a new card');
  assert.deepStrictEqual(second?.buttons, ['Start and build', 'Not now']);
  assert.strictEqual(await k.buttons('Start and build'), 1, 'and the first no longer offers Start and build');
  assert.strictEqual(await k.buttons('Look it up'), 0, 'nor is the lookup offered again');

  // 3. Start and build copies the looked-up song with what was found, and the builder is sent it
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Warm</h1>;\n' }, reply: 'Built.' });
  await page.locator('#mcList .m-acts button', { hasText: 'Start and build' }).click();
  await page.waitForFunction(
    () =>
      window.__fenmyr.curBoard().kind === 'prototype' &&
      [...document.querySelectorAll('#mcList .m-summary li')].some(li =>
        (li.textContent ?? '').includes('Vibe build · design set aside'),
      ),
  );
  const copy = await page.evaluate(() => {
    const c = window.__fenmyr.curBoard().cards.find(c => c.type === 'spotify' && c.url?.includes('/track/'));
    return c && JSON.parse(JSON.stringify(c));
  });
  assert.notStrictEqual(copy?.id, 't1', 'a copy, with a new id');
  assert.deepStrictEqual(
    [copy?.genres, copy?.moodTags, copy?.about, copy?.aboutUrl, copy?.lookedUp],
    [FOUND.genres, FOUND.moodTags, FOUND.about, FOUND.aboutUrl, true],
    'with everything that was found, and that it was looked up',
  );
  const [build] = await k.built();
  assert(
    build?.cards.some(c => c.includes('"genres":["art rock","alternative rock"]') && c.includes('"lookedUp":true')),
    'the builder is sent the song with them',
  );
  assert(!JSON.stringify(build).includes(LYRIC), 'and no lyrics');

  // 4. a /vibe on that board doesn't offer the lookup again
  const mark2 = (await k.lines()).length;
  await k.queue(reading('Bright'));
  await k.typed('/vibe sleep tracker');
  const said = await k.heard(mark2, 'Mood: Bright');
  assert(
    said.some(m => m.acts.includes('Build it')),
    'her reading waits behind Build it',
  );
  assert(!said.some(m => m.acts.includes('Look it up')), 'with no offer to look anything up');
  assert.strictEqual((await k.looked()).length, 2, 'and nothing more was looked up');

  // 5. the lyrics are nowhere
  const everything = JSON.stringify([
    await k.stored('mood'),
    await k.chatText(),
    // the ask that reads the board again carries them, and no other does
    (await k.sent()).filter(s => !s.vibe?.lyrics),
    await k.built(),
    await page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()))),
  ]);
  assert(!everything.includes(LYRIC), 'the lyrics went nowhere');
  assert.strictEqual((await k.sent()).filter(s => s.vibe?.lyrics).length, 1, 'but into the one ask that reads them');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeLookupMood: ok');
} finally {
  await l.close();
}

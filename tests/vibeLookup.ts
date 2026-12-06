// Look it up on a prototype board (#699 part 3b). A /vibe that read songs not yet looked up has her reading behind Build it and,
// under it, her own line with Look it up and Not now that says what she'd look up and where. With no press nothing is asked
// of the web, through a correction and a build too. Look it up asks once for each song, album or artist with the card's
// own details (not for a playlist), and the cards hold what was found, never an empty part and never the lyrics, in one
// step that one Undo takes back. The board is then read again as a correction is, with the same words and cards and the
// reading that waited, the new reading replaces it, and no line of the person's goes with it. Not now asks nothing, and
// no correction of that reading offers again, but a new /vibe does. (tests/vibeLyrics.ts has what comes of the lyrics.)
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { isRecord } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';
import {
  ALBUM,
  FISHES,
  FOUND,
  LIST,
  LYRIC,
  lookupKit,
  NO_SPOTIFY,
  NOTHING,
  reading,
  song,
  TRACK,
} from './support/lookupKit.ts';
import { freshRepo } from './support/prototype.ts';

const { repo } = freshRepo('fenmyr-vibe-lookup-');
const l = await launch({ claude: true, flags: NO_SPOTIFY });
const standIn = buildStandIn(l);
const k = lookupKit(l.page);
const cards = () => [
  { id: 'c', type: 'colour' as const, x: 0, y: 0, w: 120, h: 150, hex: '#f0b04a', name: 'cloudberry' },
  song('t1', 150, { ...FISHES, seconds: 318 }),
  song('a1', 500, { url: ALBUM, title: 'In Rainbows', by: 'Radiohead', released: '2007-12-28' }),
  song('p1', 850, { url: LIST, title: 'Today’s Top Hits' }),
];
const OFFER =
  'I can look up Weird Fishes / Arpeggi and In Rainbows on MusicBrainz and Wikipedia for their genres, mood tags and background, and read the lyrics of Weird Fishes / Arpeggi on LRCLIB for their themes. Nothing from your board goes out except their Spotify links, to MusicBrainz, and the song’s title, artist, album and length, to LRCLIB. The lyrics come to me for this one reading and aren’t kept.';
const LOOKING = 'Looking up Weird Fishes / Arpeggi and In Rainbows…';
const lastReading = async () => (await k.lines()).findLast(m => m.acts.includes('Build it'));
const keys = (c: Record<string, unknown> | undefined) => Object.keys(c ?? {});
const DETAILS = ['genres', 'moodTags', 'about', 'aboutUrl', 'lookedUp'];

try {
  await k.setup(repo, [
    { id: 'quiet', name: 'Quiet', prototype: true, cards: cards() },
    { id: 'pb', name: 'Landing', prototype: true, cards: cards() },
  ]);
  execFileSync('git', ['-C', repo, 'add', '-A']);
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', 'commit', '-qm', 'start']);

  // 1. with no button, nothing is looked up: a reading, a correction and a build ask nothing of the web
  await k.queue(reading('Calm'));
  const mark0 = await k.typed('/vibe landing page');
  const said0 = await k.heard(mark0, 'I can look up');
  assert.deepStrictEqual(
    said0.map(m => m.acts),
    [[], ['Build it', 'Cancel'], ['Look it up', 'Not now']],
    'her line, her reading behind Build it, and under it her offer',
  );
  assert.strictEqual(said0[2]?.text, OFFER, 'it names the songs, not the playlist, says where, and what goes out');
  await k.queue(reading('Warm'));
  const mark1 = await k.typed('warmer, please');
  await k.heard(mark1, 'Mood: Warm');
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Warm</h1>;\n' }, reply: 'Built.' });
  await k.press('Build it', 1);
  await l.page.waitForFunction(() =>
    [...document.querySelectorAll('#mcList .m-summary li')].some(li =>
      (li.textContent ?? '').includes('Vibe build · design set aside'),
    ),
  );
  assert.strictEqual((await k.built()).length, 1, 'the build was made');
  assert.deepStrictEqual(await k.looked(), [], 'and no song was looked up: nothing is without the button');
  assert.strictEqual((await k.cardOf('t1'))?.lookedUp, undefined);

  // 2. Look it up on the board after it
  await k.goTo('pb');
  await k.answer(TRACK, FOUND);
  await k.answer(ALBUM, { ...NOTHING, genres: ['rock'] });
  await k.queue(reading('Calm'));
  const mark2 = await k.typed('/vibe landing page');
  const said2 = await k.heard(mark2, 'I can look up');
  const first = said2.find(m => m.acts.includes('Build it'));
  assert(first, 'her reading waits');
  assert.strictEqual(said2.at(-1)?.text, OFFER, 'with her offer under it');
  assert.deepStrictEqual(await k.looked(), [], 'nothing is looked up yet');
  const board2 = await k.sent();
  const marked = board2.length;
  assert(!JSON.stringify(board2.at(-1)).includes('genres'), 'and the first reading was sent no genres');

  await k.queue(reading('Warm'));
  await k.press('Look it up');
  await k.heard(mark2, LOOKING);
  await k.asked(marked + 1);
  const later = await k.heard(mark2, 'Mood: Warm');
  assert.deepStrictEqual(
    await k.looked(),
    [
      {
        url: TRACK,
        title: 'Weird Fishes / Arpeggi',
        by: 'Radiohead',
        album: 'In Rainbows',
        seconds: 318,
        lyrics: true,
      },
      { url: ALBUM, title: 'In Rainbows', by: 'Radiohead' },
    ],
    'one lookup for each, with the card’s own link, title, artist, album and length, none for the playlist, and the lyrics asked for only for the song',
  );
  const fishes = await k.cardOf('t1'),
    rainbows = await k.cardOf('a1'),
    top = await k.cardOf('p1');
  assert.deepStrictEqual(
    [fishes?.genres, fishes?.moodTags, fishes?.about, fishes?.aboutUrl, fishes?.lookedUp],
    [FOUND.genres, FOUND.moodTags, FOUND.about, FOUND.aboutUrl, true],
    'the song holds what was found, and that it was looked up',
  );
  assert.deepStrictEqual(
    keys(rainbows).filter(key => DETAILS.includes(key)),
    ['genres', 'lookedUp'],
    'an album with only genres holds those, and no part written empty',
  );
  assert.deepStrictEqual(
    keys(top).filter(key => DETAILS.includes(key)),
    [],
    'the playlist is as it was',
  );
  assert(!('lyrics' in (fishes ?? {})), 'no lyrics field');

  // read again as a correction is: the same words and cards, and the reading that waited, with no line from the person
  const asks = await k.sent();
  assert.strictEqual(asks.length, marked + 1, 'one ask more');
  const again = asks.at(-1);
  assert.match(again?.prompt ?? '', /^Read the board again: what the lookup found on its songs/);
  assert.deepStrictEqual(
    again?.vibe,
    { what: 'landing page', waiting: first.text, lyrics: [{ card: 't1', name: FISHES.title, lyrics: FOUND.lyrics }] },
    'what, the waiting reading, and the song’s lyrics, which the album has none of',
  );
  assert.strictEqual(again?.confirmed, false, 'it is no go-ahead to spend credits');
  const before = board2.at(-1);
  assert.deepStrictEqual(again && k.selected(again), before && k.selected(before), 'about the same cards');
  assert.deepStrictEqual(await k.meLines(), ['/vibe landing page'], 'no line of theirs, only the one they typed');
  const sentCard = (s: { board: string } | undefined, id: string) => {
    const b: unknown = JSON.parse(s?.board ?? 'null');
    return (isRecord(b) && Array.isArray(b.cards) ? b.cards : []).find(c => isRecord(c) && c.id === id);
  };
  assert.deepStrictEqual(
    [sentCard(again, 't1')?.genres, sentCard(again, 't1')?.moodTags, sentCard(again, 't1')?.about],
    [FOUND.genres, FOUND.moodTags, FOUND.about],
    'the board she is sent holds what was found on the song',
  );
  assert.deepStrictEqual(
    [sentCard(again, 't1')?.aboutUrl, sentCard(again, 't1')?.lookedUp, sentCard(again, 'a1')?.about],
    [undefined, undefined, undefined],
    'but not its page’s address, that it was looked up, or a part that wasn’t found',
  );
  const text = await k.chatText();
  assert(!text.includes('what the lookup found'), 'and her words for the re-read are nowhere in the chat');
  const second = await lastReading();
  assert.match(second?.text ?? '', /Mood: Warm/, 'the new reading is the one that waits');
  assert.match(
    second?.text ?? '',
    /I can't hear songs, so Weird Fishes \/ Arpeggi gave me its title, artist, album, year, genres, mood tags and background\./,
    'and says what the song gave her',
  );
  assert.strictEqual(
    later.filter(m => m.acts.includes('Look it up')).length,
    0,
    'nothing more is offered: both are looked up',
  );
  await k.press('Build it', 0);
  await k.heard((await k.lines()).length - 1, 'That reading was replaced by the one below.');
  assert.strictEqual((await k.built()).length, 1, 'the first reading’s Build it starts nothing');

  // 3. the lyrics are in no card, no chat line, no ask and no file
  const everything = JSON.stringify([
    await k.cardOf('t1'),
    await k.stored('pb'),
    await k.chatText(),
    // the ask that reads the board again carries them, and no other does
    (await k.sent()).filter(s => !s.vibe?.lyrics),
    await k.built(),
  ]);
  assert(!everything.includes(LYRIC), 'the lyrics went nowhere');
  const onDisk = (await k.stored('pb')).find(c => c.id === 't1');
  assert.deepStrictEqual(
    [Reflect.get(onDisk ?? {}, 'genres'), Reflect.get(onDisk ?? {}, 'lookedUp')],
    [FOUND.genres, true],
    'what was found is written with the board',
  );

  // 4. one Undo takes it all back
  await k.undo();
  for (const id of ['t1', 'a1'])
    assert.deepStrictEqual(
      keys(await k.cardOf(id)).filter(key => DETAILS.includes(key)),
      [],
      `one Undo takes everything off ${id}`,
    );

  // 5. Not now asks nothing, a correction doesn't offer again, and a new /vibe does
  await k.queue(reading('Bold'));
  const mark3 = await k.typed('/vibe weather app');
  await k.heard(mark3, 'I can look up');
  await k.press('Not now');
  await k.queue(reading('Bolder'));
  const mark4 = await k.typed('bolder, please');
  await k.heard(mark4, 'Mood: Bolder');
  assert.strictEqual(await k.buttons('Look it up'), 0, 'a correction of that reading is not offered again');
  assert.strictEqual((await k.looked()).length, 2, 'and no more was looked up');
  await k.queue(reading('Bright'));
  const mark5 = await k.typed('/vibe sleep tracker');
  await k.heard(mark5, 'I can look up');
  assert.strictEqual(await k.buttons('Look it up'), 1, 'a new /vibe offers again');
  assert.strictEqual((await k.looked()).length, 2, 'and still no more was looked up');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeLookup: ok');
} finally {
  await l.close();
}

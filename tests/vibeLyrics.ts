// What comes of a song's lyrics after Look it up (#699 part 4). They go to Myra with the one ask that reads the board again,
// for the songs that have them, and a correction after it is sent none. A stubbed reading that quotes a lyric line arrives
// with that sentence gone from her line, the reading that waits behind Build it, the chat, the build and the song's lyric
// themes, which are written on its card, and only for a song that was sent lyrics. Nothing the app keeps (the board file, the
// chat, the build's record and what the builder is sent) holds a line of the lyrics, and neither does an ask sent after the
// re-read. Her words for a song name LRCLIB, and for an album they don't. The lyrics are invented.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { buildStandIn } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';
import { ALBUM, FISHES, FOUND, lookupKit, NO_SPOTIFY, NOTHING, reading, song, TRACK } from './support/lookupKit.ts';
import { freshRepo } from './support/prototype.ts';

const { repo } = freshRepo('fenmyr-vibe-lyrics-');
const l = await launch({ claude: true, flags: NO_SPOTIFY });
const standIn = buildStandIn(l);
const k = lookupKit(l.page);
const { page } = l;
const colour = { id: 'c', type: 'colour' as const, x: 0, y: 0, w: 120, h: 150, hex: '#f0b04a', name: 'cloudberry' };
const fishes = () => song('t1', 150, { ...FISHES, seconds: 318 });
const rainbows = () => song('a1', 500, { url: ALBUM, title: 'In Rainbows', by: 'Radiohead' });
// every line of the lyrics, which no stored field may hold
const LINES = FOUND.lyrics.split('\n');
const quoted = (text: string) => LINES.some(line => text.toLowerCase().includes(line.toLowerCase()));
const THEMES = 'Drifting, tender and a little afraid. Leaving a town at dusk.';
const SAY = 'Here is how it feels now. Warm.';
// a reply that quotes the song in her line, in parts of her reading, in the song's themes and in a card she adds, and gives
// themes for a card that was sent no lyrics
const quoting = {
  say: 'Here is how it feels now. She sings an invented first line, I could hear it. Warm.',
  vibe: {
    mood: 'Warm and drifting. The chorus is “AN INVENTED SECOND LINE!” over and over. Leaving at dusk.',
    palette: [{ role: 'background', hex: '#ffffff', from: 'the song, which says an invented first line' }],
    imagery: 'Boats on dark water.',
    voice: 'Hushed. An invented first line would be too much.',
    lyricThemes: [
      { card: 't1', themes: `${THEMES} She sings an invented second line.` },
      { card: 'a1', themes: 'Never sent any lyrics.' },
    ],
  },
  // a card she adds is written on the board, so it is cleaned too
  add: [{ type: 'note', x: 700, y: 200, body: 'Keep the boats. She sings an invented second line, I think. Dusk.' }],
};
const OFFER =
  'I can look up Weird Fishes / Arpeggi and In Rainbows on MusicBrainz and Wikipedia for their genres, mood tags and background, and read the lyrics of Weird Fishes / Arpeggi on LRCLIB for their themes. Nothing from your board goes out except their Spotify links, to MusicBrainz, and the song’s title, artist, album and length, to LRCLIB. The lyrics come to me for this one reading and aren’t kept.';
const ALBUM_ONLY =
  'I can look up In Rainbows on MusicBrainz and Wikipedia for its genres, mood tags and background. Nothing from your board goes out except its Spotify link, to MusicBrainz.';
const lastReading = async () => (await k.lines()).findLast(m => m.acts.includes('Build it'));
// the board as it is written to disk, chat and all, once what was changed is written
async function onDisk(id: string) {
  await k.stored(id);
  return page.evaluate(async id => JSON.stringify(await window.Fenmyr.load(id)), id);
}
const recorded = () =>
  page.evaluate(() =>
    (window.__fenmyr.curBoard().chat ?? [])
      .flatMap(m => m.acts ?? [])
      .flatMap(a => (a.kind === 'build' && a.vibe ? [a.vibe.reading] : [])),
  );
const live = () => page.evaluate(() => JSON.stringify(window.__fenmyr.curBoard()));

try {
  await k.setup(repo, [
    { id: 'pb', name: 'Landing', prototype: true, cards: [colour, fishes(), rainbows()] },
    { id: 'alb', name: 'Album only', prototype: true, cards: [colour, rainbows()] },
    { id: 'only', name: 'Lyrics only', prototype: true, cards: [colour, fishes()] },
    { id: 'fail', name: 'Fails', prototype: true, cards: [colour, fishes()] },
  ]);
  execFileSync('git', ['-C', repo, 'add', '-A']);
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', 'commit', '-qm', 'start']);

  // 1. her words: a song names LRCLIB and what goes there, and an album doesn't
  await k.queue(reading('Calm'));
  const mark1 = await k.typed('/vibe landing page');
  const said1 = await k.heard(mark1, 'I can look up');
  assert.strictEqual(said1.at(-1)?.text, OFFER, 'for a song and an album she says where its lyrics are read and kept');
  assert.deepStrictEqual(await k.looked(), [], 'and nothing is looked up until the button');
  assert.strictEqual((await k.sent())[0]?.vibe?.lyrics, undefined, 'the first reading is sent no lyrics');

  await k.goTo('alb');
  await k.queue(reading('Calm'));
  const markA = await k.typed('/vibe landing page');
  const saidA = await k.heard(markA, 'I can look up');
  assert.strictEqual(saidA.at(-1)?.text, ALBUM_ONLY, 'for an album alone she says nothing of lyrics or LRCLIB');
  await k.press('Not now');

  // 2. Look it up: the lyrics go with the one ask that reads the board again, and with it alone
  await k.goTo('pb');
  await k.answer(TRACK, FOUND);
  await k.answer(ALBUM, { ...NOTHING, genres: ['rock'] });
  await k.queue(reading('Calm'));
  const mark2 = await k.typed('/vibe landing page');
  await k.heard(mark2, 'I can look up');
  const before = (await k.sent()).length;
  await k.queue(quoting);
  await k.press('Look it up');
  const said2 = await k.heard(mark2, 'Mood: Warm');
  const asks = await k.sent();
  assert.strictEqual(asks.length, before + 1, 'she is asked once more');
  const reread = asks.at(-1);
  assert.deepStrictEqual(
    reread?.vibe?.lyrics,
    [{ card: 't1', name: 'Weird Fishes / Arpeggi', lyrics: FOUND.lyrics }],
    'with the song’s lyrics, which the album has none of, and its card’s id and name',
  );
  assert.deepStrictEqual(
    (await k.looked()).map(x => [x.url, x.lyrics]),
    [
      [TRACK, true],
      [ALBUM, undefined],
    ],
    'the lookup asked for the song’s lyrics and not the album’s',
  );
  assert(!quoted(reread?.board ?? ''), 'the board she is sent holds none of them');
  assert(!quoted(JSON.stringify(asks.slice(0, -1))), 'and no earlier ask did');

  // 3. what she said comes back clean: her line, her reading and the song's themes
  assert(
    said2.some(m => m.text === SAY),
    'her line has the sentence that quotes the song taken out',
  );
  assert(!quoted(await k.chatText()), 'no line of the lyrics is in the chat');
  const second = await lastReading();
  assert.match(
    second?.text ?? '',
    /Mood: Warm and drifting\. Leaving at dusk\./,
    'the reading that waits has no quote in it',
  );
  assert.match(second?.text ?? '', /Imagery: Boats on dark water\./, 'and keeps its other lines');
  assert.match(
    second?.text ?? '',
    /Voice: Hushed\./,
    'with the sentence that quoted the song gone from the line it was in',
  );
  assert.match(second?.text ?? '', /Palette: background #ffffff\n?/, 'a swatch keeps its colour');
  assert(!/invented/i.test(second?.text ?? ''), 'and no word of the lyrics is left in it');
  assert.match(
    second?.text ?? '',
    /gave me its title, artist, album, year, genres, mood tags, background and lyric themes\./,
    'it says the song gave her lyric themes',
  );
  const song1 = await k.cardOf('t1'),
    song2 = await k.cardOf('a1');
  assert.strictEqual(song1?.lyricThemes, THEMES, 'the song’s card holds her themes, without the quote');
  assert.strictEqual(song2?.lyricThemes, undefined, 'and the album, which she was sent no lyrics for, holds none');
  assert(!quoted(JSON.stringify([song1, song2])), 'nor does either card hold a line of the lyrics');
  const note = await page.evaluate(() => {
    const c = window.__fenmyr.curBoard().cards.find(c => c.type === 'note');
    return c && 'body' in c ? c.body : undefined;
  });
  assert.strictEqual(
    note,
    'Keep the boats. Dusk.',
    'and the card she added has the sentence that quoted the song taken out',
  );

  // 4. Build it from that reading: the builder is sent her reading without the quote, the song with its themes, and the
  // build's record keeps the same reading
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Warm</h1>;\n' }, reply: 'Built.' });
  await page
    .locator('#mcList .m-acts button', { hasText: /^Build it$/ })
    .last()
    .click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('#mcList .m-summary li')].some(li =>
      (li.textContent ?? '').includes('Vibe build · design set aside'),
    ),
  );
  const [build] = await k.built();
  assert.strictEqual(build?.vibe, true, 'a vibe build');
  assert(
    build?.request.includes('Mood: Warm and drifting. Leaving at dusk.'),
    'the builder is sent the reading that waited',
  );
  assert(!quoted(JSON.stringify(build)), 'and no line of the lyrics, in the reading or the cards');
  assert(
    build?.cards.some(c => c.includes(`"lyricThemes":"${THEMES}"`)),
    'but the song with the themes she wrote',
  );
  const record = (await recorded()).join('\n');
  assert(record.includes('Mood: Warm and drifting. Leaving at dusk.'), 'the build’s record keeps the reading');
  assert(!quoted(record), 'with no line of the lyrics in it');

  // 5. a new /vibe and a correction after the re-read are sent no lyrics, only the themes on the song
  await k.queue(reading('Calm again'));
  const mark3 = await k.typed('/vibe sleep tracker');
  await k.heard(mark3, 'Mood: Calm again');
  await k.queue(reading('Bolder'));
  const mark4 = await k.typed('bolder, please');
  await k.heard(mark4, 'Mood: Bolder');
  const [fresh, correction] = (await k.sent()).slice(-2);
  assert.strictEqual(fresh?.vibe?.lyrics, undefined, 'a new /vibe carries none');
  assert.strictEqual(correction?.vibe?.lyrics, undefined, 'and neither does a correction');
  assert(
    JSON.stringify(correction).includes(THEMES.slice(0, -1)),
    'they have the themes, which are on the song’s card',
  );

  // 6. nothing the app keeps holds a line of the lyrics: the board in memory and as written, the chat, the build's record
  const board = await live(),
    disk = await onDisk('pb');
  assert(!quoted(board), 'not the board');
  assert(!quoted(disk), 'nor the file it is written to, chat and all');
  assert(disk.includes(THEMES), 'which does have the themes');
  assert(!quoted(await k.chatText()), 'nor the chat');
  const later = (await k.sent()).slice(before + 1);
  assert(later.length === 2 && !quoted(JSON.stringify(later)), 'nor any of the asks sent after the re-read');
  assert.strictEqual((await k.sent()).filter(s => s.vibe?.lyrics).length, 1, 'only the re-read ever carried them');

  // 7. lyrics found when the other sources had nothing are still read, and the song is marked as looked up. The themes come
  // with her answer, which is later than the lookup, so they are a step of their own for Undo
  await k.goTo('only');
  await k.answer(TRACK, { ...NOTHING, lyrics: FOUND.lyrics });
  await k.queue(reading('Calm'));
  const mark5 = await k.typed('/vibe landing page');
  await k.heard(mark5, 'I can look up');
  const asked = (await k.sent()).length;
  await k.queue({ say: 'Read again.', vibe: { mood: 'Hushed', lyricThemes: [{ card: 't1', themes: THEMES }] } });
  await page.evaluate(() => {
    const real = window.Fenmyr.ask;
    const gate = new Promise<void>(go => Reflect.set(window, 'askGo', go));
    window.Fenmyr.ask = async (...args) => {
      await gate;
      window.Fenmyr.ask = real;
      return real(...args);
    };
  });
  await k.press('Look it up');
  await k.answered(1);
  // written once the lookup's own step is recorded, which is 350 ms after it
  await k.stored('only');
  assert.deepStrictEqual(
    [(await k.cardOf('t1'))?.lookedUp, (await k.cardOf('t1'))?.lyricThemes],
    [true, undefined],
    'the lookup is stored before she answers: looked up, and no themes yet',
  );
  await page.evaluate(() => Reflect.get(window, 'askGo')());
  await k.heard(mark5, 'Mood: Hushed');
  assert.strictEqual((await k.sent()).length, asked + 1, 'she is asked again, for the lyrics alone');
  assert.strictEqual((await k.sent()).at(-1)?.vibe?.lyrics?.[0]?.lyrics, FOUND.lyrics, 'with them');
  assert.deepStrictEqual(
    [(await k.cardOf('t1'))?.lookedUp, (await k.cardOf('t1'))?.lyricThemes],
    [true, THEMES],
    'the song counts as looked up and holds her themes',
  );
  await k.stored('only');
  await k.undo();
  assert.deepStrictEqual(
    [(await k.cardOf('t1'))?.lookedUp, (await k.cardOf('t1'))?.lyricThemes],
    [true, undefined],
    'one Undo takes the themes off and leaves the lookup',
  );
  await k.undo();
  assert.strictEqual((await k.cardOf('t1'))?.lookedUp, undefined, 'and a second takes the lookup off');

  // 8. when the re-read fails the lyrics are dropped: nothing holds them, and the next message is sent none
  await k.goTo('fail');
  await k.answer(TRACK, FOUND);
  await k.queue(reading('Calm'));
  const mark6 = await k.typed('/vibe landing page');
  await k.heard(mark6, 'I can look up');
  await page.evaluate(() => {
    Reflect.set(window, 'realAsk', window.Fenmyr.ask);
    window.Fenmyr.ask = async () => {
      throw new Error('the stand-in has gone');
    };
  });
  await k.press('Look it up');
  await k.heard(mark6, "I couldn't reach Claude");
  await page.evaluate(() => {
    window.Fenmyr.ask = Reflect.get(window, 'realAsk');
  });
  assert.deepStrictEqual(
    [(await k.cardOf('t1'))?.lookedUp, (await k.cardOf('t1'))?.lyricThemes],
    [true, undefined],
    'the song counts as looked up, with no themes',
  );
  assert(
    !quoted(JSON.stringify([await live(), await k.chatText(), await onDisk('fail')])),
    'and holds no lyrics anywhere',
  );
  await k.queue(reading('Bolder'));
  const mark7 = await k.typed('bolder, please');
  await k.heard(mark7, 'Mood: Bolder');
  const after = (await k.sent()).at(-1);
  assert.strictEqual(after?.vibe?.lyrics, undefined, 'the next message carries none');
  assert(!quoted(JSON.stringify(after)), 'in any part of it');
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeLyrics: ok');
} finally {
  await l.close();
}

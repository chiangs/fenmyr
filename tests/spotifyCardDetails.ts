// What a Spotify card keeps of its page, in the real app, with Spotify's own answers stood in. A pasted song link makes a
// card with its artist, album, day and length, and the title and cover oEmbed gave; a podcast link takes the show's own
// title and cover from its page, not its latest episode's from oEmbed, and has the host; a link whose page cannot be read,
// or says nothing of it, gives a usable card with none of the four, and a card made over one that held an earlier link's
// leaves none of them, nor of what a lookup found of the earlier link; a /vibe's board holds all four on the song's card,
// which is what Myra reads; and they are written with the board and read back with it.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './support/launch.ts';
import { savesQuiet } from './support/saves.ts';
import { quiet, still } from './support/settled.ts';
import { tagsOf } from './support/spotifyTags.ts';
import { templateChat } from './support/templateChat.ts';
import { board, card } from './support/zipKit.ts';

const TRACK = 'https://open.spotify.com/track/4wajJ1o7jWIg62YqpkHC7S';
const SHOW = 'https://open.spotify.com/show/2MAi0BvDc6GTFvKFPXnkCL';
const ALBUM = 'https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK';
const LIST = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
const ARTIST = 'https://open.spotify.com/artist/4Z8W4fKeB5YxbusRsdQVPb';
const OEMBED_TRACK = 'https://i.scdn.co/image/oembed-song-cover';
const OEMBED_ALBUM = 'https://i.scdn.co/image/oembed-album-cover';
const OEMBED_EPISODE = 'https://i.scdn.co/image/oembed-latest-episode-cover';
const SHOW_COVER = 'https://image-cdn-fa.spotifycdn.com/image/the-show-cover';
// an earlier link's words, and what a lookup found of it, left on a card that is made over
const OLD = {
  by: 'Old artist',
  album: 'Old album',
  released: '1999-01-01',
  seconds: 99,
  genres: ['old rock'],
  moodTags: ['old'],
  about: 'An old background.',
  aboutUrl: 'https://en.wikipedia.org/wiki/Old',
  lookedUp: true,
  lyricThemes: 'An old reading.',
};

const b = board('b', {
  cards: [
    card('c', 'colour', { x: 0, y: 0, w: 120, h: 150, hex: '#f0b04a', name: 'cloudberry' }),
    card('over1', 'link', { x: 0, y: 400, w: 260, h: 52, ...OLD }),
    card('over2', 'link', { x: 300, y: 400, w: 260, h: 52, ...OLD }),
  ],
  view: { x: 100, y: 100, z: 1 },
});
// Spotify's own player is a page from Spotify, which never loads here
const l = await launch({
  boards: [b],
  open: 'b',
  claude: true,
  flags: ['--host-resolver-rules=MAP open.spotify.com ~NOTFOUND'],
});
const { page } = l;
const { openChat, typed, heard } = templateChat(page);
const cards = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard().cards)));
const paste = (text: string) =>
  page.evaluate(text => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
// the card made for a link, once it has been filled in: its description is the last thing set
const made = async (url: string) => {
  await page.waitForFunction(
    url => window.__fenmyr.curBoard().cards.some(c => c.type === 'spotify' && c.url === url && !!c.description),
    url,
  );
  return (await cards()).find(c => c.url === url) ?? {};
};
const DETAILS = ['by', 'album', 'released', 'seconds'];
// what a lookup adds to them, which a new link's card never has
const FOUND = ['genres', 'moodTags', 'about', 'aboutUrl', 'lookedUp', 'lyricThemes'];
const detailsOf = (c: Record<string, unknown>) => [...DETAILS, ...FOUND].filter(k => k in c);

try {
  await page.evaluate(
    ({ tags, urls }) => {
      // oEmbed answers for each link: a podcast's is its latest episode
      const oembed: Record<string, { title: string; thumbnail_url: string }> = {
        [urls.track]: { title: 'Weird Fishes / Arpeggi', thumbnail_url: urls.oembedTrack },
        [urls.album]: { title: 'In Rainbows', thumbnail_url: urls.oembedAlbum },
        [urls.show]: { title: '#506 – Threat of Superintelligent AI', thumbnail_url: urls.oembedEpisode },
        [urls.list]: { title: 'Today’s Top Hits', thumbnail_url: urls.oembedTrack },
        [urls.artist]: { title: 'Radiohead', thumbnail_url: urls.oembedTrack },
      };
      const fetched = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const asked = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const link = new URL(asked).searchParams.get('url') ?? '';
        const answer = asked.startsWith('https://open.spotify.com/oembed?') ? oembed[link] : undefined;
        return answer ? Response.json(answer) : fetched(input, init);
      };
      // the page of each link: the show's own title and cover, a playlist that cannot be read, an artist that says little
      window.Fenmyr.linkPreview = async url => {
        if (url === urls.track)
          return {
            title: 'Weird Fishes / Arpeggi',
            desc: '',
            image: 'https://i.scdn.co/image/page',
            tags: tags.track,
          };
        if (url === urls.album)
          return {
            title: 'Listen to In Rainbows - Album by Radiohead | Spotify',
            desc: '',
            image: 'https://i.scdn.co/image/page-album',
            tags: tags.album,
          };
        if (url === urls.show)
          return { title: 'Lex Fridman Podcast', desc: '', image: urls.showCover, tags: tags.show };
        if (url === urls.artist) return { title: 'Radiohead', desc: '', image: '', tags: tags.artist };
        throw new Error('offline');
      };
      Reflect.set(window, 'sent', []);
      window.Fenmyr.ask = async (_prompt, board) => {
        Reflect.get(window, 'sent').push(JSON.stringify(board));
        return JSON.stringify({ say: 'Sure.', vibe: { mood: 'Calm', palette: [] } });
      };
    },
    {
      tags: { track: tagsOf('track'), album: tagsOf('album'), show: tagsOf('show'), artist: tagsOf('artist') },
      urls: {
        track: TRACK,
        album: ALBUM,
        show: SHOW,
        list: LIST,
        artist: ARTIST,
        oembedTrack: OEMBED_TRACK,
        oembedAlbum: OEMBED_ALBUM,
        oembedEpisode: OEMBED_EPISODE,
        showCover: SHOW_COVER,
      },
    },
  );
  await still(page);

  await paste(TRACK);
  const song = await made(TRACK);
  assert.deepStrictEqual(
    [song.by, song.album, song.released, song.seconds],
    ['Radiohead', 'In Rainbows', '2007-12-28', 318],
    'a song keeps who made it, its album, the day it came out and its length',
  );
  assert.deepStrictEqual(
    [song.title, song.image, song.description],
    ['Weird Fishes / Arpeggi', OEMBED_TRACK, 'Song on Spotify'],
    'and the title and cover oEmbed gave',
  );

  await paste(ALBUM);
  const album = await made(ALBUM);
  assert.deepStrictEqual(
    [album.title, album.image, album.by, album.released],
    ['In Rainbows', OEMBED_ALBUM, 'Radiohead', '2007-12-28'],
    'an album keeps the title and cover oEmbed gave, not its page’s, and has its artist and day',
  );
  assert.deepStrictEqual(detailsOf(album), ['by', 'released'], 'and no album or length of its own');

  await paste(SHOW);
  const show = await made(SHOW);
  assert.deepStrictEqual(
    [show.title, show.image, show.by],
    ['Lex Fridman Podcast', SHOW_COVER, 'Lex Fridman'],
    'a podcast takes its own title and cover from its page, not its latest episode’s, and has its host',
  );
  assert.deepStrictEqual(detailsOf(show), ['by'], 'a show has no day or length of its own');

  await paste(LIST);
  const unread = await made(LIST);
  assert.deepStrictEqual(
    [unread.title, unread.image, detailsOf(unread)],
    ['Today’s Top Hits', OEMBED_TRACK, []],
    'a page that cannot be read leaves a card with oEmbed’s title and cover, and none of the four',
  );

  // a card made over one that held an earlier link's words
  const over = async (id: string, url: string) => {
    await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
    await page.fill(`#cards [data-id="${id}"] .link-in input`, url);
    await page.keyboard.press('Enter');
    return made(url.replace(/^(?!https)/, 'https://'));
  };
  const overList = await over('over1', LIST.replace('https://', ''));
  assert.deepStrictEqual(detailsOf(overList), [], 'a page that cannot be read leaves none of the earlier link’s words');
  const overArtist = await over('over2', ARTIST);
  assert.deepStrictEqual(detailsOf(overArtist), [], 'nor does a page that says nothing of an artist');
  assert.deepStrictEqual(
    [overArtist.id, overArtist.title],
    ['over2', 'Radiohead'],
    'and it is the same card, usable, with oEmbed’s title',
  );

  // what Myra reads on a /vibe: the board sent holds the four on the song's card
  // with a card selected she reads only that one, and a card filled in from a link is selected once its fill is saved,
  // which is after it shows, so this waits for that before it clears the selection
  await quiet(page);
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await openChat();
  await heard(await typed('/vibe landing page'), 'Mood: Calm');
  const [sent] = await page.evaluate((): string[] => Reflect.get(window, 'sent'));
  const board: unknown = JSON.parse(sent ?? 'null');
  const sentCards: unknown = typeof board === 'object' && board !== null ? Reflect.get(board, 'cards') : undefined;
  const row = (url: string) =>
    (Array.isArray(sentCards) ? sentCards : []).find(c => typeof c === 'object' && c !== null && c.url === url);
  assert.deepStrictEqual(
    [row(TRACK)?.by, row(TRACK)?.album, row(TRACK)?.released, row(TRACK)?.seconds],
    ['Radiohead', 'In Rainbows', '2007-12-28', 318],
    'the board sent with a /vibe has what the page said on the song’s card',
  );
  assert.deepStrictEqual(
    [row(SHOW)?.by, row(SHOW)?.released],
    ['Lex Fridman', undefined],
    'and the host on the show’s, which has no day',
  );
  assert.deepStrictEqual(
    Object.keys(row(LIST) ?? {}).filter(k => DETAILS.includes(k)),
    [],
    'and none on the card whose page could not be read',
  );
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');

  // and they are written with the board and read back with it
  await savesQuiet(page);
  const file: unknown = JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', 'b.json'), 'utf8'));
  const written: unknown = typeof file === 'object' && file !== null ? Reflect.get(file, 'cards') : undefined;
  const songOnDisk = (Array.isArray(written) ? written : []).find(c => typeof c === 'object' && c?.url === TRACK);
  assert.deepStrictEqual(
    [songOnDisk?.by, songOnDisk?.album, songOnDisk?.released, songOnDisk?.seconds],
    ['Radiohead', 'In Rainbows', '2007-12-28', 318],
    'the board file has them',
  );
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  const reopened = (await cards()).find(c => c.url === TRACK);
  assert.deepStrictEqual(
    [reopened?.by, reopened?.album, reopened?.released, reopened?.seconds],
    ['Radiohead', 'In Rainbows', '2007-12-28', 318],
    'and the board has them when it is opened again',
  );
  console.log('spotifyCardDetails: ok');
} finally {
  await l.close();
}

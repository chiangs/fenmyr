// What the host reads from a page's meta tags, through a real fetch from a server on this machine, with no window. A
// Spotify song page (the head of a saved one, tests/fixtures/spotify/track-head.html) gives tags holding its title and
// description, its length and date, and every artist in the order the page lists them, with an & in a name decoded and the
// tags that are only noise left out. A page that sends too much is cut: a few names, a few values of each, and a short
// value. Attributes may come in either order and in either kind of quote, a page with no tags and an address that is no
// address give none, and the title, description and picture are read as they were.
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { linkPreview } from '../src/host/net.ts';

const song = fs.readFileSync(path.join(import.meta.dirname, 'fixtures/spotify/track-head.html'), 'utf8');
const many = Array.from({ length: 25 }, (_, n) => `<meta name="music:musician" content="https://x.test/${n}">`).join(
  '\n',
);
const names = Array.from({ length: 60 }, (_, n) => `<meta name="music:n${n}" content="v">`).join('');
const wordy = 'x'.repeat(600);
const PAGES: Record<string, string> = {
  '/song': song,
  '/odd': `<head>
<meta content="Don&#x27;t &lt;stop&gt; &quot;now&quot;" property="og:title">
<meta content='It "is" here' name='og:description'>
<meta property=music:duration content=61>
<meta name="music:release_date" content="">
<meta property="og:image" content="/cover.png">
<meta name="music:musician_description" content="${wordy}">
${many}
</head>`,
  '/names': `<head>${names}<meta property="og:title" content="late"></head>`,
  '/bare': '<head><title>Just a title</title></head>',
};
const server = http.createServer((req, res) => {
  const page = PAGES[req.url ?? ''];
  res.statusCode = page === undefined ? 404 : 200;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(page ?? '');
});
await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
const address = server.address();
assert(address && typeof address === 'object', 'the server has a port');
const at = (page: string) => `http://127.0.0.1:${address.port}${page}`;

try {
  const first = await linkPreview(at('/song'));
  assert.deepStrictEqual(
    first.tags,
    {
      'og:title': [
        'Flower In A Hurricane (feat. Tame Impala, SZA, King Gizzard & the Lizard Wizard) [From GTAVI: Original Score]',
      ],
      'og:description': [
        'Justice, Tame Impala, SZA, Grand Theft Auto VI, King Gizzard & The Lizard Wizard · Flower In A Hurricane (feat. Tame Impala, SZA, King Gizzard & the Lizard Wizard) [From GTAVI: Original Score] · Song · 2026',
      ],
      'music:duration': ['225'],
      'music:album': ['https://open.spotify.com/album/1V8Qu6CwkBfYucnCWxynq8'],
      'music:album:track': ['1'],
      'music:release_date': ['2026-10-15'],
      'music:musician': [
        'https://open.spotify.com/artist/1gR0gsQYfi6joyO1dlp76N',
        'https://open.spotify.com/artist/5INjqkS1o8h1imAzPqGZBb',
        'https://open.spotify.com/artist/7tYKF4w9nC0nq9CsPZTHyP',
        'https://open.spotify.com/artist/15o7qdDTBzs6xWRUYUtZc1',
        'https://open.spotify.com/artist/6XYvaoDGE0VmRt83Jss9Sn',
      ],
      'music:musician_description': [
        'Justice, Tame Impala, SZA, Grand Theft Auto VI, King Gizzard & The Lizard Wizard',
      ],
    },
    'the music tags, the title and the description, each artist once and in page order, and no restrictions',
  );
  assert.strictEqual(first.title, first.tags['og:title']?.[0], 'the title is read as it was');
  assert.strictEqual(
    first.image,
    'https://i.scdn.co/image/ab67616d0000b2734c4af9f49f2c276dca687ced',
    'and the picture',
  );
  assert.match(first.desc, /^Justice, Tame Impala, SZA, .* · Song · 2026$/, 'and the description');

  const odd = await linkPreview(at('/odd'));
  assert.deepStrictEqual(odd.tags['og:title'], ['Don\'t <stop> "now"'], 'content first, entities decoded');
  assert.deepStrictEqual(odd.tags['og:description'], ['It "is" here'], 'single quotes round a double quote');
  assert.deepStrictEqual(odd.tags['music:duration'], ['61'], 'a value with no quotes at all');
  assert.ok(!('music:release_date' in odd.tags), 'a tag with nothing in it is left out');
  assert.strictEqual(odd.tags['music:musician']?.length, 20, 'each name keeps 20 values, the first ones');
  assert.deepStrictEqual(odd.tags['music:musician']?.slice(-1), ['https://x.test/19']);
  assert.strictEqual(odd.tags['music:musician_description']?.[0]?.length, 500, 'a value is cut at 500 characters');
  assert.ok(!('og:image' in odd.tags), 'only the music tags, title and description are kept');
  assert.deepStrictEqual(
    [odd.title, odd.desc, odd.image],
    ['Don\'t <stop> "now"', 'It "is" here', `${at('/cover.png')}`],
    'the title, description and picture come as they did',
  );

  const flood = await linkPreview(at('/names'));
  assert.strictEqual(Object.keys(flood.tags).length, 40, 'a page that sends many names keeps the first 40');
  assert.ok(!('og:title' in flood.tags), 'the title came too late to count');
  assert.strictEqual(flood.title, 'late', 'but it is still the title');

  assert.deepStrictEqual(await linkPreview(at('/bare')), {
    title: 'Just a title',
    desc: `127.0.0.1:${address.port}`,
    image: '',
    tags: {},
  });
  const missing = await linkPreview(at('/nothing-here'));
  assert.deepStrictEqual(missing.tags, {}, 'a page that is not there');
  assert.deepStrictEqual(await linkPreview('not an address'), {
    title: 'not an address',
    desc: 'not an address',
    image: '',
    tags: {},
  });
} finally {
  server.close();
  server.closeAllConnections();
}
const gone = await linkPreview(at('/song'));
assert.deepStrictEqual(gone.tags, {}, 'a server that is not listening gives none');
console.log('linkPreviewTags: ok');

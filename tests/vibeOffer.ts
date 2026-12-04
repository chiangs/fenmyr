// /vibe on a board that is not a prototype, in a project with a linked repo. She is asked for a reading of the cards it reads
// with their pictures, and the reading comes with one card for a new prototype board, marked as a vibe, which is made from
// the cards she read and for what the person asked, whatever her own offer says. A correction gets a new reading and a new
// card, and the first card no longer offers Start and build. Start and build makes a prototype board holding copies of those
// cards, leaves the board it was read on as it was and starts a vibe build there with her reading as its brief. A reading
// with no offer of hers gets a card named for what was asked. The colours measured from the image card's picture go with
// the ask, the correction and a fresh reading on that board too.
import assert from 'node:assert';
import { isRecord } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';
import { twoColours } from './support/png.ts';
import { freshRepo } from './support/prototype.ts';
import { templateChat } from './support/templateChat.ts';

const { repo } = freshRepo('fenmyr-vibe-offer-');
const l = await launch({ claude: true });
const standIn = buildStandIn(l);
const { page } = l;
const { lines, heard, openChat } = templateChat(page);

type Sent = {
  prompt: string;
  vibe: { what: string; waiting: string; palettes?: unknown } | null;
  pictures: string[];
  board: string;
};
type Built = { vibe: boolean; request: string };

const ORANGE = [0xd9, 0x77, 0x4b],
  NAVY = [0x2b, 0x3a, 0x55];
const HARBOUR = [
  {
    card: 'i',
    name: 'harbour',
    colours: [
      { hex: '#d9774b', share: 70 },
      { hex: '#2b3a55', share: 30 },
    ],
  },
];

const SAID = 'Here’s how it feels to me.';
const reading = (mood: string, offer?: object) => ({
  say: SAID,
  vibe: { mood, palette: [{ role: 'background', hex: '#ffffff', from: 'the photo' }] },
  ...(offer ? { offerPrototype: offer } : {}),
});
// hers names a card the reading did not read and another request, which the app ignores
const hers = (name: string) => ({
  name,
  stack: 'react',
  device: 'desktop',
  from: ['far'],
  build: 'something else',
});
const queue = (r: object) => page.evaluate(r => Reflect.get(window, 'replies').push(r), r);
const sent = (): Promise<Sent[]> => page.evaluate(() => Reflect.get(window, 'sent'));
const built = (): Promise<Built[]> => page.evaluate(() => Reflect.get(window, 'built'));
const selected = (s: Sent) => {
  const board: unknown = JSON.parse(s.board);
  assert(isRecord(board) && Array.isArray(board.cards), 'the board she is sent has its cards');
  return board.cards.flatMap(c => (isRecord(c) && c.selected === true && typeof c.id === 'string' ? [c.id] : []));
};
// Typed and sent with Ctrl+Enter, which sends words as well as a command; Enter alone adds a line to words
async function typed(text: string) {
  const mark = (await lines()).length;
  await page.fill('#mcInput', text);
  if (await page.evaluate(() => document.querySelector('.slash-menu:not([hidden])') !== null))
    await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Enter');
  return mark;
}
// each of her lines in the open chat with the offer cards under it and every button
const chat = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#mcList .mc-msg.myra:not(.typing)')].map(m => ({
      text: m.firstChild?.textContent ?? '',
      heads: [...m.querySelectorAll('.m-summary.offer b')].map(b => b.textContent ?? ''),
      lines: [...m.querySelectorAll('.m-summary.offer li')].map(li => li.textContent ?? ''),
      buttons: [...m.querySelectorAll('.m-acts button')].map(b => b.textContent ?? ''),
    })),
  );
const cardsShown = () => page.evaluate(() => document.querySelectorAll('#mcList .m-summary.offer').length);
const startButtons = () =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('#mcList .m-acts button')].filter(b => b.textContent === 'Start and build').length,
  );
const readingLine = async (mood: string) => (await chat()).findLast(m => m.text.includes(`Mood: ${mood}`));
const goTo = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, id);
  await openChat();
};

try {
  await page.evaluate(
    async ({ repo, picture }) => {
      const at = { y: 0, w: 120, h: 150 };
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [
          { id: 'mf', name: 'Ideas', project: 'p1', open: true },
          { id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true },
        ],
        order: {},
      });
      await window.Fenmyr.save({
        id: 'mood',
        name: 'Mood',
        folder: 'mf',
        cards: [
          { id: 'c', type: 'colour', x: 0, ...at, hex: '#f0b04a', name: 'cloudberry' },
          { id: 'i', type: 'image', x: 150, ...at, src: picture, label: 'harbour' },
          { id: 'n', type: 'note', x: 300, y: 0, w: 220, h: 140, body: 'Quiet mornings' },
          { id: 'far', type: 'note', x: 3000, y: 3000, w: 220, h: 140, body: 'Invoice due' },
        ],
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('mood');
      Reflect.set(window, 'sent', []);
      Reflect.set(window, 'replies', []);
      Reflect.set(window, 'built', []);
      window.Fenmyr.ask = async (prompt, board, _confirmed, opts) => {
        Reflect.get(window, 'sent').push({
          prompt,
          vibe: opts?.vibe ?? null,
          pictures: (opts?.cardPictures ?? []).map(p => p.id),
          board: JSON.stringify(board),
        });
        return JSON.stringify(Reflect.get(window, 'replies').shift() ?? { say: 'Nothing queued.' });
      };
      const real = window.Fenmyr.protoBuild;
      window.Fenmyr.protoBuild = async a => {
        Reflect.get(window, 'built').push({ vibe: a.vibe, request: a.request });
        return real(a);
      };
    },
    { repo, picture: twoColours(40, 30, 28, ORANGE, NAVY) },
  );
  await page.waitForFunction(() => document.querySelector('#cards .card[data-id="i"]'));
  await openChat();

  // 1. the ask, and her reading with one card under it
  await queue(reading('Calm', hers('Calm landing')));
  const mark = await typed('/vibe landing page');
  await heard(mark, 'Mood: Calm');
  const [first] = await sent();
  assert.strictEqual((await sent()).length, 1, 'one ask');
  assert.strictEqual(first?.prompt, '/vibe landing page');
  assert.deepStrictEqual(first?.vibe, { what: 'landing page', waiting: '', palettes: HARBOUR });
  assert.deepStrictEqual(first?.pictures, ['i'], 'with the picture of the image card she reads');
  assert.deepStrictEqual(first && selected(first), ['c', 'i', 'n'], 'and the three cards she reads, not the far note');

  const one = await readingLine('Calm');
  assert(one, 'her reading shows');
  assert.match(one.text, /^What to make: landing page\nRead: .+\nMood: Calm\nPalette: /);
  assert.match(one.text, /other #f0b04a \(from cloudberry\)/, 'with the colour card as it is');
  assert.strictEqual(await cardsShown(), 1, 'with one offer card');
  assert.deepStrictEqual(one.heads, ['New prototype board: Calm landing'], 'named as she named it');
  assert.deepStrictEqual(one.buttons, ['Start and build', 'Not now']);
  assert.match(one.lines[0] ?? '', /^Made from 3 cards: /, 'made from the cards she read');
  assert(!(one.lines[0] ?? '').includes('Invoice due'), 'not the far note');
  assert.deepStrictEqual(
    one.lines.slice(1),
    ['Vibe build · design set aside', 'Code goes in acme/prototypes/calm-landing', 'React, for desktop'],
    'marked as a vibe build',
  );
  const line = (await chat()).find(m => m.text === SAID);
  assert.deepStrictEqual(line?.heads, [], 'her own line has no card: it comes with the reading');
  assert.deepStrictEqual(await built(), [], 'nothing is built yet');

  // 2. a correction is sent the reading and the same cards, and gets a new reading with a new card
  await queue(reading('Warm', hers('Warm landing')));
  const mark2 = await typed('warmer, please');
  await heard(mark2, 'Mood: Warm');
  const asks = await sent();
  assert.strictEqual(asks.length, 2);
  assert.deepStrictEqual(
    asks[1]?.vibe,
    { what: 'landing page', waiting: one.text, palettes: HARBOUR },
    'it carries the waiting reading and the measured colours',
  );
  assert.deepStrictEqual(asks[1]?.pictures, ['i'], 'and the same cards’ pictures');
  assert.deepStrictEqual(asks[1] && selected(asks[1]), ['c', 'i', 'n'], 'and the same cards');
  const two = await readingLine('Warm');
  assert.deepStrictEqual(two?.heads, ['New prototype board: Warm landing'], 'the new reading has a new card');
  assert.deepStrictEqual(two?.buttons, ['Start and build', 'Not now']);
  assert.strictEqual(await cardsShown(), 1, 'and it is the only one');
  assert.strictEqual(await startButtons(), 1, 'the only one that offers Start and build');
  const older = await readingLine('Calm');
  assert.deepStrictEqual(
    [older?.heads, older?.buttons],
    [[], []],
    'the first reading stays, and its card no longer offers anything',
  );

  // 3. Start and build copies the cards onto a new prototype board and starts a vibe build there
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Warm</h1>;\n' }, reply: 'Built.' });
  await page.locator('#mcList .m-acts button', { hasText: 'Start and build' }).click();
  await page.waitForFunction(
    () =>
      window.__fenmyr.curBoard().kind === 'prototype' &&
      [...document.querySelectorAll('#mcList .m-summary li')].some(li =>
        (li.textContent ?? '').includes('Vibe build · design set aside'),
      ),
  );
  const made = await page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return {
      name: b.name,
      cards: b.cards.flatMap((c): { type: string; id: string; key: string }[] => {
        if (c.type === 'colour') return [{ type: c.type, id: c.id, key: c.hex }];
        if (c.type === 'image') return [{ type: c.type, id: c.id, key: c.label ?? '' }];
        if (c.type === 'note') return [{ type: c.type, id: c.id, key: c.body ?? '' }];
        return [];
      }),
    };
  });
  assert.strictEqual(made.name, 'Warm landing', 'the new board is named as the card said');
  const copies = made.cards.filter(c => ['#f0b04a', 'harbour', 'Quiet mornings'].includes(c.key));
  assert.deepStrictEqual(copies.map(c => c.type).sort(), ['colour', 'image', 'note'], 'it holds the three cards');
  assert(
    copies.every(c => !['c', 'i', 'n'].includes(c.id)),
    'as copies, with new ids',
  );
  assert(!made.cards.some(c => c.key === 'Invoice due'), 'and not the far note');
  const mood = await page.evaluate(async () => ((await window.Fenmyr.load('mood'))?.cards ?? []).map(c => c.id));
  assert.deepStrictEqual(mood, ['c', 'i', 'n', 'far'], 'the mood board has its four cards, as they were');
  const [build] = await built();
  assert.strictEqual(build?.vibe, true, 'a vibe build');
  assert(build?.request.startsWith('landing page'), 'for what the person asked, not her offer’s words');
  assert(build.request.includes("MYRA'S READING OF THE BOARD'S MOOD"), 'with her reading as its brief');
  assert(build.request.includes('Mood: Warm'), 'the newest one');
  assert.strictEqual((await built()).length, 1, 'once');

  // 4. a reading with no offer of hers gets a card named for what was asked
  await goTo('mood');
  assert.strictEqual(await cardsShown(), 0, 'the card that made the board is gone from the board it came from');
  await queue(reading('Bright'));
  const mark3 = await typed('/vibe landing page');
  await heard(mark3, 'Mood: Bright');
  const third = (await sent())[2];
  assert.deepStrictEqual(
    third?.vibe,
    { what: 'landing page', waiting: '', palettes: HARBOUR },
    'a fresh reading, nothing waiting',
  );
  const fallback = await readingLine('Bright');
  assert.deepStrictEqual(fallback?.heads, ['New prototype board: Landing page']);
  assert.deepStrictEqual(fallback?.buttons, ['Start and build', 'Not now']);
  assert.match(fallback?.lines[0] ?? '', /^Made from 3 cards: /);
  assert.deepStrictEqual(
    fallback?.lines.slice(1),
    ['Vibe build · design set aside', 'Code goes in acme/prototypes/landing-page', 'React'],
    'in the project of the board it was read on, with no device',
  );
  assert.strictEqual(await cardsShown(), 1, 'and it is the only card');

  // 5. Not now sets the reading aside, so the next message goes to her as an ordinary one
  await page.locator('#mcList .m-acts button', { hasText: 'Not now' }).click();
  await queue({ say: 'Hello again' });
  const mark4 = await typed('hello');
  await heard(mark4, 'Hello again');
  const fourth = (await sent())[3];
  assert.strictEqual(fourth?.vibe, null, 'no reading goes with it');
  assert.deepStrictEqual(fourth && selected(fourth), [], 'nor the cards it read');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeOffer: ok');
} finally {
  await l.close();
}

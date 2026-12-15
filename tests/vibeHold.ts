// /vibe on a prototype board. She is asked for a reading of the cards it reads, with their pictures, and her reading waits
// behind Build it and Cancel with the colour cards kept in it. A correction in plain words is sent the same cards and the
// reading that waits, and her new reading replaces it, which makes an older reading's Build it say so. Build it starts a
// vibe build whose brief is the reading, Cancel starts nothing, and a reading goes when another board opens. One card
// gets a question first, and Read just this asks for a reading of it. The words the app sends for a reading are never
// taken for a request to set a timer, play an animation or tidy up. The colours measured from an image card's picture go
// with the ask, with a correction's, and with a fresh reading's again, and a board with no picture sends none.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { type Card, isRecord } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { twoColours } from './support/png.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';
import { templateChat } from './support/templateChat.ts';

const { repo } = freshRepo('fenmyr-vibe-hold-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();

const l = await launch({ claude: true });
const standIn = buildStandIn(l);
const { page } = l;
const { lines, heard, menuShown } = templateChat(page);

type Sent = {
  prompt: string;
  vibe: { what: string; waiting: string; palettes?: unknown } | null;
  pictures: string[];
  board: string;
};
type Built = { vibe: boolean; request: string };

// the harbour picture: 28 columns of one colour and 12 of another, so 70% and 30% of what is counted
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

const READING = 'Here’s how it feels to me.';
const reading = (mood: string, hex = '#ffffff') => ({
  say: READING,
  vibe: { mood, palette: [{ role: 'background', hex, from: 'the photo' }] },
});
const queue = (r: object) => page.evaluate(r => Reflect.get(window, 'replies').push(r), r);
const sent = (): Promise<Sent[]> => page.evaluate(() => Reflect.get(window, 'sent'));
const built = (): Promise<Built[]> => page.evaluate(() => Reflect.get(window, 'built'));
const asked = (n: number) =>
  page.waitForFunction(n => Reflect.get(window, 'sent').length === n, n).then(() => still(page));
const selected = (s: Sent) => {
  const board: unknown = JSON.parse(s.board);
  assert(isRecord(board) && Array.isArray(board.cards), 'the board she is sent has its cards');
  return board.cards.flatMap(c => (isRecord(c) && c.selected === true && typeof c.id === 'string' ? [c.id] : []));
};
// Typed and sent with Ctrl+Enter, which sends words as well as a command; Enter alone adds a line to words
async function typed(text: string) {
  const mark = (await lines()).length;
  await page.fill('#mcInput', text);
  if (await menuShown()) await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Enter');
  return mark;
}
const lastReading = async () => (await lines()).findLast(m => m.acts.includes('Build it'));
// one of the buttons on screen with this label, counted from the oldest; a press takes its message's row away
const press = (label: string, nth: number) =>
  page
    .locator('#mcList .m-acts button', { hasText: new RegExp(`^${label}$`) })
    .nth(nth)
    .click();
const meLines = async (text: string) => (await lines()).filter(m => m.who === 'me' && m.text === text).length;
const goTo = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, id);
  await page.waitForSelector('#mcInput', { state: 'visible' });
  await still(page);
};

try {
  await page.evaluate(
    async ({ repo, picture }) => {
      const at = { y: 0, w: 120, h: 150 };
      const cards: Card[] = [
        { id: 'c', type: 'colour', x: 0, ...at, hex: '#f0b04a', name: 'cloudberry' },
        { id: 'i', type: 'image', x: 150, ...at, src: picture, label: 'harbour' },
        { id: 'n', type: 'note', x: 300, y: 0, w: 220, h: 140, body: 'Quiet mornings' },
      ];
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
        order: {},
      });
      const board = async (id: string, name: string, cards: Card[]) => {
        const proto = await window.Fenmyr.protoCreate({ root: repo, name, stack: 'react' });
        await window.Fenmyr.save({ id, name, folder: 'pf', kind: 'prototype', proto, cards, wires: [], tray: [] });
      };
      await board('pb', 'Landing', cards);
      // a picture that won't decode: it has no palette, and the reading goes ahead
      await board('broken', 'Broken', [
        { id: 'b1', type: 'colour', x: 0, ...at, hex: '#336699', name: 'harbour blue' },
        { id: 'b2', type: 'image', x: 150, ...at, src: 'data:image/png;base64,AAAA', label: 'torn' },
      ]);
      await board('solo', 'Solo', [{ id: 'one', type: 'colour', x: 0, ...at, hex: '#336699', name: 'harbour blue' }]);
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('pb');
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
  git('add', '-A');
  git('commit', '-qm', 'start');
  await page.waitForFunction(() => document.querySelector('#cards .card[data-id="i"]'));
  await page.waitForSelector('#mcInput', { state: 'visible' });
  await still(page);

  // 1. the ask for a reading
  await queue(reading('Calm', '#ffffff'));
  const mark = await typed('/vibe landing page');
  await heard(mark, 'Mood: Calm');
  const [first] = await sent();
  assert.strictEqual((await sent()).length, 1, 'one ask');
  assert.strictEqual(first?.prompt, '/vibe landing page', 'asked in the words the person typed');
  assert.deepStrictEqual(
    first?.vibe,
    { what: 'landing page', waiting: '', palettes: HARBOUR },
    'a fresh reading has nothing waiting, and the colours measured from the image card’s picture',
  );
  assert.deepStrictEqual(first?.pictures, ['i'], 'with the picture of the image card she reads');
  assert.deepStrictEqual(first && selected(first), ['c', 'i', 'n'], 'and the cards she reads marked selected');
  assert.strictEqual(await meLines('/vibe landing page'), 1, 'the person’s line shows once');

  // 2. her reading waits behind Build it and Cancel
  const said = (await lines()).slice(mark).filter(m => m.who === 'myra');
  assert.strictEqual(said[0]?.text, READING, 'her line comes first');
  const one = await lastReading();
  assert(one, 'then her reading, with Build it');
  assert.deepStrictEqual(one.acts, ['Build it', 'Cancel']);
  assert.match(one.text, /^What to make: landing page\nRead: cloudberry, .+\nMood: Calm\nPalette: /);
  assert.match(one.text, /background #ffffff \(from the photo\)/, 'her palette is in it');
  assert.match(one.text, /other #f0b04a \(from cloudberry\)/, 'and so is the colour card she left out, as it is');
  assert.deepStrictEqual(await built(), [], 'nothing is built yet');

  // 3. a correction is sent the reading and the same cards again, and the new reading replaces it
  await queue(reading('Warm', '#fff3e0'));
  const mark2 = await typed('warmer, please');
  await heard(mark2, 'Mood: Warm');
  const asks = await sent();
  assert.strictEqual(asks.length, 2);
  assert.strictEqual(asks[1]?.prompt, 'warmer, please');
  assert.deepStrictEqual(
    asks[1]?.vibe,
    { what: 'landing page', waiting: one.text, palettes: HARBOUR },
    'it carries the waiting reading and the same measured colours',
  );
  assert.deepStrictEqual(asks[1]?.pictures, ['i'], 'and the same cards’ pictures');
  assert.deepStrictEqual(asks[1] && selected(asks[1]), ['c', 'i', 'n'], 'and the same cards');
  const two = await lastReading();
  assert.match(two?.text ?? '', /Mood: Warm/);
  await press('Build it', 0);
  await heard((await lines()).length - 1, 'That reading was replaced by the one below.');
  assert.deepStrictEqual(await built(), [], 'the first reading’s Build it starts nothing');
  assert.strictEqual((await lastReading())?.text, two?.text, 'and the new reading still waits');

  // 4. Build it starts a vibe build with the reading as its brief
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Warm</h1>;\n' }, reply: 'Built.' });
  await press('Build it', 0);
  await page.waitForFunction(() =>
    [...document.querySelectorAll('#mcList .m-summary li')].some(li =>
      (li.textContent ?? '').includes('Vibe build · design set aside'),
    ),
  );
  // the summary is drawn before the build is asked for, which waits on the preview's errors first (proto/build.ts pump)
  await eventually(async () => (await built()).length, 1, { label: 'the builds asked for' });
  const [build] = await built();
  assert.strictEqual(build?.vibe, true, 'a vibe build');
  assert(build?.request.startsWith('landing page'), 'for what the person asked');
  assert(build.request.includes("MYRA'S READING OF THE BOARD'S MOOD"), 'with her reading as its brief');
  assert(build.request.includes('Mood: Warm'), 'the one that waited');
  assert.strictEqual((await built()).length, 1, 'once');

  // 5. nothing waits any more, so a plain message is no correction: no reading, and only what is selected
  await queue({ say: 'Hello.' });
  const mark3 = await typed('hello');
  await heard(mark3, 'Hello.');
  const plain = (await sent())[2];
  assert.strictEqual(plain?.vibe, null, 'no vibe goes with it');
  assert.deepStrictEqual(plain?.pictures, [], 'and no pictures');

  // 6. a reading goes when another board opens
  await queue(reading('Bright'));
  const mark4 = await typed('/vibe sleep tracker');
  await heard(mark4, 'Mood: Bright');
  const fresh = (await sent())[3];
  assert.strictEqual(fresh?.prompt, '/vibe sleep tracker', 'sleep tracker is no request for her sleepy animation');
  assert.deepStrictEqual(
    fresh?.vibe,
    { what: 'sleep tracker', waiting: '', palettes: HARBOUR },
    'measured again, or kept',
  );
  await goTo('solo');
  await goTo('pb');
  await queue({ say: 'Hello again.' });
  const mark5 = await typed('hello again');
  await heard(mark5, 'Hello again.');
  assert.strictEqual((await sent())[4]?.vibe, null, 'the reading did not wait through another board');

  // 7. Cancel sets a reading aside and starts nothing
  await queue(reading('Bold'));
  const mark6 = await typed('/vibe weather app');
  await heard(mark6, 'Mood: Bold');
  await page
    .locator('#mcList .m-acts button', { hasText: /^Cancel$/ })
    .last()
    .click();
  await heard((await lines()).length - 1, 'I’ve set that reading aside. Nothing was built.');
  assert.strictEqual((await built()).length, 1, 'no second build');
  await queue({ say: 'Fine.' });
  const mark7 = await typed('fine');
  await heard(mark7, 'Fine.');
  assert.strictEqual((await sent())[6]?.vibe, null, 'and no reading waits');

  // 8. one card gets a question first, and Read just this asks for a reading of it
  await goTo('solo');
  const mark8 = await typed('/vibe poster');
  const asks8 = await heard(mark8, 'only have one card to go on');
  assert.deepStrictEqual(asks8[0]?.acts, ['Read just this']);
  assert.strictEqual((await sent()).length, 7, 'nothing is asked yet');
  assert.strictEqual(await meLines('/vibe poster'), 1, 'the person’s line shows once');
  await queue(reading('Blue', '#336699'));
  await page.locator('#mcList .m-acts button', { hasText: 'Read just this' }).click();
  await asked(8);
  const last = (await sent())[7];
  assert.deepStrictEqual(last?.vibe, { what: 'poster', waiting: '' }, 'a board with no picture sends no palettes');
  assert.deepStrictEqual(last && selected(last), ['one'], 'she reads the one card');
  await heard(mark8, 'Mood: Blue');

  // 9. a picture that can't be read has no palette, and never stops the reading
  await goTo('broken');
  await queue(reading('Torn'));
  const mark9 = await typed('/vibe poster');
  await heard(mark9, 'Mood: Torn');
  assert.deepStrictEqual((await sent())[8]?.vibe, { what: 'poster', waiting: '' }, 'no palette, and the ask was made');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeHold: ok');
} finally {
  await l.close();
}

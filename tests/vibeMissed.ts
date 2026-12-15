// What a /vibe reading says it couldn't use, in the app's own words and never only the model's. On a prototype board with a
// Spotify card and more images than a message takes, the reading's "What I couldn't use" line starts with the sentence
// about the song and names the images whose picture didn't go, even when her own reply has nothing in it; her words come
// after theirs, a correction keeps them in the same order, and Build it sends the builder the same line, which the build's
// record keeps. On a board that isn't a prototype the reading has them too, and Start and build sends them.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { MAX_PICTURES } from '../src/shared/contextFit.ts';
import { type Card, isRecord } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';
import { twoColours } from './support/png.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';
import { templateChat } from './support/templateChat.ts';

const { repo } = freshRepo('fenmyr-vibe-missed-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();

const l = await launch({ claude: true });
const standIn = buildStandIn(l);
const { page } = l;
const { lines, heard, openChat } = templateChat(page);

type Sent = { pictures: string[]; board: string };
type Built = { vibe: boolean; request: string };

const PHOTOS = MAX_PICTURES + 2;
const SONG = "I can't hear songs, so Night Drive gave me only its title, description and link.";
const IMAGES = `Only ${MAX_PICTURES} images come with a reading, so I couldn't see Photo ${PHOTOS - 1} and Photo ${PHOTOS}.`;
const APP = `${SONG} ${IMAGES}`;
const HERS = 'The poem is in French.';

// her reply, with nothing of her own in "what I couldn't use" unless she is given something to say
const reading = (mood: string, missed = '', offer = false) => ({
  say: 'Here’s how it feels to me.',
  vibe: { mood, missed, palette: [{ role: 'background', hex: '#ffffff', from: 'the photo' }] },
  ...(offer ? { offerPrototype: { name: 'Calm landing', stack: 'react', device: 'desktop' } } : {}),
});
const queue = (r: object) => page.evaluate(r => Reflect.get(window, 'replies').push(r), r);
const sent = (): Promise<Sent[]> => page.evaluate(() => Reflect.get(window, 'sent'));
const selected = (s: Sent) => {
  const board: unknown = JSON.parse(s.board);
  assert(isRecord(board) && Array.isArray(board.cards), 'the board she is sent has its cards');
  return board.cards.flatMap(c => (isRecord(c) && c.selected === true && typeof c.id === 'string' ? [c.id] : []));
};
const built = (): Promise<Built[]> => page.evaluate(() => Reflect.get(window, 'built'));
// Typed and sent with Ctrl+Enter, which sends words as well as a command; Enter alone adds a line to words
async function typed(text: string) {
  const mark = (await lines()).length;
  await page.fill('#mcInput', text);
  if (await page.evaluate(() => document.querySelector('.slash-menu:not([hidden])') !== null))
    await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Enter');
  return mark;
}
// the reading in the chat with this mood, and its line about what she couldn't use
const readingWith = async (mood: string) => (await lines()).findLast(m => m.text.includes(`Mood: ${mood}`));
const missedIn = (text?: string) => text?.split('\n').find(line => line.startsWith("What I couldn't use:"));
// the readings the open board's chat keeps with the builds that started from them
const recorded = () =>
  page.evaluate(() =>
    (window.__fenmyr.curBoard().chat ?? [])
      .flatMap(m => m.acts ?? [])
      .flatMap(a => (a.kind === 'build' && a.vibe ? [a.vibe.reading] : [])),
  );
const goTo = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, id);
  await openChat();
};

try {
  await page.evaluate(
    async ({ repo, picture, photos }) => {
      // a song, a colour and more images than a message takes, each with its label, in board order
      const mood = (): Card[] => [
        { id: 'song', type: 'spotify', x: 0, y: 0, w: 300, h: 80, title: 'Night Drive', description: 'Synthwave' },
        { id: 'c', type: 'colour', x: 0, y: 100, w: 120, h: 150, hex: '#f0b04a', name: 'cloudberry' },
        ...Array.from({ length: photos }, (_, n): Card => {
          const label = `Photo ${n + 1}`;
          return { id: `img${n + 1}`, type: 'image', x: 150 + n * 20, y: 100, w: 120, h: 150, src: picture, label };
        }),
      ];
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [
          { id: 'mf', name: 'Ideas', project: 'p1', open: true },
          { id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true },
        ],
        order: {},
      });
      const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Landing', stack: 'react' });
      await window.Fenmyr.save({
        id: 'pb',
        name: 'Landing',
        folder: 'pf',
        kind: 'prototype',
        proto,
        cards: mood(),
        wires: [],
        tray: [],
      });
      await window.Fenmyr.save({ id: 'mood', name: 'Mood', folder: 'mf', cards: mood(), wires: [], tray: [] });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('pb');
      Reflect.set(window, 'sent', []);
      Reflect.set(window, 'replies', []);
      Reflect.set(window, 'built', []);
      window.Fenmyr.ask = async (_prompt, board, _confirmed, opts) => {
        Reflect.get(window, 'sent').push({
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
    { repo, picture: twoColours(40, 30, 28, [0xd9, 0x77, 0x4b], [0x2b, 0x3a, 0x55]), photos: PHOTOS },
  );
  git('add', '-A');
  git('commit', '-qm', 'start');
  await page.waitForFunction(() => document.querySelector('#cards .card[data-id="song"]'));
  await openChat();
  await still(page);

  // 1. a reading with nothing in her own "missed" still has the song and the images left out
  await queue(reading('Calm'));
  const mark = await typed('/vibe landing page');
  await heard(mark, 'Mood: Calm');
  const [first] = await sent();
  assert.strictEqual(first?.pictures.length, MAX_PICTURES, 'the most a message takes went with the ask');
  assert.deepStrictEqual(first?.pictures.slice(-1), [`img${MAX_PICTURES}`], 'the first of them in board order');
  assert.strictEqual((first && selected(first))?.length, PHOTOS + 2, 'of the cards she reads');
  const one = await readingWith('Calm');
  assert.strictEqual(missedIn(one?.text), `What I couldn't use: ${APP}`, 'the app says it, and the images are named');
  assert.deepStrictEqual(one?.acts, ['Build it', 'Cancel'], 'a reading that waits behind Build it');

  // 2. a correction in which she gives words of her own, and copies the app's: hers come after, and theirs once
  await queue(reading('Warm', `${APP} ${HERS}`));
  const mark2 = await typed('warmer, please');
  await heard(mark2, 'Mood: Warm');
  const two = await readingWith('Warm');
  assert.strictEqual(missedIn(two?.text), `What I couldn't use: ${APP} ${HERS}`, 'theirs come first, then hers');

  // 3. Build it sends the builder the same line, and the build's record keeps it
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
  // the build reads its pictures from their files before it is sent
  await page.waitForFunction(() => Reflect.get(window, 'built').length > 0);
  const [build] = await built();
  assert.strictEqual(build?.vibe, true, 'a vibe build');
  assert(build?.request.endsWith(`What I couldn't use: ${APP} ${HERS}`), 'the builder is sent the line');
  assert.deepStrictEqual(
    (await recorded()).map(r => missedIn(r)),
    [`What I couldn't use: ${APP} ${HERS}`],
    'and the build keeps it as the reading it was sent',
  );

  // 4. on a board that isn't a prototype the reading has them too, and Start and build sends them
  await goTo('mood');
  await queue(reading('Bright', '', true));
  const mark3 = await typed('/vibe landing page');
  await heard(mark3, 'Mood: Bright');
  const third = await readingWith('Bright');
  assert.strictEqual(missedIn(third?.text), `What I couldn't use: ${APP}`, 'in the reading, as on a prototype board');
  assert.deepStrictEqual(third?.acts, ['Start and build', 'Not now']);
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Bright</h1>;\n' }, reply: 'Built.' });
  await page.locator('#mcList .m-acts button', { hasText: 'Start and build' }).click();
  await page.waitForFunction(
    () =>
      window.__fenmyr.curBoard().kind === 'prototype' &&
      [...document.querySelectorAll('#mcList .m-summary li')].some(li =>
        (li.textContent ?? '').includes('Vibe build · design set aside'),
      ),
  );
  await page.waitForFunction(() => Reflect.get(window, 'built').length > 1);
  const [, other] = await built();
  assert(other?.request.endsWith(`What I couldn't use: ${APP}`), 'the line goes to the builder from there');
  assert.deepStrictEqual(
    (await recorded()).map(r => missedIn(r)),
    [`What I couldn't use: ${APP}`],
    'and is kept',
  );

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeMissed: ok');
} finally {
  await l.close();
}

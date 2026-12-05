// After a vibe build, builds stay vibe builds. The board she is asked on says its prototype's last build was a vibe
// build, so a build she asks for in her reply, such as "make it warmer", is a vibe build too: it is sent her last reading
// with the request and its block says the design was set aside. A build with "followDesign" is an ordinary one, whose
// block has no such line, and from then on the board no longer says vibe. Her replies and the code agent are faked, in a
// temp repo.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { type Card, isRecord } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';
import { png } from './support/png.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';
import { templateChat } from './support/templateChat.ts';

const { repo } = freshRepo('fenmyr-vibe-follow-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();

const l = await launch({ claude: true });
const standIn = buildStandIn(l);
const { page } = l;
const { lines, heard, menuShown } = templateChat(page);

type Sent = { board: string };
type Built = { vibe: boolean; request: string };

const VIBE_LINE = 'Vibe build · design set aside';
const queue = (r: object) => page.evaluate(r => Reflect.get(window, 'replies').push(r), r);
const sent = (): Promise<Sent[]> => page.evaluate(() => Reflect.get(window, 'sent'));
const built = (): Promise<Built[]> => page.evaluate(() => Reflect.get(window, 'built'));
const asked = (n: number) =>
  page.waitForFunction(n => Reflect.get(window, 'sent').length === n, n).then(() => still(page));
const started = (n: number) => page.waitForFunction(n => Reflect.get(window, 'built').length === n, n);
// what her explanation says once the build has ended, since the block is written before it
const landed = (reply: string) =>
  page.waitForFunction(
    t => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent === t),
    reply,
  );
// the prototype as the board she was sent said it
function prototypeOf(s: Sent | undefined) {
  const board: unknown = s && JSON.parse(s.board);
  assert(isRecord(board) && isRecord(board.prototype), 'the board she is sent has its prototype');
  return board.prototype;
}
const blocks = (): Promise<string[][]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('#mcList .mc-msg.bare')].map(m =>
      [...m.querySelectorAll('.m-summary li')].map(li => li.textContent ?? ''),
    ),
  );
// Typed and sent with Ctrl+Enter, which sends words as well as a command; Enter alone adds a line to words
async function typed(text: string) {
  const mark = (await lines()).length;
  await page.fill('#mcInput', text);
  if (await menuShown()) await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Enter');
  return mark;
}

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
      const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Landing', stack: 'react' });
      await window.Fenmyr.save({
        id: 'pb',
        name: 'Landing',
        folder: 'pf',
        kind: 'prototype',
        proto,
        cards,
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('pb');
      Reflect.set(window, 'sent', []);
      Reflect.set(window, 'replies', []);
      Reflect.set(window, 'built', []);
      window.Fenmyr.ask = async (_prompt, board) => {
        Reflect.get(window, 'sent').push({ board: JSON.stringify(board) });
        return JSON.stringify(Reflect.get(window, 'replies').shift() ?? { say: 'Nothing queued.' });
      };
      const real = window.Fenmyr.protoBuild;
      window.Fenmyr.protoBuild = async a => {
        Reflect.get(window, 'built').push({ vibe: a.vibe, request: a.request });
        return real(a);
      };
    },
    { repo, picture: png(40, 30) },
  );
  git('add', '-A');
  git('commit', '-qm', 'start');
  await page.waitForFunction(() => document.querySelector('#cards .card[data-id="i"]'));
  await page.waitForSelector('#mcInput', { state: 'visible' });
  await still(page);

  // 1. a vibe build from her reading, which is what the following builds are on
  await queue({
    say: 'Here’s how it feels to me.',
    vibe: { mood: 'Warm', palette: [{ role: 'background', hex: '#fff3e0', from: 'the photo' }] },
  });
  const mark = await typed('/vibe landing page');
  await heard(mark, 'Mood: Warm');
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>One</h1>;\n' }, reply: 'First built.' });
  await page.locator('#mcList .m-acts button', { hasText: /^Build it$/ }).click();
  await landed('First built.');
  const [first] = await built();
  assert.strictEqual(first?.vibe, true, 'the first is a vibe build');
  const reading = first?.request.slice(first.request.indexOf("MYRA'S READING OF THE BOARD'S MOOD"));
  assert(reading?.includes('Mood: Warm'), 'with her reading');

  // 2. a build she asks for next is a vibe build, sent that reading again
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Two</h1>;\n' }, reply: 'Second built.' });
  await queue({ say: 'Making it warmer.', build: { request: 'Make it warmer' } });
  const mark2 = await typed('make it warmer');
  await heard(mark2, 'Making it warmer.');
  assert.strictEqual(prototypeOf((await sent())[1]).vibe, true, 'her board says the last build was a vibe build');
  await started(2);
  const second = (await built())[1];
  assert.strictEqual(second?.vibe, true, 'a vibe build too');
  assert(second.request.startsWith('Make it warmer'), 'for what she asked');
  assert(second.request.endsWith(reading ?? ''), 'with the reading the first was sent');
  await landed('Second built.');
  const two = await blocks();
  assert.strictEqual(two.length, 2, 'two blocks');
  assert(
    two.every(b => b.includes(VIBE_LINE)),
    'each says the design was set aside',
  );

  // 3. followDesign makes it an ordinary build
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Three</h1>;\n' }, reply: 'Third built.' });
  await queue({ say: 'Following the design.', build: { request: 'Follow the design', followDesign: true } });
  const mark3 = await typed('follow the design again');
  await heard(mark3, 'Following the design.');
  assert.strictEqual(prototypeOf((await sent())[2]).vibe, true, 'her board still said vibe when she was asked');
  await started(3);
  const third = (await built())[2];
  assert.strictEqual(third?.vibe, false, 'an ordinary build');
  assert.strictEqual(third.request, 'Follow the design', 'with the request alone');
  await landed('Third built.');
  const three = await blocks();
  assert.strictEqual(three.length, 3, 'three blocks');
  assert(three[0]?.includes(VIBE_LINE) && three[1]?.includes(VIBE_LINE), 'the first two still say it');
  assert(!three[2]?.includes(VIBE_LINE), 'the third does not');

  // 4. and her board no longer says vibe
  await queue({ say: 'Hello.' });
  const mark4 = await typed('hello');
  await heard(mark4, 'Hello.');
  await asked(4);
  const proto = prototypeOf((await sent())[3]);
  assert(!('vibe' in proto), 'no vibe on her board once the last build followed the design');
  assert.strictEqual((await built()).length, 3, 'and no build started');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeFollow: ok');
} finally {
  await l.close();
}

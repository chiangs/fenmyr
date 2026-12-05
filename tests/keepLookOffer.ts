// Myra's offer to keep a vibe build's look, after the build ends. It comes once for a board on this computer, under the
// build that ends a vibe build and never under an ordinary one; not while she is quiet, which doesn't use it up; and not in
// the same breath as her offer of the rules and design cards, which would crowd it, so it waits for the next vibe build.
// Her replies and the code agent are stand-ins, in a temp repo. A build is checked for the absence of an offer by the build
// after it, since a build's offers are made before the next one starts.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import type { Card } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';
import { templateChat } from './support/templateChat.ts';

const { work, repo } = freshRepo('fenmyr-keep-look-offer-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();

const l = await launch({ claude: true, lookOffer: true, guidesOffer: true });
const standIn = buildStandIn(l);
const { page } = l;
const { lines, heard, menuShown } = templateChat(page);

const OFFER =
  'Happy with how it looks? I can keep it as a design guide and tokens on the board, so later builds follow it.';
const GUIDES = 'I can keep rules and design just for this prototype, on top of the repo’s. Shall I add the two cards?';

const queue = (r: object) => page.evaluate(r => Reflect.get(window, 'replies').push(r), r);
const landed = (reply: string) =>
  page.waitForFunction(
    t => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent === t),
    reply,
  );
const said = (text: string) => landed(text).then(() => still(page));
// Typed and sent with Ctrl+Enter, which sends words as well as a command; Enter alone adds a line to words
async function typed(text: string) {
  const mark = (await lines()).length;
  await page.fill('#mcInput', text);
  if (await menuShown()) await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Enter');
  return mark;
}
let written = 0;
// each build writes a file of its own, so every build changes something
const file = () => {
  const name = `F${++written}`;
  return { [`src/${name}.tsx`]: `export const ${name} = () => <h1>${name}</h1>;\n` };
};
// how many builds have started on the open board, which is when the build before them has ended and been looked at
const started = (n: number) =>
  page.waitForFunction(
    n =>
      (window.__fenmyr.curBoard().chat ?? []).flatMap(m => m.acts ?? []).filter(a => a.kind === 'build' && a.start)
        .length === n,
    n,
  );

// a /vibe, her reading and Build it, which ends when the build has
async function firstVibe(built: string) {
  await queue({ say: 'Here’s how it feels to me.', vibe: { mood: 'Warm', palette: [] } });
  const mark = await typed('/vibe landing page');
  await heard(mark, 'Mood: Warm');
  standIn.next({ files: file(), reply: built });
  await page.locator('#mcList .m-acts button', { hasText: /^Build it$/ }).click();
  await landed(built);
}
// A build she asks for: a vibe build when the last one was, an ordinary one when it wasn't. `during` is run while the build
// is held, once it has started, so what it changes is changed after the build before it has ended and before this one does.
async function asked(request: string, built: string, during?: () => Promise<void>) {
  standIn.next({ files: file(), reply: built, ...(during ? { hold: true } : {}) });
  await queue({ say: `Doing: ${request}.`, build: { request } });
  const mark = await typed(request);
  await heard(mark, `Doing: ${request}.`);
  if (during) {
    await during();
    standIn.release();
  }
  await landed(built);
}
const goTo = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, id);
  await page.waitForSelector('#mcInput', { state: 'visible' });
  await still(page);
};
const index = async (text: string) => (await lines()).findIndex(m => m.text === text);
const count = async (text: string) => (await lines()).filter(m => m.text === text).length;
const remembered = (): Promise<unknown> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:lookOffered') ?? '[]'));
const mood = (id: string, x: number): Card => ({
  id,
  type: 'colour',
  x,
  y: 0,
  w: 120,
  h: 150,
  hex: '#f0b04a',
  name: id,
});
const cards: Card[] = [
  mood('c1', 0),
  mood('c2', 150),
  { id: 'n', type: 'note', x: 300, y: 0, w: 220, h: 140, body: 'Quiet mornings' },
];
const guides: Card[] = [
  { id: 'r', type: 'doc', x: 0, y: -400, w: 240, h: 52, title: 'Rules', role: 'rules' },
  { id: 'd', type: 'doc', x: 300, y: -400, w: 240, h: 52, title: 'Design', role: 'design' },
];

try {
  await page.evaluate(
    async ({ repo, cards, guides }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
        order: {},
      });
      // b has the rules and design cards already, so no offer of them competes with this one; a has not
      const boards: { id: string; name: string; own: Card[] }[] = [
        { id: 'a', name: 'Landing', own: cards },
        { id: 'b', name: 'Menu', own: [...cards, ...guides] },
      ];
      for (const { id, name, own } of boards) {
        const proto = await window.Fenmyr.protoCreate({ root: repo, name, stack: 'react' });
        await window.Fenmyr.save({ id, name, folder: 'pf', kind: 'prototype', proto, cards: own, wires: [], tray: [] });
      }
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('b');
      Reflect.set(window, 'replies', []);
      window.Fenmyr.ask = async () =>
        JSON.stringify(Reflect.get(window, 'replies').shift() ?? { say: 'Nothing queued.' });
    },
    {
      repo,
      cards,
      guides,
    },
  );
  git('add', '-A');
  git('commit', '-qm', 'start');
  await page.waitForSelector('#mcInput', { state: 'visible' });
  await still(page);

  // board b, which has its guide cards: an ordinary build is no vibe build, so it brings no offer
  await asked('Make the menu', 'Menu built.');
  // a vibe build while she is quiet says nothing, and doesn't use the offer up
  await page.evaluate(() => window.__fenmyr.setGreet(false, 'quiet'));
  await firstVibe('Vibe built.');
  // her next vibe build is the one she offers under, which shows the two before it left nothing; she is not quiet by then
  await asked('Make it warmer', 'Warmer built.', async () => {
    await started(3);
    await page.evaluate(() => window.__fenmyr.setGreet(false, 'normal'));
  });
  await said(OFFER);
  const lined = await lines();
  const at = await index(OFFER);
  assert.strictEqual(await count(OFFER), 1, 'one offer');
  assert(at > (await index('Warmer built.')), 'under the build that ended the vibe build');
  assert(at > lined.findIndex(m => m.who === 'me' && m.text === 'Make it warmer'), 'and not under the two before');
  assert.deepStrictEqual(lined[at]?.acts, ['Keep the look', 'Not now'], 'with Keep the look and Not now');
  assert.deepStrictEqual(await remembered(), ['b'], 'it is remembered for the board, on this computer');
  assert.strictEqual(await count(GUIDES), 0, 'and she didn’t offer the guide cards, which this board has');

  // once for a board: later vibe builds don't bring it again
  await asked('Bigger headline', 'Bigger built.');
  await asked('Smaller footer', 'Smaller built.');
  await still(page);
  assert.strictEqual(await count(OFFER), 1, 'no second offer');

  // board a, which lacks the guide cards: the first build is a vibe build and she offers them, so the look waits
  await goTo('a');
  await firstVibe('A vibe built.');
  await said(GUIDES);
  assert.deepStrictEqual((await lines()).find(m => m.text === GUIDES)?.acts, ['Add them', 'Not now']);
  await asked('Make it warmer', 'A warmer built.');
  await said(OFFER);
  const second = await lines();
  assert.strictEqual(await count(OFFER), 1, 'one look offer');
  assert(
    (await index(OFFER)) > second.findIndex(m => m.who === 'me' && m.text === 'Make it warmer'),
    'under the next vibe build, not the one that brought the guide cards’ offer',
  );
  assert((await index(OFFER)) > (await index(GUIDES)), 'after the offer of the guide cards');
  assert.deepStrictEqual(await remembered(), ['b', 'a'], 'and that board is remembered too');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('keepLookOffer: ok');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}

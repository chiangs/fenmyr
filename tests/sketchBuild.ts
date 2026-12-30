// A build is sent pen strokes as sketches: one picture and one entry for each, not one for every stroke. A board of a note,
// a scribble of 30 loose strokes, a wireframe screen with 3 strokes drawn on it and a section named Login with 2 strokes
// far apart inside it is sent 3 pictures (the scribble, the screen and the section's strokes) and 1 sketch entry, no
// drawing entry, and the screen and the section each say how many strokes they hold, so no id is listed twice. With the screen out of
// view, its strokes are sent on their own. The chip's estimate counts the same 3 pictures and charges them what the build
// then is charged for them, to the token: each sketch by the size it is drawn at and the screen by the device pixels the
// host captures, on a display of 1.25 pixels to a CSS pixel and with the board zoomed out so that the screen's size in
// device pixels is not a whole number. With the screen out of view the estimate still counts it, so it is never less than the build's charge.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { PICTURE_TOKENS } from '../src/shared/contextFit.ts';
import { type Card, isRecord } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { calm } from './support/calm.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { repo } = freshRepo('fenmyr-sketch-build-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
// 1.25 device pixels to a CSS pixel, so a picture taken of the screen is not the size of its rect, on a screen big enough
// for the window to stay 1440 by 900 CSS pixels, where the prototype's canvas is not folded away
const l = await launch({
  claude: true,
  flags: ['--force-device-scale-factor=1.25', '--ozone-override-screen-size=1800,1125'],
});
const standIn = buildStandIn(l);
const { page } = l;

const stroke = (id: string, x: number, y: number): Card => ({
  id,
  type: 'drawing',
  x,
  y,
  w: 60,
  h: 40,
  ow: 60,
  oh: 40,
  pts: [
    [5, 5, 0],
    [55, 35, 120],
  ],
});
const cards: Card[] = [
  { id: 'n1', type: 'note', x: 40, y: 40, w: 220, h: 120, body: 'Show the total first' },
  { id: 'scr', type: 'screen', x: 400, y: 40, w: 300, h: 500, device: 'iPhone', radius: 44, name: 'Home' },
  { id: 'sec', type: 'section', x: 900, y: 40, w: 520, h: 300, name: 'Login' },
  // 30 strokes 20 apart, a pen's reach covers, below the screen and clear of the section
  ...Array.from({ length: 30 }, (_, i) => stroke(`sc${i}`, 40 + i * 20, 600)),
  stroke('on1', 430, 100),
  stroke('on2', 430, 200),
  stroke('on3', 430, 300),
  // 300 apart, which no pen's reach covers, so only the section holds them together
  stroke('in1', 930, 100),
  stroke('in2', 1230, 100),
];

const CHIP = '#mcSees .mcs-chip.board';
const build = (request: string) =>
  page.evaluate(r => window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: r } }, r), request);
const landed = (reply: string) =>
  page.waitForFunction(
    t => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent === t),
    reply,
  );
const look = async (x: number, z = 1) => {
  await page.evaluate(
    ([x, z]) => {
      Object.assign(window.__fenmyr.view, { x, y: 0, z });
      window.__fenmyr.applyView();
    },
    [x, z],
  );
  await calm(page);
};
// the pictures part of what a build from every card would take, as the chip works it out, and of what the newest build was
// charged by the host for the pictures it was sent
const WINDOW = 200_000;
const estimated = () =>
  page.evaluate(w => window.__fenmyr.buildUse([], w).parts.find(p => p.kind === 'pictures'), WINDOW);
const used = () =>
  page.evaluate(() =>
    window.__fenmyr
      .curBoard()
      ?.chat?.flatMap(m =>
        (m.acts ?? []).flatMap(a => ('kind' in a && a.kind === 'build' && a.start?.use ? [a.start.use] : [])),
      )
      .at(-1),
  );
const charged = async () => (await used())?.parts.find(p => p.kind === 'pictures');
const screenInView = () =>
  page.evaluate(() => {
    const r = document.querySelector('#cards .card[data-id="scr"]')?.getBoundingClientRect();
    return !!r && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  });
// the cards and the pictures a build's prompt lists: each card's type, id and the fields the builder is told about, and
// each picture's name
function sent(prompt: string) {
  const found = /\nTHE CARDS ON THE BOARD \([^\n]*\):\n([\s\S]*?)\n\nPICTURES OF THEM[^\n]*\n([\s\S]*?)\n\n/.exec(
    prompt,
  );
  assert(found, 'the prompt has its cards and its pictures');
  const [, list = '', pictures = ''] = found,
    parsed: unknown = JSON.parse(list);
  assert(Array.isArray(parsed), 'the cards are a list');
  const entries = parsed.flatMap((c: unknown) => (isRecord(c) ? [c] : []));
  const names = pictures.split('\n').map(p => /\.png \((.*)\)$/.exec(p)?.[1]);
  assert(
    names.every(n => n !== undefined),
    `each picture line names its picture: ${pictures}`,
  );
  return { list, entries, names: names.sort() };
}

try {
  await page.evaluate(
    async ({ repo, cards }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
        order: {},
      });
      const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Sketches', stack: 'react' });
      await window.Fenmyr.save({
        id: 'pb',
        name: 'Sketches',
        folder: 'pf',
        kind: 'prototype',
        proto,
        cards,
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('pb');
    },
    { repo, cards },
  );
  git('add', '-A');
  git('commit', '-qm', 'start');
  await page.waitForFunction(() => document.querySelector('#cards .card[data-id="scr"]'));
  await look(0);
  assert(await screenInView(), 'the screen is in view');

  // The chat opens with a prototype. Its chip says what a build would take with nothing selected: 3 pictures, each at
  // the size it will be sent, are a few hundred tokens, under 1% of the 200,000 window with the few cards. A picture of
  // every stroke would be the 20 a build takes, and each at the most a picture can cost would be 7.2% for the 3.
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await still(page);
  await page.waitForFunction(
    sel => (document.querySelector<HTMLElement>(sel)?.dataset.tip ?? '').includes('A build from these cards'),
    CHIP,
  );
  const tip = await page.evaluate(sel => document.querySelector<HTMLElement>(sel)?.dataset.tip ?? '', CHIP);
  assert.match(
    tip,
    /A build from these cards: under 1% of the context/,
    `3 pictures, not 20, and not at the most: ${tip}`,
  );
  const guess = await estimated();
  assert.strictEqual(guess?.count, 3, 'the estimate counts the 3 pictures');
  assert(guess.tokens < PICTURE_TOKENS, `and all 3 cost less than one at the most: ${guess.tokens}`);

  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>One</h1>;\n' }, reply: 'First.' });
  await build('Build it.');
  await landed('First.');
  assert.deepStrictEqual(
    await charged(),
    guess,
    'the build is charged for its pictures what the estimate said, to the token',
  );
  const inView = await used();
  assert.deepStrictEqual([inView?.unseen, inView?.sketched], [[], []], 'the screen in view has its own picture');
  const first = sent(standIn.builds()[0] ?? '');
  assert.deepStrictEqual(
    first.names,
    ['screen Home', 'sketch Login', 'sketch sc0'],
    'a picture each of the screen, the section’s sketch and the scribble, named for the first stroke of the one with no name',
  );
  assert.deepStrictEqual(
    first.entries.map(c => c.type),
    ['note', 'screen', 'section', 'sketch'],
    'with an entry for each card and the loose sketch, and none for a drawing',
  );
  assert.strictEqual(new Set(first.entries.map(c => c.id)).size, first.entries.length, 'and no id twice');
  assert(!first.list.includes('"type":"drawing"') && !first.list.includes('"pts"'), 'and no stroke');
  assert.deepStrictEqual(
    first.entries.filter(c => c.type === 'sketch'),
    [{ id: 'sc0', type: 'sketch', strokes: 30 }],
    'the scribble, which has no name, has none',
  );
  assert.strictEqual(
    first.entries.find(c => c.type === 'section')?.sketched,
    2,
    'the section says how many strokes it holds, and its picture is them',
  );
  assert.strictEqual(
    first.entries.find(c => c.type === 'screen')?.sketched,
    3,
    'the screen says how many strokes are drawn on it, which its own picture shows',
  );

  // out of view the screen has no picture of its own, so its strokes go as a picture of their own
  await look(-3000);
  assert(!(await screenInView()), 'the screen is out of view');
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Two</h1>;\n' }, reply: 'Second.' });
  await build('Build it again.');
  await landed('Second.');
  const second = sent(standIn.builds()[1] ?? '');
  const [guessed, paid] = [await estimated(), await charged()];
  assert.strictEqual(guessed?.count, paid?.count, 'the estimate counts the 3 pictures the build sent');
  assert(
    guessed && paid && guessed.tokens >= paid.tokens,
    `it still counts the screen, so it is never under what the build was charged: ${guessed?.tokens} for ${paid?.tokens}`,
  );
  assert.deepStrictEqual(
    second.names,
    ['sketch Login', 'sketch on Home', 'sketch sc0'],
    'the screen’s strokes are sent drawn alone, and the screen’s own picture is not',
  );
  const away = await used();
  assert.deepStrictEqual(
    [away?.unseen, away?.sketched],
    [['scr'], ['scr']],
    'and the build keeps that its sketch went',
  );
  assert.strictEqual(second.entries.find(c => c.type === 'screen')?.sketched, 3, 'and it still says how many');

  // zoomed out the screen is 210 by 350 CSS pixels, 262.5 by 437.5 device pixels, and the picture is taken at whole ones
  await look(0, 0.7);
  assert(await screenInView(), 'the screen is in view again, smaller');
  const small = await page.evaluate(
    () => document.querySelector('#cards .card[data-id="scr"]')?.getBoundingClientRect().width,
  );
  assert(small && Math.abs(small - 210) < 0.5, `at 70% it is about 210 px wide: ${small}`);
  const zoomed = await estimated();
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Three</h1>;\n' }, reply: 'Third.' });
  await build('Build it a third time.');
  await landed('Third.');
  assert.deepStrictEqual(
    await charged(),
    zoomed,
    'the screen is charged what its picture was, taken at the rounded size',
  );
  assert.notDeepStrictEqual(zoomed, guess, 'which is not what it cost at full size');
} finally {
  await l.close();
}
console.log('SKETCH BUILD OK');

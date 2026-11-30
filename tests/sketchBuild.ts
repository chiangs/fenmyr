// A build is sent pen strokes as sketches: one picture and one entry for each, not one for every stroke. A board of a note,
// a scribble of 30 loose strokes, a wireframe screen with 3 strokes drawn on it and a section named Login with 2 strokes
// far apart inside it is sent 3 pictures (the scribble, the screen and the section's strokes) and 1 sketch entry, no
// drawing entry, and the screen and the section each say how many strokes they hold, so no id is listed twice. With the screen out of
// view, its strokes are sent on their own. The chip's estimate counts the same 3 pictures.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { type Card, isRecord } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { calm } from './support/calm.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { repo } = freshRepo('fenmyr-sketch-build-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
const l = await launch({ claude: true });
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
const look = async (x: number) => {
  await page.evaluate(x => {
    Object.assign(window.__fenmyr.view, { x, y: 0, z: 1 });
    window.__fenmyr.applyView();
  }, x);
  await calm(page);
};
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

  // The chat opens with a prototype. Its chip says what a build would take with nothing selected: 3 pictures at 4,784
  // tokens are 7.2% of the 200,000 window, and the few cards under 1% more. A picture for every stroke would be the 20
  // a build takes, 47.8%.
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await still(page);
  await page.waitForFunction(
    sel => (document.querySelector<HTMLElement>(sel)?.dataset.tip ?? '').includes('A build from these cards'),
    CHIP,
  );
  const tip = await page.evaluate(sel => document.querySelector<HTMLElement>(sel)?.dataset.tip ?? '', CHIP);
  assert.match(tip, /A build from these cards: about 7% of the context/, `3 pictures, not 20: ${tip}`);

  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>One</h1>;\n' }, reply: 'First.' });
  await build('Build it.');
  await landed('First.');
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
  assert.deepStrictEqual(
    second.names,
    ['sketch Login', 'sketch on Home', 'sketch sc0'],
    'the screen’s strokes are sent drawn alone, and the screen’s own picture is not',
  );
  assert.strictEqual(second.entries.find(c => c.type === 'screen')?.sketched, 3, 'and it still says how many');
} finally {
  await l.close();
}
console.log('SKETCH BUILD OK');

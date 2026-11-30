// Myra asks for names, once (#564, C2). A question that includes 2 sketches with no name, or a build that does, is
// followed by one line of hers: "I can see 2 sketches without names. Name them and I'll know what each one is for ✦", or
// "…I'll build the right thing ✦" for a build, with a Show me button that stays after a click. A sketch in a section that
// has a name is not counted, and one she has mentioned is not mentioned again, however many times it is asked about.
// Show me fits the first unnamed sketch and shows the offer to name it, then the next, and after the last the first again;
// with one more unnamed sketch the line says "1 sketch without a name" and "Name it". On a prototype board a build gets
// the line below its block, and Show me on a sketch's own section with no name opens that name for typing.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import type { Card } from '../src/shared/model.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { calm } from './support/calm.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { rect, still } from './support/settled.ts';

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
  // two loose sketches, far apart: each two strokes a pen's reach apart
  stroke('a1', 100, 100),
  stroke('a2', 130, 100),
  { id: 'sec', type: 'section', x: 900, y: 100, w: 320, h: 200, r: 0, name: 'Login', look: 'sketch' },
  stroke('c1', 930, 130),
  stroke('c2', 1100, 200),
  stroke('b1', 1600, 900),
  stroke('b2', 1630, 900),
];
const A = ['a1', 'a2'];
const B = ['b1', 'b2'];
const EVERY = [...A, 'c1', 'c2', ...B, 'sec'];

const protoCards: Card[] = [
  { id: 'n1', type: 'note', x: 40, y: 40, w: 220, h: 120, body: 'Show the total first' },
  // the sketch's own section with no name yet, so it is the one unnamed sketch
  { id: 'ps', type: 'section', x: 400, y: 40, w: 300, h: 200, r: 0, name: '', look: 'sketch' },
  stroke('p1', 430, 80),
  stroke('p2', 560, 150),
];

const { repo } = freshRepo('fenmyr-sketch-ask-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
const l = await launch({
  boards: [{ id: 'sk', name: 'Sketches', cards, links: [], tray: [] }],
  open: 'sk',
  claude: true,
});
const standIn = buildStandIn(l);
const { page } = l;

async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
}

const TWO = "I can see 2 sketches without names. Name them and I'll know what each one is for ✦";
const ONE = "I can see 1 sketch without a name. Name it and I'll know what it is for ✦";
const BUILD = "I can see 1 sketch without a name. Name it and I'll build the right thing ✦";
const NUDGE = '#sketchNudge .sn-box';
const PAD = 14;

// the words of each of her lines, in order: what she says, before the buttons under it
const said = () =>
  page.evaluate(() => [...document.querySelectorAll('#mcList .mc-msg.myra')].map(m => m.firstChild?.textContent ?? ''));
const times = async (text: string) => (await said()).filter(t => t === text).length;
const showMe = (text: string) =>
  page.locator('#mcList .mc-msg', { hasText: text }).getByRole('button', { name: 'Show me' });
// selectOnly doesn't draw the strip, which a click does: applyToolbar draws it again
const pick = (ids: string[]) =>
  page.evaluate(ids => {
    window.__fenmyr.selectOnly(ids);
    window.__fenmyr.applyToolbar();
  }, ids);
// resolves once her answer, and so her line after it, is in
const ask = (q: string) => page.evaluate(q => window.__fenmyr.ask(q), q);
const look = async (x: number, y: number, z: number) => {
  await page.evaluate(
    v => {
      Object.assign(window.__fenmyr.view, v);
      window.__fenmyr.applyView();
    },
    { x, y, z },
  );
  await calm(page);
};
const zoom = () => page.evaluate(() => window.__fenmyr.view.z);

// the strokes' box with 14 px round it, as the offer draws it, on screen
const around = (ids: string[]) =>
  page.evaluate(
    ({ ids, pad }) => {
      const r = document.getElementById('stage')?.getBoundingClientRect(),
        v = window.__fenmyr.view,
        cs = window.__fenmyr.board.cards.filter(c => ids.includes(c.id));
      if (!r) throw new Error('no stage');
      const x0 = Math.min(...cs.map(c => c.x)),
        y0 = Math.min(...cs.map(c => c.y)),
        x1 = Math.max(...cs.map(c => c.x + c.w)),
        y1 = Math.max(...cs.map(c => c.y + c.h));
      return {
        x: r.left + v.x + (x0 - pad) * v.z,
        y: r.top + v.y + (y0 - pad) * v.z,
        w: (x1 - x0 + pad * 2) * v.z,
        h: (y1 - y0 + pad * 2) * v.z,
      };
    },
    { ids, pad: PAD },
  );
const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

// The offer is on these strokes and the view shows it clear of the chat, once the view has stopped moving.
async function offerOn(ids: string[], why: string) {
  await page.waitForSelector(NUDGE);
  await calm(page);
  const want = await around(ids),
    have = await rect(page, NUDGE),
    stage = await rect(page, '#stage'),
    chat = await rect(page, '#mChat');
  for (const [k, w] of [
    ['x', want.x],
    ['y', want.y],
    ['width', want.w],
    ['height', want.h],
  ] as const)
    assert(Math.abs(have[k] - w) <= 1.5, `${why}: the offer's ${k} is ${have[k]}, not ${w}`);
  assert(
    have.x >= stage.x &&
      have.y >= stage.y &&
      have.x + have.width <= stage.x + stage.width &&
      have.y + have.height <= stage.y + stage.height,
    `${why}: the offer is in view`,
  );
  assert(apart(have, chat), `${why}: and clear of the chat`);
}

await page.click('#mPill');
await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
await still(page);

await check('2 unnamed sketches and a named one, all asked about, get one line and a Show me button', async () => {
  await pick(EVERY);
  await ask('What do you make of these?');
  const all = await said();
  assert.strictEqual(await times(TWO), 1, `one line says it, of ${JSON.stringify(all)}`);
  assert(all.length > 1 && all.at(-1) === TWO, 'the last line, below her answer');
  assert.strictEqual(await showMe(TWO).count(), 1, 'with a Show me button');
});

await check('asked again, she does not say it again', async () => {
  const before = (await said()).length;
  await ask('And now?');
  assert(
    (await said()).length > before,
    'her answer to the second question is in, so her line for it would have been too',
  );
  assert.strictEqual(await times(TWO), 1, 'still one line');
});

await check('Show me steps through the unnamed sketches, the offer on each, and goes round', async () => {
  await look(0, 0, 1);
  const button = showMe(TWO);
  await button.click();
  await offerOn(A, 'the first press, the first sketch');
  assert(Math.abs((await zoom()) - 1.4) < 0.01, 'fitted: as close as a fit goes, not as it was');
  assert.strictEqual(await button.count(), 1, 'the button is still there');
  await button.click();
  await offerOn(B, 'the second press, the second sketch, off the screen before');
  await button.click();
  await offerOn(A, 'the third press, the first again');
});

await check('one more unnamed sketch, asked about alone, gets a line for one', async () => {
  const far = stroke('d1', 3000, 2000);
  await page.evaluate(c => {
    window.__fenmyr.board.cards.push(c);
    window.__fenmyr.renderCard(c, true);
  }, far);
  await pick(['d1']);
  await ask('What about this one?');
  assert.strictEqual(await times(ONE), 1, 'she says it of the one');
  assert.strictEqual(await times(TWO), 1, 'and the line before it is as it was');
  assert.strictEqual(await showMe(ONE).count(), 1, 'with a button of its own');
});

await check('a build that includes an unnamed sketch is followed by the line, once', async () => {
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
    { repo, cards: protoCards },
  );
  git('add', '-A');
  git('commit', '-qm', 'start');
  await page.waitForFunction(() => document.querySelector('#cards .card[data-id="ps"]'));
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await still(page);

  const build = (request: string) =>
    page.evaluate(r => window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: r } }, r), request);
  const landed = (reply: string) =>
    page.waitForFunction(
      t => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent === t),
      reply,
    );
  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>One</h1>;\n' }, reply: 'First.' });
  await build('Build it.');
  await page.waitForFunction(
    t => [...document.querySelectorAll('#mcList .mc-msg.myra')].some(m => m.firstChild?.textContent === t),
    BUILD,
  );
  await landed('First.');
  assert.strictEqual(await times(BUILD), 1, 'one line');
  const order = await page.evaluate(line => {
    const kids = [...document.querySelectorAll('#mcList > .mc-msg')];
    return {
      block: kids.findIndex(k => k.classList.contains('bare')),
      line: kids.findIndex(k => k.firstChild?.textContent === line),
    };
  }, BUILD);
  assert(order.block >= 0 && order.line > order.block, `below the build's block: ${JSON.stringify(order)}`);

  // the sketch is a section's own, so Show me opens its name for typing
  await showMe(BUILD).click();
  await page.waitForFunction(
    () => window.__fenmyr.editing === 'ps' && !!document.activeElement?.matches('.card.section .sec-name .text'),
  );
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__fenmyr.editing === null);

  standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>Two</h1>;\n' }, reply: 'Second.' });
  await build('Build it again.');
  await landed('Second.');
  assert.strictEqual(await times(BUILD), 1, 'a second build says nothing more of the same sketch');
});

assert.deepStrictEqual(l.errors, [], 'the page logged no error');
await l.close();
console.log('SKETCH ASK OK');

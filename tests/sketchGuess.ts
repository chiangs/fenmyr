// Myra guesses names for the sketches she is shown with none, and one Use these names button names them all at once
// (#566, 4b). Her reply's guesses stand in for the app's own "without names" line that turn, and the sketches she guessed
// count as mentioned. The button makes a sketch section of that name round exactly each guess's strokes, as one change
// with no name opened for typing, so one Undo takes them all back; a guess whose strokes are gone or named is skipped, and
// she says so when none is left. The button comes back with the chat, goes on a second press without naming twice, and on
// a build her guesses stand in for the line below the block too.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import type { Card } from '../src/shared/model.ts';
import { sketchesOf } from '../src/shared/sketches.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { replyChat } from './support/replyChat.ts';
import { quiet, still } from './support/settled.ts';

const PAD = 14;
const shots = process.env.SKETCH_SHOTS;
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
// five loose sketches far apart, each two strokes a pen's reach apart, and two sketch sections with no name, holding two
// and three
const cards: Card[] = [
  stroke('a1', 400, 200),
  stroke('a2', 430, 200),
  stroke('b1', 400, 500),
  stroke('b2', 430, 500),
  stroke('c1', 800, 200),
  stroke('c2', 830, 200),
  stroke('d1', 800, 500),
  stroke('d2', 830, 500),
  stroke('e1', 1200, 200),
  stroke('e2', 1230, 200),
  { id: 'us', type: 'section', x: 1200, y: 500, w: 320, h: 200, r: 0, name: '', look: 'sketch' },
  stroke('u1', 1230, 530),
  stroke('u2', 1400, 600),
  { id: 'us2', type: 'section', x: 1200, y: 800, w: 340, h: 200, r: 0, name: '', look: 'sketch' },
  stroke('v1', 1230, 830),
  stroke('v2', 1380, 900),
  stroke('v3', 1470, 830),
];
const A = ['a1', 'a2'];
const B = ['b1', 'b2'];
const C = ['c1', 'c2'];
const D = ['d1', 'd2'];
const E = ['e1', 'e2'];

const { repo } = freshRepo('fenmyr-sketch-guess-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
const l = await launch({
  boards: [
    { id: 'sk', name: 'Sketches', cards, links: [], tray: [], view: { x: 0, y: 0, z: 1 } },
    { id: 'other', name: 'Other', cards: [], links: [], tray: [] },
  ],
  open: 'sk',
  claude: true,
});
const standIn = buildStandIn(l);
const { page } = l;
const { answer, ask } = replyChat(page);
const c = checks({ progress: true });

const WITHOUT = /without (a name|names)/;
const said = () =>
  page.evaluate(() => [...document.querySelectorAll('#mcList .mc-msg.myra')].map(m => m.firstChild?.textContent ?? ''));
const asked = async () => (await said()).filter(t => WITHOUT.test(t));
const line = (text: string) => page.locator('#mcList .mc-msg', { hasText: text });
const useNames = (text: string) => line(text).getByRole('button', { name: 'Use these names' });
const boardCards = () => page.evaluate(() => window.__fenmyr.board.cards);
const sections = async () => (await boardCards()).flatMap(k => (k.type === 'section' ? [k] : []));
const pick = (ids: string[]) => page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
const guess = (strokes: string[], name: string) => ({ strokes, name });
// the strokes' box with 14 px round it, as a sketch section is drawn
const boxAround = (ids: string[]) => {
  const mine = cards.filter(k => ids.includes(k.id)),
    [x0, y0] = [Math.min(...mine.map(k => k.x)), Math.min(...mine.map(k => k.y))],
    [x1, y1] = [Math.max(...mine.map(k => k.x + k.w)), Math.max(...mine.map(k => k.y + k.h))];
  return [x0 - PAD, y0 - PAD, x1 - x0 + PAD * 2, y1 - y0 + PAD * 2];
};
async function reopen() {
  await page.evaluate(() => window.__fenmyr.openBoard('other'));
  await quiet(page);
  await page.evaluate(() => window.__fenmyr.openBoard('sk'));
  await quiet(page);
}
async function remove(ids: string[]) {
  await pick(ids);
  await page.locator('#stage').focus();
  await page.keyboard.press('Delete');
  await quiet(page);
}
async function undo() {
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await page.keyboard.press('Control+z');
  await quiet(page, { motion: false });
}
const shoot = async (text: string, name: string) => {
  if (!shots) return;
  for (const mode of ['light', 'dark'] as const) {
    await page.evaluate(m => document.querySelector<HTMLElement>(`[data-seg="theme"] [data-v="${m}"]`)?.click(), mode);
    await quiet(page, { motion: false });
    assert.strictEqual(await page.evaluate(() => document.body.classList.contains('dark')), mode === 'dark', mode);
    await line(text).screenshot({ path: `${shots}/${name}-${mode}.png` });
    await page.locator('#mChat').screenshot({ path: `${shots}/${name}-chat-${mode}.png` });
  }
};

const SAY1 = 'These look like a sign-in form and a settings page.';
const SAY2 = 'These look like a profile page and a help page.';

try {
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await still(page);

  await c.check('her guesses stand in for the app’s own line, with one Use these names button', async () => {
    await pick(['a1', 'b1']);
    await answer({
      say: SAY1,
      nameSketches: [guess(A, 'Sign in'), guess(B, 'Settings')],
    });
    await ask('What are these?');
    assert((await said()).includes(SAY1), 'her answer is in');
    assert.deepStrictEqual(await asked(), [], 'no line about sketches without names');
    assert.strictEqual(await useNames(SAY1).count(), 1, 'one Use these names button under her line');
    assert.strictEqual(await page.getByRole('button', { name: 'Use these names' }).count(), 1, 'and no other');
    assert.strictEqual(await page.getByRole('button', { name: 'Show me' }).count(), 0, 'and no Show me');
    await shoot(SAY1, 'guesses');
  });

  await c.check(
    'the sketches she guessed count as mentioned: a later answer without guesses says nothing of them',
    async () => {
      await answer({ say: 'Still the same two.' });
      await ask('And these?');
      assert((await said()).includes('Still the same two.'), 'her second answer is in');
      assert.deepStrictEqual(await asked(), [], 'still no line about sketches without names');
    },
  );

  await c.check(
    'pressing it makes a sketch section of each name round exactly its strokes, with no name open',
    async () => {
      await useNames(SAY1).click();
      await quiet(page);
      const all = await boardCards(),
        named = (await sections()).filter(s => s.look === 'sketch' && s.name);
      assert.deepStrictEqual(named.map(s => s.name).sort(), ['Settings', 'Sign in'], 'two sections, named as guessed');
      const found = sketchesOf(all);
      for (const [name, ids] of [
        ['Sign in', A],
        ['Settings', B],
      ] as const) {
        const sec = named.find(s => s.name === name);
        assert(sec, `a section named ${name}`);
        assert.deepStrictEqual([sec.x, sec.y, sec.w, sec.h], boxAround(ids), `${name} is 14 px round its two strokes`);
        assert.deepStrictEqual(found.find(s => s.in?.id === sec.id)?.strokes, ids, `${name} holds exactly its strokes`);
      }
      assert.strictEqual(await page.evaluate(() => window.__fenmyr.editing), null, 'no name is open for typing');
      assert.strictEqual(await page.locator('.card.section .sec-name .text:focus').count(), 0, 'nor focused');
      const tabs = await page.locator('#cards .card.section .sec-name .text').allTextContents();
      assert(tabs.includes('Sign in') && tabs.includes('Settings'), `the names are on the tabs: ${tabs}`);
      assert.strictEqual(await useNames(SAY1).count(), 0, 'the button is gone, since both are named');
    },
  );

  await c.check('one Undo takes both back', async () => {
    await undo();
    assert.deepStrictEqual(
      (await sections()).map(s => s.id),
      ['us', 'us2'],
      'only the sections that were there are left',
    );
    assert.strictEqual((await boardCards()).length, cards.length, 'and every stroke');
  });

  await c.check('the button comes back with the chat, and still works after Undo', async () => {
    await reopen();
    assert.strictEqual(await useNames(SAY1).count(), 1, 'drawn again when the board is opened again');
    const before = (await sections()).length;
    await pick([]);
    await useNames(SAY1).click();
    await quiet(page);
    assert.strictEqual((await sections()).length, before + 2, 'it names both again');
  });

  await c.check('a second press finds them named, and names nothing twice', async () => {
    await undo();
    await reopen();
    const button = await useNames(SAY1).elementHandle();
    assert(button, 'the button is drawn again');
    const before = (await sections()).length,
      named = async () => (await sections()).filter(s => s.look === 'sketch' && s.name).map(s => s.name);
    await button.click();
    await quiet(page);
    assert.deepStrictEqual((await named()).sort(), ['Settings', 'Sign in'], 'the first press names both');
    assert.strictEqual(await button.evaluate(b => b.isConnected), false, 'and takes the button away');
    // a press that reaches the button once it is gone, as two presses close together would
    await button.evaluate(b => b instanceof HTMLElement && b.click());
    await quiet(page);
    assert.deepStrictEqual((await named()).sort(), ['Settings', 'Sign in'], 'the second names nothing more');
    assert.strictEqual((await sections()).length, before + 2, 'two sections, none made twice');
    assert(
      (await said()).includes("I couldn't use those names: the sketches already have names, have changed or are gone."),
      'and she says why',
    );
  });

  await c.check('a guess with a stroke deleted before the press is skipped, and the other lands', async () => {
    await pick(['c1', 'd1']);
    await answer({ say: SAY2, nameSketches: [guess(C, 'Profile'), guess(D, 'Help')] });
    await ask('What about these?');
    assert.strictEqual(await useNames(SAY2).count(), 1, 'her second line has a button');
    await remove(['d2']);
    const before = (await sections()).length;
    await useNames(SAY2).click();
    await quiet(page);
    const secs = await sections();
    assert.strictEqual(secs.length, before + 1, 'one section is made');
    assert(
      secs.some(s => s.name === 'Profile'),
      'the one whose strokes are there',
    );
    assert(!secs.some(s => s.name === 'Help'), 'and not the one whose strokes are gone');
    assert(
      (await said()).some(
        t => t === 'I named 1 sketch and left 1 alone, since it already has a name, has changed or is gone.',
      ),
      'she says one was left',
    );
  });

  await c.check(
    'with none left to name, the press says so and changes nothing, and a redrawn chat has no button',
    async () => {
      await pick(['e1']);
      await answer({ say: 'This looks like a dialog.', nameSketches: [guess(E, 'Dialog')] });
      await ask('And this one?');
      assert.strictEqual(await useNames('This looks like a dialog.').count(), 1, 'a button for one guess');
      assert.strictEqual(
        await useNames('This looks like a dialog.').getAttribute('data-tip'),
        'Name the sketch “Dialog”',
        'its tooltip names one sketch as one',
      );
      await remove(E);
      const before = await boardCards();
      await useNames('This looks like a dialog.').click();
      await quiet(page);
      assert.deepStrictEqual(await boardCards(), before, 'the board is as it was');
      assert(
        (await said()).includes("I couldn't use that name: the sketch already has a name, has changed or is gone."),
        'she says why',
      );
      await reopen();
      assert.strictEqual(await useNames('This looks like a dialog.').count(), 0, 'drawn again, it has no button');
    },
  );

  await c.check('a guess for all of an unnamed sketch section’s strokes names that section', async () => {
    await pick(['u1']);
    await answer({ say: 'This looks like a totals panel.', nameSketches: [guess(['u1', 'u2'], 'Totals')] });
    await ask('What is this?');
    const before = (await sections()).length;
    await useNames('This looks like a totals panel.').click();
    await quiet(page);
    const secs = await sections();
    assert.strictEqual(secs.length, before, 'no section is added');
    assert.strictEqual(secs.find(s => s.id === 'us')?.name, 'Totals', 'the one it was in is named');
    assert.strictEqual(
      await page.locator('#cards [data-id="us"] .sec-name .text').textContent(),
      'Totals',
      'and its tab says so',
    );
  });

  await c.check('a guess for part of an unnamed sketch section makes a sketch inside it', async () => {
    await pick(['v1']);
    await answer({ say: 'This looks like a logo.', nameSketches: [guess(['v1'], 'Logo')] });
    await ask('And this?');
    const before = (await sections()).length;
    await useNames('This looks like a logo.').click();
    await quiet(page);
    const secs = await sections(),
      logo = secs.find(s => s.name === 'Logo'),
      found = sketchesOf(await boardCards());
    assert.strictEqual(secs.length, before + 1, 'a section is added');
    assert(logo, 'named Logo');
    assert.deepStrictEqual(found.find(s => s.in?.id === logo.id)?.strokes, ['v1'], 'round exactly its stroke');
    assert.strictEqual(secs.find(s => s.id === 'us2')?.name, '', 'the sketch it is in is still unnamed');
    assert.deepStrictEqual(found.find(s => s.in?.id === 'us2')?.strokes, ['v2', 'v3'], 'and has the other two');
  });

  // a build that starts from her reply says nothing more of sketches she guessed
  const protoCards: Card[] = [
    { id: 'ps', type: 'section', x: 400, y: 40, w: 300, h: 200, r: 0, name: '', look: 'sketch' },
    stroke('p1', 430, 80),
    stroke('p2', 560, 150),
  ];
  await c.check('on a prototype, her guesses stand in for the line below a build’s block too', async () => {
    await openPrototype(page, repo);
    await page.evaluate(async cs => {
      const b = await window.Fenmyr.load('pb');
      if (!b) throw new Error('no prototype board');
      await window.Fenmyr.save({ ...b, cards: cs });
      await window.__fenmyr.openBoard('sk');
      await window.__fenmyr.openBoard('pb');
    }, protoCards);
    git('add', '-A');
    git('commit', '-qm', 'start');
    await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
    await still(page);
    standIn.next({ files: { 'src/App.tsx': 'export const App = () => <h1>One</h1>;\n' }, reply: 'Built.' });
    const say = 'This looks like a sign-in form. Writing it now.';
    await page.evaluate(
      s =>
        window.__fenmyr.applyMyra(
          { say: s, build: { request: 'Build it.' }, nameSketches: [{ strokes: ['p1', 'p2'], name: 'Sign in' }] },
          'Build it.',
        ),
      say,
    );
    await page.waitForFunction(
      t => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent === t),
      'Built.',
    );
    assert.deepStrictEqual(await asked(), [], 'no line about sketches without names');
    assert.strictEqual(await useNames(say).count(), 1, 'her line has the button');
  });
  c.done();
} finally {
  await l.close();
}

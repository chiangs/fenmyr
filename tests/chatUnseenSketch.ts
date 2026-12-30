// A message about wireframe screens that are out of view. A screen's layout can't be pictured then, but the sketch drawn
// on it goes with the message as a picture of its own. Her prompt says so for each such screen, and so does the box under
// her reply. A screen with nothing drawn on it says only that it was out of view, and so does one whose sketch is past the
// most a message takes, or whose sketch can't be drawn. A sketch goes whatever its screen is called: a name longer than a
// file's may be, or one with a slash in it. Only the stand-in Claude Code is asked.
import assert from 'node:assert';
import { MAX_CHAT_SKETCHES } from '../src/shared/askFiles.ts';
import type { Card } from '../src/shared/model.ts';
import { askStandIn } from './support/askStandIn.ts';
import { calm } from './support/calm.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';

const screen = (id: string, i: number, name = `Screen ${id}`): Card => ({
  id,
  type: 'screen',
  x: i * 400,
  y: 4000,
  w: 300,
  h: 500,
  device: 'iPhone',
  radius: 44,
  name,
});
const stroke = (id: string, i: number): Card => ({
  id,
  type: 'drawing',
  x: i * 400 + 40,
  y: 4100,
  w: 60,
  h: 40,
  ow: 60,
  oh: 40,
  pts: [
    [5, 5, 0],
    [55, 35, 120],
  ],
});
const DRAWN = ['d0', 'd1', 'd2', 'd3'];
const LONG = 'Checkout, where the person picks a delivery slot and sees the total '.repeat(3).trim();
const cards: Card[] = [
  { id: 'n1', type: 'note', x: 40, y: 40, w: 220, h: 120, body: 'Show the total first' },
  screen('bare', 5),
  ...DRAWN.map((id, i) => screen(id, i)),
  ...DRAWN.map((id, i) => stroke(`on-${id}`, i)),
  screen('long', 6, LONG),
  stroke('on-long', 6),
  screen('slash', 7, 'Login / Sign up'),
  stroke('on-slash', 7),
];

const l = await launch({
  boards: [{ id: 'b', name: 'Screens', cards, links: [], tray: [], view: { x: 0, y: 0, z: 1 } }],
  open: 'b',
  claude: true,
});
const { page } = l;
const { sentFor } = askStandIn(l);
const c = checks();

const WITH =
    ' (a screen not in view, so its layout is missing, but the sketch drawn on it is among the sketches above)',
  WITHOUT = ' (a screen not in view)';
// what her prompt says of each screen, the sketches that went, and the lines of the box under her reply
async function ask(ids: string[], q: string) {
  const boxes = await page.locator('#mcList .m-summary.context').count();
  await page.evaluate(
    async ([ids, q]) => {
      window.__fenmyr.selectOnly(ids);
      window.__fenmyr.applyToolbar();
      await window.__fenmyr.ask(q);
    },
    [ids, q] as const,
  );
  const sent = await sentFor(q);
  await page.waitForFunction(n => document.querySelectorAll('#mcList .m-summary.context').length > n, boxes);
  const missing = /went without their picture: (.*)\. If that matters/.exec(sent.prompt)?.[1] ?? '';
  return {
    missing,
    sketches: sent.sketches.map(s => s.name),
    lines: await page.locator('#mcList .m-summary.context').last().locator('li').allTextContents(),
  };
}

try {
  await page.click('#mPill');
  await page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 0, y: 0, z: 1 });
    window.__fenmyr.applyView();
  });
  await calm(page);

  await c.check(
    'a screen whose sketch went is named with it, and one with nothing drawn on it is as it was',
    async () => {
      assert.deepStrictEqual(await ask(['d0', 'bare'], 'what are these two?'), {
        missing: `"bare"${WITHOUT}, "d0"${WITH}`,
        sketches: ['Screen d0'],
        lines: [
          '2 screens weren’t in view, so their layouts went without a picture',
          'The sketch on 1 of them went as a picture',
        ],
      });
    },
  );
  await c.check('one screen on its own', async () => {
    const { lines } = await ask(['d1'], 'and this one?');
    assert.deepStrictEqual(lines, [
      '1 screen wasn’t in view, so its layout went without a picture',
      'Its sketch went as a picture',
    ]);
  });
  await c.check('a screen with nothing drawn on it has no second line', async () => {
    // with nothing drawn on what is selected, the sketch drawn last goes instead, which is on no screen asked about
    const { missing, lines } = await ask(['bare'], 'and the plain one?');
    assert.deepStrictEqual(
      [missing, lines],
      [`"bare"${WITHOUT}`, ['1 screen wasn’t in view, so its layout went without a picture']],
    );
  });
  await c.check('a sketch past the most a message takes is not said to have gone', async () => {
    const { missing, sketches, lines } = await ask(DRAWN, 'and all four?');
    assert.strictEqual(sketches.length, MAX_CHAT_SKETCHES, 'three sketches go');
    const said = DRAWN.filter(id => missing.includes(`"${id}"${WITH}`));
    assert.deepStrictEqual(
      said.map(id => `Screen ${id}`).sort(),
      sketches.sort(),
      'and those three are named with theirs',
    );
    assert.deepStrictEqual(lines, [
      '4 screens weren’t in view, so their layouts went without a picture',
      'The sketches on 3 of them went as pictures',
    ]);
  });
  await c.check('a screen’s sketch goes when its name is too long for a file’s, or has a slash in it', async () => {
    const { missing, sketches, lines } = await ask(['long', 'slash'], 'and the ones with odd names?');
    assert.strictEqual(sketches.length, 2, `both sketches go: ${JSON.stringify(sketches)}`);
    assert(
      sketches.some(s => s.length > 100 && LONG.startsWith(s)),
      'the long one by the start of its name',
    );
    assert(sketches.includes('Login - Sign up'), 'and the other by all of its name');
    assert.deepStrictEqual(
      [missing, lines[1]],
      [`"long"${WITH}, "slash"${WITH}`, 'Their sketches went as pictures'],
      'and both are said to have gone',
    );
  });
  await c.check('a sketch that can’t be drawn is not said to have gone', async () => {
    await page.evaluate(() => {
      HTMLImageElement.prototype.decode = () => Promise.reject(new Error('not drawn'));
    });
    const { missing, sketches, lines } = await ask(['d2'], 'and one that fails?');
    assert.deepStrictEqual(
      [missing, sketches, lines],
      [`"d2"${WITHOUT}`, [], ['1 screen wasn’t in view, so its layout went without a picture']],
    );
  });
  assert.deepStrictEqual(l.errors, []);
  c.done();
} finally {
  await l.close();
}

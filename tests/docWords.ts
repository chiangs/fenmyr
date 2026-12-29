// A doc card says whether anything is in it by its icon: a page with lines once it holds something, and a blank, fainter page
// until then. Pointing at it says which, and it turns as the doc is typed in. The dot that said so before is gone.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { contrast } from '../src/web/ui/color.ts';
import { hex, parts } from './support/cardLook.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { quiet, still } from './support/settled.ts';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const doc = (id: string, y: number, more: object) => ({
  id,
  type: 'doc',
  x: 300,
  y,
  w: 240,
  h: 52,
  r: 0,
  title: id,
  ...more,
});
const cards = [
  doc('words', 0, { body: 'Some words' }),
  doc('empty', 100, {}),
  doc('spaces', 200, { body: ' \n ' }),
  doc('table', 400, {
    doc: {
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph' }] }] }],
        },
      ],
    },
  }),
  doc('divider', 500, { doc: { type: 'doc', content: [{ type: 'horizontalRule' }, { type: 'paragraph' }] } }),
  doc('blank', 600, { doc: { type: 'doc', content: [{ type: 'paragraph' }] } }),
  doc('image', 300, { body: '', doc: { type: 'doc', content: [{ type: 'image', attrs: { src: PIXEL } }] } }),
];
const start = (settings: Record<string, unknown>) =>
  launch({ boards: [{ id: 'b', name: 'B', v: BOARD_FORMAT, cards, links: [], tray: [] }], open: 'b', settings });

const c = checks();
const l = await start({ theme: 'light' });
const { page } = l;
const icon = (id: string) =>
  page.evaluate(id => {
    const card = document.querySelector(`#cards [data-id="${id}"]`),
      ico = card?.querySelector('.doc-ico'),
      pill = card?.querySelector('.pill');
    return {
      says: ico?.getAttribute('data-tip'),
      named: ico?.getAttribute('aria-label') === ico?.getAttribute('data-tip'),
      draws: ico?.querySelector('svg')?.getAttribute('data-ico'),
      dot: pill ? getComputedStyle(pill, '::after').content : '',
    };
  }, id);
const LINES = { named: true, draws: 'doc', dot: 'none' },
  BLANK = { says: 'Empty', named: true, draws: 'file', dot: 'none' };
try {
  await still(page);
  await c.check(
    'the icon has lines when the doc holds something, and is blank when it holds nothing, and there is no dot',
    async () => {
      assert.deepStrictEqual(await icon('words'), { says: 'Has words', ...LINES });
      assert.deepStrictEqual(await icon('image'), { says: 'Has images', ...LINES });
      for (const id of ['table', 'divider'])
        assert.deepStrictEqual(await icon(id), { says: 'Has content', ...LINES }, id);
      for (const id of ['empty', 'blank']) assert.deepStrictEqual(await icon(id), BLANK, id);
      assert.deepStrictEqual(await icon('spaces'), BLANK, 'spaces are no words');
    },
  );
  for (const [id, words] of [
    ['words', 'Has words'],
    ['empty', 'Empty'],
  ])
    await c.check(`pointing at the icon says "${words}"`, async () => {
      await page.mouse.move(5, 5);
      await page.locator(`#cards [data-id="${id}"] .doc-ico`).hover();
      await page.waitForFunction(w => document.querySelector('#tipLayer.on')?.textContent === w, words);
    });
  await c.check('it turns as the doc is typed in', async () => {
    await page.locator('#cards [data-id="empty"] .doc-ico').dblclick();
    await page.locator('.dv-prose').click();
    await page.keyboard.type('Now it has some');
    await quiet(page);
    assert.deepStrictEqual(await icon('empty'), { says: 'Has words', ...LINES });
  });
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
for (const [name, settings] of [
  ['Default light', { theme: 'light', lightTheme: 'default' }],
  ['Cranberry Jam', { theme: 'light', lightTheme: 'cranberry-jam' }],
  ['Clear', { theme: 'light', lightTheme: 'clear' }],
  ['Default dark', { theme: 'dark', darkTheme: 'default' }],
  ['Moss', { theme: 'dark', darkTheme: 'moss' }],
] as const)
  await c.check(`${name}: the blank icon is fainter than the one with lines, and still 3:1 on the card`, async () => {
    const l = await start({ ...settings, cardStyle: 'splash' });
    try {
      await still(l.page);
      await installPaint(l.page);
      const on = async (id: string) => {
        const [p] = await parts(l.page, id, { icon: '.cic' });
        assert.ok(p, `${id} has an icon`);
        return contrast(hex(p.fg), hex(p.bg));
      };
      const lines = await on('words'),
        blank = await on('empty');
      assert.ok(blank >= 3, `${blank.toFixed(2)}:1`);
      assert.ok(blank < lines, `${blank.toFixed(2)} against ${lines.toFixed(2)}`);
    } finally {
      await l.close();
    }
  });
c.done();

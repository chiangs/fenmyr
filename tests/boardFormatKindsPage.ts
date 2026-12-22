// What the app does with card types stored as `colour`, `voiceMemo`, `drawing`, `vaultNote` and `penShape` (format 9 to 10): a
// board of format 1 and one of format 9 draw each kind as itself, in its own style and not as the Unknown card, and the board
// file keeps the new ids; the toolbar keeps the ids a saved order calls its tools, and each tool still makes its card;
// double-clicking a shape still turns it into a pen shape; Layers shows each kind with the icon of its tool; a drawing has no
// resize corner. A vault note, copies, templates and zips are tests/boardFormatKindsStore.ts, the step on its own is
// tests/boardFormatKinds.ts, and Myra's side is tests/boardFormatKindsMyra.ts.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { TOOLBAR } from '../src/web/ui/toolbarTable.ts';
import { launch } from './support/launch.ts';
import { savesQuiet } from './support/saves.ts';
import { rect, still } from './support/settled.ts';
import { check } from './support/wireKit.ts';
import { board, card, rec } from './support/zipKit.ts';
import { readBoards } from './support/zipUi.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown> = {}) =>
  card(id, type, { x, y, w, h, r: 0, ...more });
const STROKE = [
  [0, 0, 0],
  [50, 30, 5],
  [100, 60, 9],
];
const SHAPE = [
  { x: 0, y: 0 },
  { x: 200, y: 40 },
  { x: 80, y: 120 },
];
// in format 1, as a board written before any of this: no v, a colour's name as label, a memo's words as text, a pill as
// tagText, and the old ids
const onPage = board('b1', {
  name: 'Kinds',
  cards: [
    at('sw', 'swatch', 60, 60, 120, 150, { hex: '#c0ffee', label: 'Zqcolour', tagText: 'Zqpill' }),
    at('au', 'audio', 220, 60, 290, 150, { title: 'Zqmemo', text: 'Zqmemowords', dur: 3 }),
    at('ik', 'ink', 560, 60, 100, 60, { pts: STROKE, pen: 'pen', size: 3, ink: 'ink', ow: 100, oh: 60 }),
    at('vn', 'vnote', 720, 60, 300, 270, { vault: 'v', path: 'a.md', title: 'Zqvault', tagText: 'Zqvaultpill' }),
    at('pt', 'path', 60, 300, 200, 120, { pts: SHAPE, closed: true, fill: '#ffdcd8', ow: 200, oh: 120 }),
    at('n', 'note', 320, 300, 220, 140, { name: 'Zqnote', text: 'Zqwords' }),
  ],
  tray: [at('tpt', 'path', 0, 0, 200, 120, { pts: SHAPE, ow: 200, oh: 120 })],
  view: { x: 0, y: 0, z: 1 },
});
// in format 9, as the last build wrote it: the new part names and the old ids of these five
const nine = board('b9', {
  v: 9,
  name: 'Nine',
  cards: [
    at('sw', 'swatch', 60, 60, 120, 150, { hex: '#a0ffee', name: 'Zqninecolour' }),
    at('au', 'audio', 220, 60, 290, 150, { title: 'Zqninememo', transcript: 'Zqninewords', dur: 5 }),
    at('ik', 'ink', 560, 60, 100, 60, { pts: STROKE, pen: 'pen', size: 3, ow: 100, oh: 60 }),
    at('pt', 'path', 60, 300, 200, 120, { pts: SHAPE, closed: true, ow: 200, oh: 120 }),
    at('sq', 'shape', 700, 300, 160, 160, { shape: 'rect', fill: 'gray', text: '' }),
    at('ar', 'audio', 900, 60, 290, 150, { title: 'Zqcut', rec: true, paused: true }),
  ],
  view: { x: 0, y: 0, z: 1 },
});
// a person's saved toolbar order calls the tools by the ids they have always had, these five first
const FIVE = ['swatch', 'audio', 'draw', 'pen', 'vnote'];
const order = [...FIVE, ...TOOLBAR.tools.map(t => t.id).filter(id => !FIVE.includes(id))];
const l = await launch({
  boards: [onPage, nine],
  open: 'b1',
  settings: { toolbar: { order, hidden: [] } },
  flags: ['--use-fake-device-for-media-stream'],
});
const { page } = l;

const cardsNow = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard().cards)));
const typesNow = async () => Object.fromEntries((await cardsNow()).map(c => [c.id, c.type]));
const open = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, id);
  await still(page);
};
// the app fits a board a moment after it opens and the side panel covers its left edge, so a card is brought into view
// before it is pressed
const bring = async (id: string) => {
  await page.evaluate(id => {
    const c = window.__fenmyr.curBoard().cards.find(x => x.id === id);
    if (c) window.__fenmyr.fit([c]);
  }, id);
  await still(page);
};
const picker = () => page.evaluate(() => !!document.getElementById('cpop')?.classList.contains('on'));
const flush = () => page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
// how a card is drawn: which kind its class says, the words only its own kind has, and the style only its own kind has
const look = (id: string) =>
  page.evaluate(id => {
    const el = document.querySelector(`#cards [data-id="${id}"]`),
      css = (selector: string | null) => {
        const e = selector ? el?.querySelector(selector) : el;
        return e ? getComputedStyle(e) : null;
      },
      text = (selector: string) => el?.querySelector(selector)?.textContent ?? null;
    return {
      kind: ['colour', 'voiceMemo', 'drawing', 'vaultNote', 'penShape', 'note', 'unknown'].find(k =>
        el?.classList.contains(k),
      ),
      name: text('.hex b'),
      chip: css('.chipcol')?.backgroundColor ?? null,
      title: text('.memo-top .text') ?? text('.vn-title'),
      words: text('.memo-tx'),
      memoBox: css(null)?.containerType ?? null,
      strokes: el?.querySelectorAll('svg path').length ?? 0,
      pointers: css(null)?.pointerEvents ?? null,
      frame: css(':scope > .card-paper')?.display ?? null,
      vaultBody: css('.card-content')?.display ?? null,
      gone: text('.vn-gone'),
    };
  }, id);

try {
  await check('a format 1 board draws each kind as itself, in its own style', async () => {
    assert.deepStrictEqual(
      await typesNow(),
      { sw: 'colour', au: 'voiceMemo', ik: 'drawing', vn: 'vaultNote', pt: 'penShape', n: 'note' },
      'the cards are held under their new ids, and none is the Unknown card',
    );
    assert.deepStrictEqual(
      await page.evaluate(() => window.__fenmyr.curBoard().tray.map(c => c.type)),
      ['penShape'],
      'and the one in Unsorted',
    );
    const sw = await look('sw');
    assert.deepStrictEqual(
      [sw.kind, sw.name, sw.chip],
      ['colour', 'Zqcolour', 'rgb(192, 255, 238)'],
      'a colour is drawn with its name and a chip of its colour',
    );
    const au = await look('au');
    assert.deepStrictEqual(
      [au.kind, au.title, au.words, au.memoBox],
      ['voiceMemo', 'Zqmemo', 'Zqmemowords', 'inline-size'],
      'a voice memo is drawn with its title, the words it was written out as, and a box its parts size themselves to',
    );
    const ik = await look('ik');
    assert.deepStrictEqual(
      [ik.kind, ik.strokes > 0, ik.pointers, ik.frame],
      ['drawing', true, 'none', 'none'],
      'a drawing is drawn as its strokes, with no frame, and a press goes through to the board',
    );
    const vn = await look('vn');
    assert.deepStrictEqual(
      [vn.kind, vn.title, vn.vaultBody],
      ['vaultNote', 'Zqvault', 'flex'],
      'a vault note is drawn with its title, in its own layout',
    );
    const pt = await look('pt');
    assert.deepStrictEqual(
      [pt.kind, pt.strokes > 0, pt.frame],
      ['penShape', true, 'none'],
      'a pen shape is drawn as its outline, with no frame',
    );
  });

  await check('the board file keeps the new ids, and opens again drawing them', async () => {
    await savesQuiet(page);
    await flush();
    const disk = readBoards(l.data).find(b => b.id === 'b1');
    assert.ok(disk, 'the board is saved');
    const typesIn = (cards: unknown) => (Array.isArray(cards) ? cards.map(c => rec(c).type) : []);
    assert.deepStrictEqual(
      [disk.v, typesIn(disk.cards), typesIn(disk.tray)],
      [BOARD_FORMAT, ['colour', 'voiceMemo', 'drawing', 'vaultNote', 'penShape', 'note'], ['penShape']],
      'the file says its format and holds each card under its new id, on the board and in Unsorted',
    );
    assert.ok(!/"type":"(swatch|audio|ink|vnote|path)"/.test(JSON.stringify(disk)), 'and no card says an old id');
    await page.reload();
    await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
    await still(page);
    assert.deepStrictEqual(
      [(await look('sw')).name, (await look('au')).words, (await look('vn')).title, (await look('pt')).kind],
      ['Zqcolour', 'Zqmemowords', 'Zqvault', 'penShape'],
      'it opens again drawing them',
    );
  });

  await check('a format 9 board draws each kind as itself too', async () => {
    await open('b9');
    assert.deepStrictEqual(
      await typesNow(),
      { sw: 'colour', au: 'voiceMemo', ik: 'drawing', pt: 'penShape', sq: 'shape', ar: 'voiceMemo' },
      'its cards are held under their new ids',
    );
    assert.deepStrictEqual(
      [(await look('sw')).name, (await look('au')).words, (await look('ik')).kind, (await look('pt')).kind],
      ['Zqninecolour', 'Zqninewords', 'drawing', 'penShape'],
      'and drawn with their words',
    );
    await flush();
    const disk = readBoards(l.data).find(b => b.id === 'b9');
    assert.deepStrictEqual(
      [disk?.v, JSON.stringify(rec(disk).cards).match(/"type":"[A-Za-z]+"/g)],
      [
        BOARD_FORMAT,
        [
          '"type":"colour"',
          '"type":"voiceMemo"',
          '"type":"drawing"',
          '"type":"penShape"',
          '"type":"shape"',
          '"type":"voiceMemo"',
        ],
      ],
      'and the file it saves says the current format and the new ids',
    );
  });

  await check('a recording cut short by closing the app is stopped when the board opens, and says so', async () => {
    await open('b9');
    const said = 'This recording got interrupted. Tap Replace to record again.';
    assert.deepStrictEqual(
      await page.evaluate(() => {
        const c = window.__fenmyr.curBoard().cards.find(x => x.id === 'ar');
        return c?.type === 'voiceMemo' ? [c.rec, c.paused, c.txNote] : null;
      }),
      [false, false, said],
      'a voice memo of an older board that was recording is not any more, and has the words for it',
    );
    assert.strictEqual((await look('ar')).words, said, 'and they are what the card shows');
  });

  await check('pressing a colour’s chip opens its picker, and the rest of the card only selects it', async () => {
    await open('b9');
    await bring('sw');
    // sleeps on purpose: a press is a single tap once the 420 ms double-tap window in canvas/release.ts has passed
    const apart = () => page.waitForFunction(until => Date.now() > until, Date.now() + 600);
    await page.click('#cards [data-id="sw"] .hex');
    assert.strictEqual(await picker(), false, 'the name and the code select a colour and open nothing');
    await apart();
    await page.click('#cards [data-id="sw"] .chipcol');
    await page.waitForFunction(() => document.getElementById('cpop')?.classList.contains('on'));
    await apart();
    await page.click('#cards [data-id="sw"] .hex');
    assert.strictEqual(await picker(), true, 'and the picker stays open when the colour it is for is pressed');
    await page.keyboard.press('Escape');
  });

  await check('a double-click on a shape turns it into a pen shape, and on a pen shape edits its points', async () => {
    await open('b9');
    const editing = () => page.evaluate(() => !!document.getElementById('stage')?.classList.contains('vec-mode'));
    await bring('sq');
    await page.dblclick('#cards [data-id="sq"]');
    await page.waitForFunction(() => document.getElementById('stage')?.classList.contains('vec-mode'));
    assert.strictEqual(
      (await typesNow()).sq,
      'penShape',
      'a rectangle is a pen shape once its points are being edited',
    );
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.getElementById('stage')?.classList.contains('vec-mode'));
    assert.strictEqual(await editing(), false, 'Enter finishes editing');
    await bring('pt');
    await page.dblclick('#cards [data-id="pt"]');
    await page.waitForFunction(() => document.getElementById('stage')?.classList.contains('vec-mode'));
    assert.strictEqual((await typesNow()).pt, 'penShape', 'and a pen shape from an older board edits its points too');
    await page.keyboard.press('Enter');
  });

  await check('the toolbar keeps the ids a saved order calls its tools, and each makes its card', async () => {
    await open('b9');
    const ids = await page.evaluate(() =>
      [...document.querySelectorAll('#tools > [data-add]')].map(b => b instanceof HTMLElement && b.dataset.add),
    );
    assert.deepStrictEqual(
      ids.slice(0, 5),
      FIVE,
      'a saved order of the old tool ids still sets the order of the tools',
    );
    const placed = async (tool: string, stop: () => Promise<void> = () => page.keyboard.press('Escape')) => {
      const had = new Set((await cardsNow()).map(c => c.id));
      await page.click(`#tools [data-add="${tool}"]`);
      // the Voice memo tool arms once the microphone answers, so the click waits for its ghost
      await page.waitForSelector('#ghost.on');
      const stage = await rect(page, '#stage');
      const [x, y] = [stage.x + stage.width * 0.55, stage.y + stage.height * 0.6];
      await page.mouse.move(x, y);
      await page.mouse.click(x, y);
      await still(page);
      await stop();
      await page.keyboard.press('Escape');
      await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
      return (await cardsNow()).filter(c => !had.has(c.id)).map(c => c.type);
    };
    assert.deepStrictEqual(
      await placed('swatch', async () => {
        await page.waitForFunction(() => document.getElementById('cpop')?.classList.contains('on'));
      }),
      ['colour'],
      'the Colour tool makes a colour',
    );
    assert.deepStrictEqual(await placed('audio'), ['voiceMemo'], 'the Voice memo tool makes a voice memo');
    const lastOf = async (type: string) => (await cardsNow()).findLast(c => c.type === type);
    assert.deepStrictEqual(
      [(await lastOf('colour'))?.autoName, (await lastOf('voiceMemo'))?.ready],
      [true, true],
      'a colour the tool makes is named after its colour, and a voice memo it makes is ready to record',
    );
    const stroke = async () => {
      const stage = await rect(page, '#stage');
      await page.mouse.move(stage.x + 300, stage.y + 200);
      await page.mouse.down();
      await page.mouse.move(stage.x + 460, stage.y + 260, { steps: 8 });
      await page.mouse.up();
    };
    const had = new Set((await cardsNow()).map(c => c.id));
    await page.click('#tools [data-add="draw"]');
    await stroke();
    await page.keyboard.press('Escape');
    assert.deepStrictEqual(
      (await cardsNow()).filter(c => !had.has(c.id)).map(c => c.type),
      ['drawing'],
      'the Draw tool leaves a drawing',
    );
    const before = new Set((await cardsNow()).map(c => c.id));
    await page.click('#tools [data-add="pen"]');
    const stage = await rect(page, '#stage');
    for (const [dx, dy] of [
      [600, 300],
      [760, 340],
      [680, 460],
    ] as const)
      await page.mouse.click(stage.x + dx, stage.y + dy);
    await page.keyboard.press('Enter');
    await still(page);
    assert.deepStrictEqual(
      (await cardsNow()).filter(c => !before.has(c.id)).map(c => c.type),
      ['penShape'],
      'the Pen tool makes a pen shape',
    );
    await page.keyboard.press('Escape');
  });

  await check(
    'Layers shows each kind with the icon of its tool, a colour as its chip and a pen shape as a shape',
    async () => {
      await open('b1');
      const icons = await page.evaluate(() => {
        const strip = (svg: Element | null | undefined) => {
          const k = svg?.cloneNode(true);
          if (!(k instanceof Element)) return null;
          k.removeAttribute('width');
          k.removeAttribute('height');
          return k.outerHTML;
        };
        const tool = (id: string) => strip(document.querySelector(`#tools [data-add="${id}"] svg`)),
          layer = (id: string) => strip(document.querySelector(`#layers .ly[data-key="${id}"] .ly-ic svg`)),
          drawn = document.createElement('div');
        drawn.innerHTML = Icon('path');
        const chip = document.querySelector<HTMLElement>('#layers .ly[data-key="sw"] .ly-ic .ly-sw');
        return {
          tools: [
            ['au', 'audio'],
            ['ik', 'draw'],
            ['vn', 'vnote'],
          ].map(([id, t]) => [layer(id ?? ''), tool(t ?? '')]),
          shape: [layer('pt'), strip(drawn.firstElementChild)],
          chip: chip ? getComputedStyle(chip).backgroundColor : null,
          names: ['sw', 'au', 'ik', 'vn', 'pt'].map(
            id => document.querySelector(`#layers .ly[data-key="${id}"] .ly-n`)?.textContent,
          ),
        };
      });
      for (const [layer, tool] of icons.tools)
        assert.ok(layer && layer === tool, 'its layer has the icon of the tool that makes it');
      assert.ok(
        icons.shape[0] && icons.shape[0] === icons.shape[1],
        'a pen shape’s layer has the shape icon, not the Pen tool’s',
      );
      assert.strictEqual(icons.chip, 'rgb(192, 255, 238)', 'a colour’s layer is a chip of its colour');
      assert.deepStrictEqual(
        icons.names,
        ['Zqcolour', 'Voice memo', 'Drawing', 'Zqvault', 'Pen shape'],
        'and each is named by what it holds or what people call its kind, never by its id',
      );
    },
  );

  await check('a drawing has no resize corner, and a pen shape has one', async () => {
    const corner = async (id: string) => {
      await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
      await still(page);
      return page.evaluate(() => !!document.getElementById('rh')?.classList.contains('on'));
    };
    assert.deepStrictEqual(
      [await corner('ik'), await corner('pt')],
      [false, true],
      'a pen shape can be resized, a drawing cannot',
    );
  });

  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT KINDS PAGE OK');
} finally {
  await l.close();
}

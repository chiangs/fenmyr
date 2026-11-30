// A kind of card and a wire are called one thing wherever they are named: a Big title, an Image, a Screen and a Wire. The
// selection bar's heading, Layers, the card's accessible name, the chip that says what Myra sees, the ghost that rides the
// pointer while one is placed, and what Myra says she added. One of each, empty so that no words of its own stand in
// for its name.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { countLines, summaryLines } from '../src/shared/changeSummary.ts';
import { type BoardLists, changeSet, recordOf } from '../src/shared/changes.ts';
import type { Card } from '../src/shared/model.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

// what each kind is called, its toolbar tool, what the tool carries over the board (a tool that opens a file picker carries
// nothing; the screen tool's ghost is named for the device, and its hint says what a click places), and what a sentence
// calls one of them and several
type Kind = {
  id: string;
  type: 'bigTitle' | 'image' | 'screen';
  tool: string;
  name: string;
  ghost: string | null;
  hint: string | null;
  nouns: [one: string, many: string];
};
const KINDS: Kind[] = [
  {
    id: 'k-big',
    type: 'bigTitle',
    tool: 'title',
    name: 'Big title',
    ghost: 'Big title',
    hint: null,
    nouns: ['big title', 'big titles'],
  },
  { id: 'k-img', type: 'image', tool: 'image', name: 'Image', ghost: null, hint: null, nouns: ['image', 'images'] },
  {
    id: 'k-scr',
    type: 'screen',
    tool: 'frame',
    name: 'Screen',
    ghost: 'iPhone',
    hint: 'Click for an iPhone screen, or drag any size · Esc to cancel',
    nouns: ['screen', 'screens'],
  },
];

// no colour, whose name the accessible name would add
const at = (k: number) => ({ x: k * 420, y: 0, w: 200, h: 130, r: 0 });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  name: 'Names',
  cards: [
    ...KINDS.map(({ id, type }, k) => card(id, type, at(k))),
    card('n1', 'note', { ...at(0), y: 400, title: 'ZqOne' }),
    card('n2', 'note', { ...at(1), y: 400, title: 'ZqTwo' }),
  ],
  wires: [{ id: 'w1', a: 'n1', b: 'n2' }],
  tray: [],
  view: { x: 60, y: 40, z: 0.5 },
});

const l = await launch({ boards: [onPage], open: 'b1', claude: true });
const { page } = l;
try {
  await still(page);
  const heading = () => page.evaluate(() => document.querySelector('#selbar .sb-label')?.textContent ?? null);
  const layerName = (id: string) =>
    page.evaluate(id => document.querySelector(`#layers .ly[data-key="${id}"] .ly-n`)?.textContent ?? null, id);
  const ariaName = (id: string) =>
    page.evaluate(id => document.querySelector(`#cards [data-id="${id}"]`)?.getAttribute('aria-label') ?? null, id);
  const chip = () =>
    page.evaluate(() => document.querySelector('#mcSees [data-chip="sel"] .mcs-t')?.textContent ?? null);

  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  for (const { id, type, name } of KINDS) {
    await page.evaluate(id => {
      window.__fenmyr.selectOnly([id]);
      window.__fenmyr.applyToolbar();
    }, id);
    await still(page);
    assert.strictEqual(await heading(), name, `the selection bar's heading for a ${type}`);
    assert.strictEqual(await layerName(id), name, `Layers' name for a ${type}`);
    assert.strictEqual(await ariaName(id), name, `the accessible name of a ${type}`);
    assert.strictEqual(await chip(), name, `the chip that says what Myra sees, for a ${type}`);
  }
  await page.click('#mcClose');
  await page.waitForFunction(() => !document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));

  await page.evaluate(() => {
    window.__fenmyr.selectOnly([]);
    window.__fenmyr.selectWire('w1');
  });
  await still(page);
  assert.strictEqual(await heading(), 'Wire', `the selection bar's heading for a wire`);
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await still(page);

  // what a tool carries over the board names what a click will place
  for (const { tool, ghost, hint, type } of KINDS) {
    if (ghost === null) continue;
    await page.click(`#tools [data-add="${tool}"]`);
    await page.waitForFunction(() => document.getElementById('ghost')?.classList.contains('on'));
    assert.strictEqual(
      await page.evaluate(() => document.querySelector('#ghost span')?.textContent ?? null),
      ghost,
      `the ghost of a ${type} being placed`,
    );
    if (hint !== null)
      assert.strictEqual(
        await page.evaluate(() => document.getElementById('placeHint')?.textContent ?? null),
        hint,
        `the hint while a ${type} is placed`,
      );
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('ghost')?.classList.contains('on'));
  }
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
} finally {
  await l.close();
}

// what Myra says a reply added, and the counts a reply from before the summary was kept
const place = (id: string) => ({ id, x: 0, y: 0, w: 200, h: 130, r: 0 });
const made = (type: Kind['type'], id: string): Card => {
  switch (type) {
    case 'bigTitle':
      return { ...place(id), type, text: '' };
    case 'image':
      return { ...place(id), type };
    case 'screen':
      return { ...place(id), type };
    default: {
      const never: never = type;
      return never;
    }
  }
};
const lists = (cards: Card[], wires: number): BoardLists => ({
  cards,
  tray: [],
  wires: Array.from({ length: wires }, (_, k) => ({ id: `W${k}`, a: 'x', b: 'y' })),
});
const said = (after: BoardLists) => {
  const record = recordOf(lists([], 0), after);
  return summaryLines(record, changeSet(record, { named: new Set(after.cards.map(c => c.id)), skipped: [] }));
};
for (const { type, nouns } of KINDS) {
  assert.deepStrictEqual(said(lists([made(type, 'a')], 0)), [`+ 1 ${nouns[0]}`], `one ${type} she added`);
  assert.deepStrictEqual(
    said(lists([made(type, 'a'), made(type, 'b')], 0)),
    [`+ 2 ${nouns[1]}`],
    `two of them she added are counted as ${nouns[1]}`,
  );
}
assert.deepStrictEqual(said(lists([], 1)), ['+ 1 wire'], 'one wire she drew');
assert.deepStrictEqual(said(lists([], 2)), ['+ 2 wires'], 'two wires she drew');
assert.deepStrictEqual(
  countLines({ added: ['a'], wires: { added: ['w'] } }),
  ['+ 1 card', '+ 1 wire'],
  'the counts kept for a reply from before the summary was say a wire',
);
console.log('TYPE NAMES OK');

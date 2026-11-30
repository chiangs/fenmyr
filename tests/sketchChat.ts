// Myra's chat sees pen strokes as sketches. A board of a note, a scribble of 30 strokes, a section named Login holding 2
// strokes, a sketch of 2 strokes drawn over the note and another far away is sent as one entry for each loose sketch and
// none for a drawing: the scribble lists its 30 strokes' ids, the section lists its 2, and no id is listed twice. Of the
// sketches a question is about, at most 3 go as pictures, named after the sketch: the selected ones, else the one drawn
// last, and the estimate counts them. A stroke she is told to remove is gone from the board, and from the next entry.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { isRecord } from '../src/shared/model.ts';
import { askStandIn } from './support/askStandIn.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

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
const SCRIBBLE = Array.from({ length: 30 }, (_, i) => `sc${i}`);
const cards: Card[] = [
  { id: 'n1', type: 'note', x: 40, y: 40, w: 220, h: 120, body: 'Show the total first' },
  // a sketch drawn over the note
  stroke('a1', 60, 60),
  stroke('a2', 80, 60),
  // 20 apart, which a pen's reach covers
  ...SCRIBBLE.map((id, i) => stroke(id, 40 + i * 20, 600)),
  { id: 'sec', type: 'section', x: 900, y: 40, w: 520, h: 300, name: 'Login' },
  // 300 apart, which no pen's reach covers, so only the section holds them together
  stroke('in1', 930, 100),
  stroke('in2', 1230, 100),
  // drawn last, and far from the rest
  stroke('b1', 1500, 1200),
  stroke('b2', 1520, 1200),
];
const STROKES = cards.filter(c => c.type === 'drawing').map(c => c.id);

const l = await launch({
  boards: [{ id: 'sk', name: 'Sketches', cards, links: [], tray: [] }],
  open: 'sk',
  claude: true,
});
const { page } = l;
const { sentFor } = askStandIn(l);

async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
}

const CHIP = '#mcSees .mcs-chip.board';
// selectOnly doesn't draw the strip, which a click does: applyToolbar draws it again
const pick = (ids: string[]) =>
  page.evaluate(ids => {
    window.__fenmyr.selectOnly(ids);
    window.__fenmyr.applyToolbar();
  }, ids);
// the share of the context the chip's tip gives the next message, in whole percent, once the estimate is a new one
async function shareFor(was: string) {
  await page.waitForFunction(
    ([sel, was]) => {
      const tip = document.querySelector<HTMLElement>(sel ?? '')?.dataset.tip ?? '';
      return tip.includes('Your next message:') && tip !== was;
    },
    [CHIP, was],
  );
  const tip = await page.evaluate(sel => document.querySelector<HTMLElement>(sel)?.dataset.tip ?? '', CHIP),
    m = /Your next message: (?:under 1|about ([\d,]+))% of the context/.exec(tip);
  assert(m, `the tip gives a share: ${tip}`);
  return { tip, share: Number((m[1] ?? '0').replace(/,/g, '')) };
}
type Entry = Record<string, unknown>;
const ask = (q: string) => page.evaluate(q => window.__fenmyr.ask(q), q);
// what she was sent for a question: the board's entries, and the sketch pictures her prompt lists
async function sentWith(q: string) {
  const sent = await sentFor(q),
    line = sent.prompt.split('\n').find(s => s.startsWith('{"today"'));
  assert(line, 'the prompt holds the board');
  const parsed: unknown = JSON.parse(line);
  assert(isRecord(parsed) && Array.isArray(parsed.cards), 'the board has cards');
  const entries = parsed.cards.flatMap((c: unknown): Entry[] => (isRecord(c) ? [c] : []));
  return { line, entries, sketches: sent.sketches, prompt: sent.prompt };
}
const strokesOf = (e: Entry | undefined) => (Array.isArray(e?.strokes) ? e.strokes.map(String) : []);
const named = (sketches: { name: string }[]) => sketches.map(s => s.name).sort();
// the ids she can act on: each entry's own and the strokes it lists, which no two entries share
const ids = (entries: Entry[]) => entries.flatMap(e => [...(typeof e.id === 'string' ? [e.id] : []), ...strokesOf(e)]);

await page.click('#mPill');
await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
await still(page);

let none = { tip: '', share: 0 };
await check('with nothing selected the estimate counts the one picture of the sketch drawn last', async () => {
  none = await shareFor('');
  assert(none.share >= 2 && none.share <= 4, `${none.tip}: one picture, 4,784 tokens or 2.4%, and a board of under 1%`);
});

await check('the board she reads has sketches and no drawing', async () => {
  await ask('first');
  const { line, entries, prompt } = await sentWith('first');
  assert(!line.includes('"type":"drawing"'), 'no stroke is listed as a drawing');
  assert(!line.includes('"pts"'), 'and none with its points');
  assert.deepStrictEqual(
    entries.map(e => e.type),
    ['note', 'sketch', 'sketch', 'section', 'sketch'],
    'a sketch takes the place of its first stroke, and the section stays where it was',
  );
  const [, over, scribble, section, far] = entries;
  assert.deepStrictEqual(strokesOf(scribble), SCRIBBLE, 'the scribble lists its 30 strokes, in board order');
  assert.strictEqual(scribble?.id, undefined, 'a loose sketch has no id of its own');
  assert.deepStrictEqual([scribble?.x, scribble?.y, scribble?.w, scribble?.h], [40, 600, 640, 40], 'and its box');
  assert.deepStrictEqual(strokesOf(section), ['in1', 'in2'], 'the Login section lists its 2 strokes');
  assert.strictEqual(section?.id, 'sec', 'under its own id');
  assert.strictEqual(section?.name, 'Login', 'and its name, which is the sketch’s');
  assert.deepStrictEqual(over?.over, ['n1'], 'the sketch drawn over the note says so');
  assert.strictEqual(scribble?.over, undefined, 'and one over nothing does not');
  assert.deepStrictEqual(strokesOf(far), ['b1', 'b2'], 'a far sketch is one of its own');
  const listed = ids(entries);
  assert.strictEqual(listed.length, new Set(listed).size, 'no id is listed twice');
  assert.deepStrictEqual([...listed].sort(), ['n1', 'sec', ...STROKES].sort(), 'and every stroke is listed once');
  assert(prompt.includes('An entry of type "sketch" is pen strokes drawn together'), 'she is told what a sketch is');
});

await check('with nothing selected she is sent the sketch drawn last', async () => {
  const { sketches } = await sentWith('first');
  assert.deepStrictEqual(named(sketches), ['sketch b1.png'], 'named for its first stroke, since nothing names it');
  const bytes = Buffer.from(sketches[0]?.b64 ?? '', 'base64');
  assert.deepStrictEqual([...bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'a PNG');
});

await check('with the scribble selected she is sent its picture alone', async () => {
  await pick(SCRIBBLE);
  await ask('second');
  const { sketches, entries } = await sentWith('second');
  assert.deepStrictEqual(named(sketches), ['sketch sc0.png'], 'one picture, of the scribble');
  assert.strictEqual(entries[2]?.selected, true, 'and its entry is marked selected');
  assert.strictEqual(entries[1]?.selected, undefined, 'which no other is');
});

await check('with all four sketches selected she is sent three pictures, the three drawn last', async () => {
  await pick(STROKES);
  const three = await shareFor(none.tip);
  await ask('third');
  const { sketches } = await sentWith('third');
  assert.deepStrictEqual(
    named(sketches),
    ['sketch Login.png', 'sketch b1.png', 'sketch sc0.png'],
    'the section’s is named for it, and the sketch over the note, drawn first, is the one left out',
  );
  // two more pictures are 9,568 tokens, 4.8% more of the window
  assert(
    three.share - none.share >= 4 && three.share - none.share <= 5,
    `${three.tip}: about 5% more than ${none.tip}`,
  );
});

await check('a stroke she removes is gone from the board, and from the sketch she reads next', async () => {
  await pick([]);
  await page.evaluate(() => window.__fenmyr.applyMyra({ say: 'Rubbed out.', remove: ['sc7'] }, 'rub out one stroke'));
  const left = await page.evaluate(() => window.__fenmyr.curBoard()?.cards.map(c => c.id) ?? []);
  assert(!left.includes('sc7'), 'the stroke is off the board');
  assert(left.includes('sc6') && left.includes('sc8'), 'and the ones beside it stay');
  await ask('fourth');
  const { entries } = await sentWith('fourth');
  assert.deepStrictEqual(
    strokesOf(entries[2]),
    SCRIBBLE.filter(id => id !== 'sc7'),
    'the scribble lists 29',
  );
});

await l.close();
console.log('SKETCH CHAT OK');

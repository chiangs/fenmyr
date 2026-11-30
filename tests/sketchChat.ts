// Myra's chat sees pen strokes as sketches. A board of a note, a scribble of 30 strokes, a section named Login holding 2
// strokes, a sketch of 2 strokes drawn over the note and another far away is sent as one entry for each loose sketch and
// none for a drawing: the scribble lists its 30 strokes' ids, the section lists its 2, and no id is listed twice. Of the
// sketches a question is about, at most 3 go as pictures, named after the sketch: the selected ones, else the one drawn
// last, and the estimate counts them. Each is charged what its picture costs by its size, a few tens of tokens for a
// small sketch, not the most a picture can cost. A stroke she is told to remove is gone from the board, and from the
// next entry.
import assert from 'node:assert';
import { pictureTokens } from '../src/shared/contextFit.ts';
import type { Card } from '../src/shared/model.ts';
import { isRecord } from '../src/shared/model.ts';
import { pictureSize } from '../src/shared/pictureSize.ts';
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
// the same board with 120 notes of 1,500 characters under it, more than the room a question's board may take, so her reply
// says what was cut and keeps the use of the context the question had
const TRIM_NOTES: Card[] = Array.from({ length: 120 }, (_, i) => ({
  id: `t${i}`,
  type: 'note',
  x: (i % 10) * 260,
  y: 3000 + Math.floor(i / 10) * 180,
  w: 220,
  h: 140,
  r: 0,
  color: 'white',
  text: `Note ${i}: `.padEnd(1_500, 'abcdefghij'),
}));

const l = await launch({
  boards: [
    { id: 'sk', name: 'Sketches', cards, links: [], tray: [] },
    { id: 'trim', name: 'Trimmed', cards: [...cards, ...TRIM_NOTES], links: [], tray: [] },
  ],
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

await check(
  'with nothing selected the estimate counts the one picture of the sketch drawn last by its size',
  async () => {
    const { tip, share } = await shareFor('');
    // The board is 3,300 tokens, 1.6% of the window. A sketch 80 by 40 is drawn at 400 by 200, which costs 120 tokens, so
    // the share is about 2%, where the 4,784 a picture was charged made it about 4%.
    assert(share <= 2, `${tip}: the picture adds little to the board`);
  },
);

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
  assert.deepStrictEqual(named(sketches), ['b1'], 'named for its first stroke, since nothing names it');
  const bytes = Buffer.from(sketches[0]?.b64 ?? '', 'base64');
  assert.deepStrictEqual([...bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'a PNG');
});

await check('with the scribble selected she is sent its picture alone', async () => {
  await pick(SCRIBBLE);
  await ask('second');
  const { sketches, entries } = await sentWith('second');
  assert.deepStrictEqual(named(sketches), ['sc0'], 'one picture, of the scribble');
  assert.strictEqual(entries[2]?.selected, true, 'and its entry is marked selected');
  assert.strictEqual(entries[1]?.selected, undefined, 'which no other is');
});

await check('with all four sketches selected she is sent three pictures, the three drawn last', async () => {
  await pick(STROKES);
  await ask('third');
  const { sketches } = await sentWith('third');
  assert.deepStrictEqual(
    named(sketches),
    ['Login', 'b1', 'sc0'],
    'the section’s is named for it, and the sketch over the note, drawn first, is the one left out',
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

// The context use is kept with her reply only when the board was cut, so this runs on the board that is. It reads it from
// the reply's context act, as the box under it does, and compares it with the pictures she was sent.
const usesOf = () =>
  page.evaluate(
    () =>
      window.__fenmyr
        .curBoard()
        ?.chat?.flatMap(m => (m.acts ?? []).flatMap(a => ('kind' in a && a.kind === 'context' ? [a.use] : []))) ?? [],
  );
await check('the question’s context use charges each picture by the size it was sent at', async () => {
  await page.evaluate(() => window.__fenmyr.openBoard('trim'));
  await pick(STROKES);
  await ask('fifth');
  const { sketches } = await sentWith('fifth');
  assert.strictEqual(sketches.length, 3, 'three pictures went');
  const sent = sketches.map(s => {
    const size = pictureSize(`data:image/png;base64,${s.b64}`);
    assert(size, `${s.name} is a picture with a size`);
    return { name: s.name, w: size[0], h: size[1], tokens: pictureTokens(...size) };
  });
  console.log(`pictures sent: ${sent.map(s => `${s.name} ${s.w}x${s.h} = ${s.tokens} tokens`).join(', ')}`);
  for (const s of sent)
    assert(
      Math.max(s.w, s.h) >= 400 && Math.max(s.w, s.h) <= 1_200,
      `${s.name} is drawn 400 to 1,200 px: ${s.w}x${s.h}`,
    );
  const use = (await usesOf()).at(-1);
  assert(use, 'the reply kept the use, since the board was cut');
  assert.deepStrictEqual(
    use.parts.find(p => p.kind === 'pictures'),
    { kind: 'pictures', tokens: sent.reduce((n, s) => n + s.tokens, 0), count: 3 },
    'her pictures are charged what they cost, which is what was sent',
  );
});

await l.close();
console.log('SKETCH CHAT OK');

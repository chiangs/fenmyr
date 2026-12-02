// Myra sees the image cards a message goes with as pictures, not only their labels. A board of three image cards, each
// a real PNG labelled as reference pictures are, and one far too big: with the first two selected, the request to Claude
// Code carries both pictures with their card ids and labels, byte for byte, and not the third. The strip says 2 pictures
// go and counts them in the Board chip's estimate; × on that chip sends the cards without their pictures. The picture
// too big to send is named in her prompt and in the box under her reply. Only the stand-in Claude Code is asked.
import assert from 'node:assert';
import zlib from 'node:zlib';
import type { Card } from '../src/shared/model.ts';
import { askStandIn } from './support/askStandIn.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

// A grey PNG `size` pixels square, a few kilobytes however big, so two cost the model enough to show in the estimate.
function png(size: number, grey: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(4),
      body = Buffer.concat([Buffer.from(type, 'latin1'), data]),
      crc = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 0, 0, 0, 0], 8);
  const row = Buffer.alloc(size + 1, grey);
  row[0] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(new Array(size).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const asData = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;
const PICS = { timing: png(2000, 0x30), sizes: png(2000, 0x90), light: png(2000, 0xe0) };
// a small picture with 2.3 MB after its end, which a browser ignores, so its data: URL passes 3,000,000 characters
const BIG = asData(Buffer.concat([png(40, 0x60), Buffer.alloc(2_300_000)]));
assert(BIG.length >= 3_000_000, 'the big picture is past the most a picture may be');

const image = (id: string, x: number, src: string, label: string): Card => ({
  id,
  type: 'image',
  x,
  y: 60,
  w: 200,
  h: 200,
  src,
  label,
});
const cards: Card[] = [
  image('i1', 40, asData(PICS.timing), 'reference: timing'),
  image('i2', 280, asData(PICS.sizes), 'Reference: 3 sizes'),
  image('i3', 520, asData(PICS.light), 'target: light theme'),
  image('big', 760, BIG, 'reference: huge'),
];

const l = await launch({
  boards: [{ id: 'pics', name: 'Pictures', cards, links: [], tray: [] }],
  open: 'pics',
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

const CHIP = '#mcSees .mcs-chip.board',
  PICTURES = '#mcSees [data-chip="pictures"]';
// selectOnly doesn't draw the strip, which a click does: applyToolbar draws it again
const pick = (ids: string[]) =>
  page.evaluate(ids => {
    window.__fenmyr.selectOnly(ids);
    window.__fenmyr.applyToolbar();
  }, ids);
const ask = (q: string) =>
  page.evaluate(async q => {
    await window.__fenmyr.ask(q);
  }, q);
// the share of the context the Board chip's tip gives the next message, in whole percent
const shareNow = () =>
  page.evaluate(sel => {
    const tip = document.querySelector<HTMLElement>(sel)?.dataset.tip ?? '',
      m = /Your next message: (?:under 1|about ([\d,]+))% of the context/.exec(tip);
    return m ? Number((m[1] ?? '0').replace(/,/g, '')) : null;
  }, CHIP);
// once the estimate, worked out when the page is idle, gives a share `ok` takes; the last share when it never does
async function shareWhen(ok: (share: number) => boolean) {
  for (let i = 0; i < 100; i++) {
    const share = await shareNow();
    if (share !== null && ok(share)) return share;
    await page.evaluate(() => new Promise(r => requestIdleCallback(() => r(true))));
  }
  return shareNow();
}
const chipText = () => page.locator(`${PICTURES} .mcs-t`).textContent();
type Shown = { head: string; lines: string[] };
const lastBox = (): Promise<Shown | null> =>
  page.evaluate(() => {
    const b = [...document.querySelectorAll('#mcList .m-summary.context')].at(-1);
    return b
      ? {
          head: b.querySelector('b')?.textContent ?? '',
          lines: [...b.querySelectorAll('li')].map(li => li.textContent ?? ''),
        }
      : null;
  });

await page.click('#mPill');
await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
await still(page);
const before = (await shareWhen(() => true)) ?? 0;

await check('two selected image cards show as 2 pictures, and the estimate counts them', async () => {
  await pick(['i1', 'i2']);
  await page.waitForSelector(PICTURES);
  assert.strictEqual(await chipText(), '2 pictures', 'the chip says how many pictures go');
  // each picture is 2,000 pixels square, which costs the most a picture can, 4,784 tokens: about 5% of 200,000 for both
  const share = await shareWhen(n => n >= before + 4);
  assert(share !== null && share >= before + 4, `the two pictures add about 5%: ${before}% then ${share}%`);
});

await check('the request carries both pictures with their card ids and labels, and not the third', async () => {
  await ask('what timing do these show?');
  const sent = await sentFor('what timing do these show?');
  assert.deepStrictEqual(
    sent.cards.map(c => [c.id, c.name]),
    [
      ['i1', 'image reference: timing'],
      ['i2', 'image Reference: 3 sizes'],
    ],
    'both pictures, each with its card id and label',
  );
  assert.deepStrictEqual(
    sent.cards.map(c => Buffer.from(c.b64, 'base64').equals(c.id === 'i1' ? PICS.timing : PICS.sizes)),
    [true, true],
    'each is the picture on its card, byte for byte',
  );
  assert(!sent.prompt.includes('(card "i3"'), 'the image card not selected goes without its picture');
  assert(sent.prompt.includes('never say you can only read labels'), 'she is told to look at them');
  assert(!sent.prompt.includes('went without their picture'), 'and none is said to be missing');
  assert.strictEqual(await lastBox(), null, 'with every picture sent, her reply has no box');
});

await check('× on the pictures chip sends the cards without their pictures, and the estimate drops them', async () => {
  await pick(['i1', 'i2']);
  await page.click(`${PICTURES} .mcs-x`);
  await page.waitForSelector(`${PICTURES}.out`);
  const share = await shareWhen(n => n < before + 2);
  assert(share !== null && share < before + 2, `the estimate leaves the pictures out: ${before}% then ${share}%`);
  await ask('and without them?');
  const sent = await sentFor('and without them?');
  assert.deepStrictEqual(sent.cards, [], 'no picture goes');
  assert(!sent.prompt.includes('PICTURES OF THE CARDS'), 'and her prompt has no card pictures');
  const line = sent.prompt.split('\n').find(s => s.startsWith('{"today"')) ?? '';
  assert(line.includes('"i1"') && line.includes('"i2"'), 'the cards still go, with their labels');
});

await check('a picture too big to send is left out, and her prompt and her reply say so', async () => {
  await pick(['big']);
  await page.waitForSelector(PICTURES);
  assert.strictEqual(await chipText(), '1 picture', 'one picture would go');
  await ask('what is in the huge one?');
  const sent = await sentFor('what is in the huge one?');
  assert.deepStrictEqual(sent.cards, [], 'the big picture is not sent');
  assert(
    sent.prompt.includes('These selected cards went without their picture: "big" (too big to send).'),
    'her prompt names it as too big',
  );
  assert.deepStrictEqual(
    await lastBox(),
    { head: 'Not every picture went with your message', lines: ['1 picture was too big to send'] },
    'and the box under her reply says so',
  );
});

await l.close();
console.log('CHAT CARD PICTURES OK');

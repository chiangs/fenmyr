// A wire's kind is set from its bar: the Kind dropdown reads Plain on a new wire, Hierarchy angles it, Flow gives it an
// arrowhead at its end, and Plain takes the kind off and keeps the look. The next wire starts with the last kind chosen,
// Undo puts back the kind and the look together, and a reload keeps the kind, even one this build does not know.
import assert from 'node:assert';
import { at, drawnAngled, note, samePt, square } from './support/angledKit.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';
import { wireKit, wiresIn } from './support/wireKit.ts';
import { readBoards } from './support/zipUi.ts';

// a wire from a file written by a build that knows more kinds than this one
const board = {
  id: 'kinds',
  name: 'Kinds',
  color: 'sky',
  cards: [
    note('P', 300, 0),
    note('K1', 0, 300),
    note('K2', 600, 300),
    note('X', 0, 600),
    note('Y', 500, 700),
    note('Z', 1000, 600),
    note('V', 1000, 300),
  ],
  links: [{ id: 'wq', a: 'P', b: 'K2', kind: 'sequence' }],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
};
const l = await launch({ boards: [board], open: 'kinds' });
const { page } = l;
const { wireNow, wiresNow, select, drawWire } = wireKit(page);
const c = checks();

const trigger = page.locator('#selbar [data-pop="wkind"]');
const row = (k: string) => page.locator(`#selbar [data-wb="kind:${k}"]`);
const drawn = (id: string) => drawnAngled(page, id);
const settingsNow = async () => {
  await quiet(page);
  return page.evaluate(() => {
    const saved: unknown = JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}');
    return typeof saved === 'object' && saved !== null && 'wireStyle' in saved ? saved.wireStyle : undefined;
  });
};
// chooses a kind from the dropdown, as a person does: open it, press the row, and wait for the bar to settle
const choose = async (k: string) => {
  await trigger.click();
  await row(k).click();
  await quiet(page);
  await still(page);
};
const pick = async (id: string) => {
  await select(id);
  await still(page);
};
// whether a wire is drawn with an arrowhead whose tip is the end of its line
const headAtEnd = async (id: string) => {
  const { pts, head } = await drawn(id);
  const tip = head.at(1);
  return !!tip && samePt(tip, at(pts, -1));
};

await c.check(
  'the Kind dropdown reads Plain on a new wire, and lists the three kinds with what each means',
  async () => {
    const w1 = await drawWire('X', 'Y');
    assert.strictEqual(w1.kind, undefined, 'a new wire has no kind');
    await pick(w1.id);
    assert.strictEqual((await trigger.textContent())?.trim(), 'Plain');
    assert.strictEqual(await trigger.getAttribute('data-tip'), 'Kind of wire');
    await trigger.click();
    const names = await page.locator('#selbar .sb-pop-wkind button span').allTextContents();
    const hints = await page.locator('#selbar .sb-pop-wkind button em').allTextContents();
    assert.deepStrictEqual(names, ['Flow', 'Hierarchy', 'Plain']);
    assert.deepStrictEqual(hints, ['goes next', 'is part of', 'relates to']);
    assert.deepStrictEqual(
      await page.locator('#selbar .sb-pop-wkind button.on').evaluateAll(es => es.map(e => e.getAttribute('data-wb'))),
      ['kind:plain'],
      'the current kind is the row that is on',
    );
    const next = await page.evaluate(() => {
      const kind = document.querySelector('#selbar .sb-g[data-bar="wireKind"]');
      return [kind?.firstElementChild?.className, kind?.nextElementSibling?.getAttribute('data-bar')];
    });
    assert(next[0]?.includes('sb-popw'), 'the Kind dropdown is the control of its group');
    assert.strictEqual(next[1], 'wireShape', 'it comes straight before Curved, Straight and Angled');
    await page.keyboard.press('Escape');
    await still(page);
  },
);

await c.check('Hierarchy makes the wire angled and keeps the kind on the board', async () => {
  const w1 = (await wiresNow()).find(w => w.a === 'X' && w.b === 'Y');
  assert(w1, 'the first wire is there');
  await pick(w1.id);
  assert(!square((await drawn(w1.id)).pts), 'a curve to begin with');
  await choose('hierarchy');
  const now = await wireNow(w1.id);
  assert.deepStrictEqual([now?.kind, now?.angled], ['hierarchy', true]);
  const route = await drawn(w1.id);
  assert(square(route.pts), `only horizontal and vertical segments: ${route.d}`);
  assert.strictEqual((await trigger.textContent())?.trim(), 'Hierarchy', 'the trigger names it');
  assert.strictEqual(await page.locator('#selbar .sb-popw.open').count(), 0, 'and the dropdown has closed');
  assert.deepStrictEqual(await settingsNow(), { angled: true, kind: 'hierarchy' }, 'the next wire starts with both');
});

await c.check('the next wire drawn after Hierarchy is Hierarchy and angled', async () => {
  const w2 = await drawWire('Y', 'Z');
  assert.deepStrictEqual([w2.kind, w2.angled], ['hierarchy', true]);
  assert(square((await drawn(w2.id)).pts), 'and drawn square');
});

await c.check('Flow on a wire with no arrowhead adds one at its end', async () => {
  const w2 = (await wiresNow()).find(w => w.a === 'Y' && w.b === 'Z');
  assert(w2, 'the second wire is there');
  assert.strictEqual(w2.arrow, undefined, 'it has none');
  assert.strictEqual((await drawn(w2.id)).head.length, 0, 'and none is drawn');
  await pick(w2.id);
  await choose('flow');
  const now = await wireNow(w2.id);
  assert.deepStrictEqual([now?.kind, now?.arrow, now?.angled], ['flow', true, true], 'and the angle stays');
  assert(await headAtEnd(w2.id), 'its tip is the end of the line');
  assert.strictEqual((await trigger.textContent())?.trim(), 'Flow');
  assert.deepStrictEqual(await settingsNow(), { angled: true, kind: 'flow' });
});

await c.check('the next wire drawn after Flow is Flow, with its arrowhead', async () => {
  const w3 = await drawWire('Z', 'V');
  assert.deepStrictEqual([w3.kind, w3.arrow, w3.angled], ['flow', true, true]);
  assert(await headAtEnd(w3.id), 'drawn with the head at its end');
});

await c.check('Plain takes the kind off and keeps the look, and the next wire is Plain', async () => {
  const w3 = (await wiresNow()).find(w => w.a === 'Z' && w.b === 'V');
  assert(w3, 'the third wire is there');
  await pick(w3.id);
  await choose('plain');
  const now = await wireNow(w3.id);
  assert(now && !('kind' in now), 'kind is gone, not left as undefined');
  assert.deepStrictEqual([now.arrow, now.angled], [true, true], 'the arrowhead and the angle stay');
  assert(square((await drawn(w3.id)).pts) && (await headAtEnd(w3.id)), 'and are still drawn');
  assert.strictEqual((await trigger.textContent())?.trim(), 'Plain');
  assert.deepStrictEqual(await settingsNow(), { angled: true }, 'the next wire starts with no kind');
  const w4 = await drawWire('V', 'K2');
  assert(!('kind' in w4), 'the next wire has no kind');
  await pick(w4.id);
  assert.strictEqual((await trigger.textContent())?.trim(), 'Plain');
});

await c.check('Undo and Redo put back the kind and the look together', async () => {
  const w5 = await drawWire('K1', 'X');
  await pick(w5.id);
  await page.click('#selbar [data-wshape] [data-v="curve"]');
  await quiet(page);
  const began = await wireNow(w5.id);
  assert.deepStrictEqual([began?.kind, began?.angled, began?.arrow], [undefined, undefined, undefined]);
  for (const [kind, look] of [
    ['hierarchy', { angled: true }],
    ['flow', { arrow: true }],
  ] as const) {
    await pick(w5.id);
    await choose(kind);
    const set = await wireNow(w5.id);
    assert.strictEqual(set?.kind, kind);
    for (const [k, v] of Object.entries(look)) assert.strictEqual(Reflect.get(set ?? {}, k), v, `${kind} sets ${k}`);
    await page.keyboard.press('Control+z');
    await quiet(page);
    await still(page);
    assert.deepStrictEqual(await wireNow(w5.id), began, `undo takes ${kind} and its look off together`);
    await pick(w5.id);
    assert.strictEqual((await trigger.textContent())?.trim(), 'Plain', 'and the bar reads it');
    await page.keyboard.press('Control+Shift+z');
    await quiet(page);
    await still(page);
    assert.deepStrictEqual(await wireNow(w5.id), set, `redo puts ${kind} and its look back together`);
    await pick(w5.id);
    assert.strictEqual((await trigger.textContent())?.trim().toLowerCase(), kind, 'and the bar reads it');
    await page.keyboard.press('Control+z');
    await quiet(page);
    await still(page);
  }
});

await c.check('the bar follows a kind set under a selected wire, as Myra’s connect will set one', async () => {
  const w4 = (await wiresNow()).find(w => w.a === 'V' && w.b === 'K2');
  assert(w4, 'the fourth wire is there');
  await pick(w4.id);
  assert.strictEqual((await trigger.textContent())?.trim(), 'Plain');
  await page.evaluate(id => {
    const w = window.__fenmyr.curBoard().wires.find(x => x.id === id);
    if (w) w.kind = 'flow';
  }, w4.id);
  await pick(w4.id);
  assert.strictEqual((await trigger.textContent())?.trim(), 'Flow', 'the bar is drawn again with the new kind');
  await page.evaluate(id => {
    const w = window.__fenmyr.curBoard().wires.find(x => x.id === id);
    if (w) delete w.kind;
  }, w4.id);
});

await c.check(
  'a reload keeps the kind, and a kind this build does not know stays as it was and reads as Plain',
  async () => {
    await page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
    const disk = wiresIn(readBoards(l.data).find(b => b.id === 'kinds')?.wires);
    const w2 = (await wiresNow()).find(w => w.a === 'Y' && w.b === 'Z');
    assert(w2, 'the Flow wire is there');
    assert.strictEqual(disk.find(w => w.id === w2.id)?.kind, 'flow', 'the file holds the kind');
    assert.strictEqual(disk.find(w => w.id === 'wq')?.kind, 'sequence', 'and the kind it does not know');
    await page.reload();
    await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
    await still(page);
    assert.strictEqual((await wireNow(w2.id))?.kind, 'flow', 'back on the board');
    await pick(w2.id);
    assert.strictEqual((await trigger.textContent())?.trim(), 'Flow');
    await pick('wq');
    assert.strictEqual((await trigger.textContent())?.trim(), 'Plain', 'a kind it does not know reads as Plain');
    assert.strictEqual((await wireNow('wq'))?.kind, 'sequence', 'and selecting it changes nothing');
  },
);

c.done();
assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
await l.close();
console.log('WIRE KIND BAR OK');

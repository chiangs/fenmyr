// The boards the app makes itself hold their wires as `wires` (format 8), as the ones made by hand do: every starter in the
// template picker, and every framework it adds to the open board. A board from them has wires between cards that are on it,
// draws each of them, says nothing as links, and is saved to its file with them as wires.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { savesQuiet } from './support/saves.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';
import { readBoards } from './support/zipUi.ts';

const first = board('b1', {
  cards: [card('n0', 'note', { x: 0, y: 0, w: 220, h: 120, r: 0, body: 'Zqfirst' })],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [first], open: 'b1' });
const { page } = l;
const rows = (attr: string) =>
  page.evaluate(
    attr => [...document.querySelectorAll<HTMLElement>(`#tplPick [${attr}]`)].map(e => e.getAttribute(attr) ?? ''),
    attr,
  );
const pick = (selector: string) => page.evaluate(sel => document.querySelector<HTMLElement>(sel)?.click(), selector);
// what the open board holds of wires, and what the page draws of them
const wiresOf = () =>
  page.evaluate(() => {
    const b = window.__fenmyr.curBoard(),
      here = new Set(b.cards.map(c => c.id));
    return {
      id: b.id,
      name: b.name,
      wires: b.wires.length,
      dangling: b.wires.filter(w => !here.has(w.a) || !here.has(w.b)).length,
      drawn: document.querySelectorAll('.wires path.w-hit').length,
      links: Object.keys(b).filter(k => /link/i.test(k)),
    };
  });
try {
  const starters = await rows('data-starter');
  assert.ok(starters.length >= 5, 'the picker offers the starter boards');
  const made: Record<string, Awaited<ReturnType<typeof wiresOf>>> = {};
  for (const name of starters) {
    await pick(`#tplPick [data-starter="${name}"]`);
    await page.waitForFunction(n => window.__fenmyr.curBoard().name === n, name);
    await still(page);
    made[name] = await wiresOf();
  }
  assert.deepStrictEqual(
    Object.entries(made).flatMap(([name, w]) => (w.links.length || w.dangling || w.drawn !== w.wires ? [name] : [])),
    [],
    'every starter board draws all its wires, between cards it holds, and has no key that says links',
  );
  assert.ok((made['OKRs and opportunities']?.wires ?? 0) >= 10, 'the OKRs board has its ten wires');
  assert.strictEqual(made['Org chart']?.wires, 7, 'the Org chart has its seven wires');
  assert.strictEqual(made['Flow chart']?.wires, 8, 'the Flow chart has its eight wires');
  assert.strictEqual(made['Swim lanes']?.wires, 8, 'Swim lanes has its eight wires');

  // the board file of one of them says wires and no links
  const okrsId = made['OKRs and opportunities']?.id ?? '';
  await page.evaluate(id => window.__fenmyr.openBoard(id), okrsId);
  await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, okrsId);
  await savesQuiet(page);
  await page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
  const okrs = readBoards(l.data).find(b => b.id === okrsId);
  assert.ok(okrs, 'the board is saved');
  assert.deepStrictEqual(
    [okrs.v, Array.isArray(okrs.wires) && okrs.wires.length, Object.keys(okrs).filter(k => /link/i.test(k))],
    [BOARD_FORMAT, made['OKRs and opportunities']?.wires, []],
    'a starter board is saved in the current format, with its wires as wires and no links',
  );

  // a framework adds its wires to the board that is open
  await page.evaluate(id => window.__fenmyr.openBoard(id), 'b1');
  await page.waitForFunction(() => window.__fenmyr.curBoard().id === 'b1');
  const frameworks = await rows('data-tpl');
  assert.ok(frameworks.length >= 3, 'the picker offers frameworks');
  const gained: Record<string, number> = {};
  for (const key of frameworks) {
    const had = (await wiresOf()).wires;
    await pick(`#tplPick [data-tpl="${key}"]`);
    await still(page);
    const now = await wiresOf();
    gained[key] = now.wires - had;
    assert.deepStrictEqual(
      [now.dangling, now.drawn, now.links],
      [0, now.wires, []],
      `framework ${key} draws what it added`,
    );
  }
  assert.ok((gained.opportunity ?? 0) >= 6, `the opportunity tree adds its wires: ${JSON.stringify(gained)}`);
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT WIRES BUILT IN OK');
} finally {
  await l.close();
}

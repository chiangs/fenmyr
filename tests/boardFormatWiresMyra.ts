// Myra and a board's wires (format 8): she is shown them as `wires`, a pair for a plain wire and an object for one with an
// arrowhead or words, and Unsorted's cards by what she sees of them; her `connect` draws wires on the board, which she
// says in one line and Undo takes back; removing a card in Unsorted takes its wire with it, and Undo puts both back; the
// change set her chat keeps says wires, and an older chat's is read the same way. Her old key for the stored list,
// `links`, is read nowhere, so nothing keeps an alias, and nothing is written as links. The prompt says which key is which
// (tests/myraPrompt.ts).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, card, rec } from './support/zipKit.ts';

const at = (id: string, x: number, more: Record<string, unknown> = {}) =>
  card(id, 'note', { x, y: 120, w: 200, h: 120, r: 0, body: `Zq${id}`, ...more });
// in format 7, as a board written by the last build: the wires in links and trayLinks, and a chat whose reply added one
const onPage = board('b1', {
  v: 7,
  name: 'Wired',
  cards: [at('n1', 0), at('n2', 300), at('n3', 600), at('n4', 900)],
  links: [
    { id: 'w1', a: 'n1', b: 'n2' },
    { id: 'w2', a: 'n2', b: 'n3', arrow: 'both', label: 'Zqlabel' },
  ],
  tray: [at('tn', 0, { tie: 'tn' }), at('tm', 0, { tie: 'tn' })],
  trayLinks: [{ id: 'tw', a: 'tn', b: 'tm' }],
  view: { x: 0, y: 0, z: 1 },
  chat: [
    { who: 'me', text: 'Join the first two', t: 1 },
    {
      who: 'myra',
      text: 'Joined them.',
      t: 2,
      acts: [{ kind: 'changes', reply: 'r0', set: { links: { added: ['w1'] } } }],
    },
  ],
});
const l = await launch({ boards: [onPage], open: 'b1', claude: true, settings: { chatKeep: 'board' } });
const { page } = l;
const wiresOnBoard = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard().wires)));
const trayWiresOnBoard = (): Promise<Record<string, unknown>[] | undefined> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard().trayWires ?? null)) ?? undefined);
const apply = (reply: Record<string, unknown>) => page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), reply);
const lines = () => page.locator('#mcList .m-summary li').allTextContents();
const tap = (text: string, label: string) =>
  page.locator('#mcList .mc-msg', { hasText: text }).locator('.m-acts button', { hasText: label }).click();
const saved = () =>
  page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, { polling: 50 });
try {
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));

  // what she is shown
  const shown = await page.evaluate(async () => {
    let snap: unknown;
    window.Fenmyr.ask = async (_prompt, s) => {
      snap = s;
      return JSON.stringify({ say: 'ok' });
    };
    await window.__fenmyr.ask('what is on the board?');
    return JSON.parse(JSON.stringify(snap ?? null));
  });
  const seen = rec(shown);
  assert.deepStrictEqual(
    seen.wires,
    [['n1', 'n2'], { a: 'n2', b: 'n3', arrow: 'both', label: 'Zqlabel' }],
    'she is shown the board’s wires as wires, a plain one as a pair and one with a head and words as an object',
  );
  assert.deepStrictEqual(
    Object.keys(seen).filter(k => /link/i.test(k)),
    [],
    'and no key of what she sees says links',
  );
  assert.deepStrictEqual(
    (Array.isArray(seen.unsorted) ? seen.unsorted : []).map(c => rec(c).id),
    ['tn', 'tm'],
    'with the cards in Unsorted as unsorted',
  );
  assert.ok(
    (await lines()).some(t => t.includes('+ 1 connector')),
    'the change an older chat kept, made in format 7 as links, is shown as one connector added',
  );

  // what she draws: her connect, between the cards on the board
  await apply({
    say: 'Joined.',
    connect: [['n1', 'n3'], { a: 'n3', b: 'n4', arrow: 'end', label: 'Zqnew' }, ['n1', 'nowhere']],
  });
  await still(page);
  const drawn = (await wiresOnBoard()).filter(w => !['w1', 'w2'].includes(String(w.id)));
  assert.deepStrictEqual(
    drawn.map(w => [w.a, w.b, w.arrow, w.label]),
    [
      ['n1', 'n3', undefined, undefined],
      ['n3', 'n4', true, 'Zqnew'],
    ],
    'her connect draws a pair as a plain wire and an object with its arrowhead and words, and skips a card that is not there',
  );
  assert.deepStrictEqual(
    [
      (await lines()).some(t => t.includes('+ 2 connectors')),
      await page.evaluate(() => 'links' in window.__fenmyr.curBoard() || 'trayLinks' in window.__fenmyr.curBoard()),
    ],
    [true, false],
    'she says two connectors were added, and the board has no links of its own',
  );
  assert.strictEqual(await page.locator('.wires path.w-hit').count(), 4, 'and the page draws all four wires');

  // her old key for the stored list is read nowhere, and neither is a trayLinks
  await apply({
    say: 'Done',
    links: [{ id: 'zz', a: 'n1', b: 'n4' }],
    trayLinks: [{ id: 'zt', a: 'tn', b: 'tm' }],
  });
  assert.deepStrictEqual(
    [(await wiresOnBoard()).length, (await trayWiresOnBoard())?.map(w => w.id)],
    [4, ['tw']],
    'a reply with links and trayLinks of its own draws nothing and changes no wire',
  );

  // what the chat keeps of her connect, and what Undo takes back
  await saved();
  const raw = fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', 'b1.json'), 'utf8');
  const disk = rec(JSON.parse(raw));
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  const kept = list(disk.chat).flatMap(m => list(rec(m).acts).map(a => rec(rec(a).set).wires));
  assert.deepStrictEqual(
    kept.filter(Boolean).map(w => Object.keys(rec(w)).sort().join()),
    ['added', 'added'],
    'the file keeps the wires each reply added as wires, the one made in format 7 and the one made now',
  );
  assert.deepStrictEqual(
    [disk.v, /"links"|"trayLinks"/.test(raw)],
    [BOARD_FORMAT, false],
    'and says its format, and says links nowhere, in the cards, the wires or the chat',
  );
  await tap('Joined.', 'Undo');
  await still(page);
  assert.deepStrictEqual(
    (await wiresOnBoard()).map(w => w.id),
    ['w1', 'w2'],
    'Undo takes her two wires back and leaves the ones that were there',
  );

  // a card removed from Unsorted takes its wire, and Undo puts both back
  await apply({ say: 'Tidied.', remove: ['tm'] });
  await still(page);
  assert.deepStrictEqual(
    [await trayWiresOnBoard(), await page.evaluate(() => window.__fenmyr.curBoard().tray.map(c => [c.id, c.tie]))],
    [[], [['tn', undefined]]],
    'removing one of a pair in Unsorted takes its wire and unties the other, and writes no trayLinks',
  );
  await tap('Tidied.', 'Undo');
  await still(page);
  assert.deepStrictEqual(
    [(await trayWiresOnBoard())?.map(w => w.id), await page.evaluate(() => window.__fenmyr.curBoard().tray.length)],
    [['tw'], 2],
    'and Undo puts back the card and the wire between them',
  );
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT WIRES MYRA OK');
} finally {
  await l.close();
}

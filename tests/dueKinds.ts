// A Due is on checklists as well as notes, so what Myra says about cards that are due names them by their kind (#549): two
// notes, "2 notes are due"; two checklists, "2 checklists are due"; a mix, or an entry from before the reminder index kept
// the kind, "2 cards are due". The "Show me" of a card that has gone says which kind it was, and with nothing due at all she
// says what can be given a Due. The Workshop planning starter calls it a Due too, not a "due date".
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { type Group, HOW_TO } from '../src/web/content/workshopData.ts';
import { LATE_PHASES } from '../src/web/content/workshopMore.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

assert.ok(HOW_TO.includes('a Due (the calendar button)'), 'the Workshop starter says to give a milestone a Due');
assert.ok(!/due date/i.test(HOW_TO), 'and not a "due date"');
const kanbans = LATE_PHASES.flatMap(p => p.groups).filter(
  (g): g is Extract<Group, { k: 'kanban' }> => g.k === 'kanban',
);
const log = kanbans.find(g => g.name === 'Action log')?.cols[0]?.notes?.[0]?.body;
assert.strictEqual(
  log,
  'Owner:\nDue: (use the calendar button)',
  'the first action in the action log points to the bar',
);

const two = (n: number) => String(n).padStart(2, '0');
const local = (ms: number) => {
  const t = new Date(Date.now() + ms);
  return `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}T${two(t.getHours())}:${two(t.getMinutes())}`;
};
const MINUTE = 6e4;
const at = (i: number) => ({ x: i * 260, y: 100, w: 240, h: 160, r: 0 });
const list = (id: string, i: number, due: string) =>
  card(id, 'checklist', { ...at(i), title: `Plan ${id}`, items: [{ t: 'one', done: false }], due });

const plain = board('plain', {
  v: BOARD_FORMAT,
  name: 'Plain',
  cards: [card('n0', 'note', { ...at(0), title: 'Nothing due' }), list('c0', 1, '')],
  wires: [],
  tray: [],
  view: { x: 60, y: 40, z: 1 },
});
const dues = board('dues', {
  v: BOARD_FORMAT,
  name: 'Dues',
  cards: [
    card('n1', 'note', { ...at(0), title: 'Call back', due: local(30 * MINUTE) }),
    list('c1', 1, local(30 * MINUTE)),
    list('c2', 2, local(60 * MINUTE)),
    list('c3', 3, local(60 * MINUTE)),
    list('c4', 4, local(90 * MINUTE)),
  ],
  wires: [],
  tray: [],
  view: { x: 60, y: 40, z: 0.5 },
});

const l = await launch({ boards: [plain, dues], open: 'plain', clock: true });
const { page } = l;
try {
  await still(page);
  const said = () => page.evaluate(() => document.getElementById('mSay')?.textContent ?? '');
  const first = async () => (await said()).split('\n')[0];
  // the clock jumps minutes at once, which would time out a call the host has not yet answered
  const forward = async (ms: number) => {
    await quiet(page);
    await page.clock.fastForward(ms);
  };
  const sayNow = (start: string) =>
    page.waitForFunction(start => document.getElementById('mSay')?.textContent?.startsWith(start), start);

  // nothing is due on any board that has been opened (the app opened the first board before the test chose its own, so
  // that board's entries are forgotten): she says what can have a Due, as the parts table names them
  await page.evaluate(() => {
    localStorage.removeItem('fenmyr:due');
    window.__fenmyr.dueRelease();
  });
  await page.evaluate(() => window.__fenmyr.slashDue());
  assert.strictEqual(
    await said(),
    'No note or checklist has a Due yet. Pick one and use the calendar button ✦',
    'with nothing due she names both kinds, and the part by its table name',
  );

  // an entry written before the index kept the kind, on a board that has not been opened: she cannot say which it was
  const old = (id: string) => ({
    b: 'old',
    c: id,
    d: local(120 * MINUTE),
    t: Date.now() + 120 * MINUTE,
    n: `Old ${id}`,
    bn: 'Old',
  });
  await page.evaluate(([key, a, b]) => localStorage.setItem(key, JSON.stringify({ 'old:o1': a, 'old:o2': b })), [
    'fenmyr:due',
    old('o1'),
    old('o2'),
  ] as const);
  await page.evaluate(async () => {
    await window.__fenmyr.openBoard('dues');
    window.__fenmyr.dueArm();
  });

  // a note and a checklist come due together: cards
  await forward(31 * MINUTE);
  await sayNow('2 ');
  assert.strictEqual(await first(), '2 cards are due ✦', 'a note and a checklist due together are two cards');

  // two checklists: checklists
  await forward(30 * MINUTE);
  await sayNow('2 checklists');
  assert.strictEqual(await first(), '2 checklists are due ✦', 'two checklists are two checklists, not two notes');

  // one checklist on its own says its own name, and "Show me" after it is gone says which kind it was
  await forward(30 * MINUTE);
  await sayNow('“Plan c4”');
  assert.strictEqual(await said(), '“Plan c4” is due now ✦', 'one checklist is called by its title');
  await page.evaluate(() => window.__fenmyr.selectOnly(['c4']));
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => !window.__fenmyr.curBoard().cards.some(c => c.id === 'c4'));
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('#mActs button')?.click());
  await sayNow('That ');
  assert.strictEqual(
    await said(),
    'That checklist is no longer on its board ✦',
    'a checklist that is gone is a checklist, not a note',
  );

  // the two old entries: no kind, so cards
  await forward(31 * MINUTE);
  await sayNow('2 ');
  assert.strictEqual(await first(), '2 cards are due ✦', 'two entries with no kind are two cards');
  assert.strictEqual(l.errors.length, 0, `no page errors: ${l.errors.join('; ')}`);
} finally {
  await l.close();
}
console.log('DUE KINDS OK');

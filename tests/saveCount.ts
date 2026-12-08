// The page counts its saves for the tests (window.__fenmyr.saves): `changes` is how many saves have been asked for,
// `written` the last of them that a finished write holds, `writes` how many writes finished, `pending` whether a change
// is still to be written. A test waits for a write that began after its own change (tests/support/saves.ts), which the
// top bar's word "saved" can't tell it: that word is there before the change is made.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './support/launch.ts';
import { saveCounts, savedAfter, savesQuiet, saveWatch } from './support/saves.ts';

declare global {
  interface Window {
    // the writes this test holds: how many have started, and the way to let each go
    __heldWrites?: { started: number; letGo: Array<() => void> };
  }
}

const note = (id: string, x: number) => ({ id, type: 'note', x, y: 100, w: 220, h: 120, r: 0, text: id });
const l = await launch({
  boards: [
    {
      id: 'b',
      name: 'B',
      cards: [note('n1', 100), note('n2', 400)],
      links: [],
      tray: [],
      view: { x: 300, y: 200, z: 1 },
    },
  ],
  open: 'b',
});
const { page } = l;
const onDisk = (): string[] =>
  JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', 'b.json'), 'utf8')).cards.map(
    (c: { id: string }) => c.id,
  );
const remove = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
  await page.keyboard.press('Delete');
};

try {
  // a change counts at once and is pending, in the same task, before any write can have begun
  const start = await saveCounts(page);
  const { changed, pendingAtOnce, made } = await page.evaluate(() => {
    const before = window.__fenmyr.saves().changes;
    const made = window.__fenmyr.newNote(0, 0);
    const now = window.__fenmyr.saves();
    return { changed: now.changes > before, pendingAtOnce: now.pending, made };
  });
  assert.deepStrictEqual([changed, pendingAtOnce], [true, true], 'a change is counted, and pending, as it is made');
  // the new note is being typed in, which would take the Delete key below
  await page.keyboard.press('Escape');
  await savesQuiet(page);
  const done = await saveCounts(page);
  assert.deepStrictEqual(
    [done.pending, done.written === done.changes, done.writes > start.writes, done.failing],
    [false, true, true, false],
    'and once the write has landed, nothing is pending, the write holds every change, and it was counted',
  );

  // a write that began before a change does not stand for it: the first write is held while the second change comes
  await page.evaluate(() => {
    const save = Fenmyr.save.bind(Fenmyr);
    const letGo: Array<() => void> = [];
    const held = { started: 0, letGo };
    window.__heldWrites = held;
    Fenmyr.save = async board => {
      // the bridge copies the board when the write starts, so a held write keeps the board as it was then
      const sent = structuredClone(board);
      const n = ++held.started;
      if (n === 1) await new Promise<void>(r => held.letGo.push(r));
      return save(sent);
    };
  });
  const before = await saveCounts(page);
  await remove('n1');
  await page.waitForFunction(() => window.__heldWrites?.started === 1);
  const first = await saveCounts(page);
  assert.deepStrictEqual(
    [first.changes > before.changes, first.written, first.pending],
    [true, before.written, true],
    'while the first write is held, it is not counted as written',
  );
  await remove('n2');
  await page.evaluate(() => window.__heldWrites?.letGo[0]?.());
  await page.waitForFunction(w => window.__fenmyr.saves().writes > w, first.writes);
  const mid = await saveCounts(page);
  assert.deepStrictEqual(
    [mid.writes, mid.written < mid.changes, mid.pending, onDisk()],
    [first.writes + 1, true, true, ['n2', made]],
    'the held write lands with the first change only, so the second is still pending, and the file shows just the first',
  );
  await savesQuiet(page);
  const last = await saveCounts(page);
  assert.deepStrictEqual(
    [last.written, last.pending, onDisk()],
    [last.changes, false, [made]],
    'then the write that has it lands',
  );

  // savedAfter waits for a write that came after the change, and the file has the change when it returns
  await savedAfter(page, () =>
    page.evaluate(() => window.__fenmyr.newNote(0, 0)).then(() => page.keyboard.press('Escape')),
  );
  assert.strictEqual(onDisk().length, 2, 'a note added and written: the file has it when savedAfter returns');

  // a change that asks for no save fails by name, and doesn't pass on the write before it
  let named = '';
  try {
    await savedAfter(page, async () => {}, { label: 'a step that changes nothing', timeout: 600 });
  } catch (e) {
    named = e instanceof Error ? e.message : String(e);
  }
  assert.match(
    named,
    /^a step that changes nothing, written after the change was still not what it should be after 600 ms/,
    'it names the step',
  );
  assert.match(named, /\+\s+asked: false/, 'and says that no save was asked for');

  // saveWatch counts from the last time it was asked
  const saved = saveWatch(page);
  await page.evaluate(() => window.__fenmyr.newNote(500, 0));
  await page.keyboard.press('Escape');
  await saved();
  const watched = onDisk().length;
  await page.evaluate(() => window.__fenmyr.newNote(500, 200));
  await page.keyboard.press('Escape');
  await saved();
  assert.deepStrictEqual(
    [watched, onDisk().length],
    [3, 4],
    'a watch waits for each change in turn, and not for a write that was there already',
  );

  // a write that fails is not counted as written: failing says so, and the retry that lands brings it back
  await page.evaluate(() => {
    const save = Fenmyr.save.bind(Fenmyr);
    let refuse = true;
    Reflect.set(window, 'allowWrites', () => (refuse = false));
    Fenmyr.save = async board => {
      if (refuse) throw new Error('the disk is full');
      return save(board);
    };
  });
  const wrote = (await saveCounts(page)).writes;
  await page.evaluate(() => window.__fenmyr.newNote(900, 0));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__fenmyr.saves().failing);
  const failed = await saveCounts(page);
  assert.deepStrictEqual(
    [failed.writes, failed.pending, failed.written < failed.changes],
    [wrote, true, true],
    'a failed write is not counted, and what it held is still pending',
  );
  await page.evaluate(() => Reflect.get(window, 'allowWrites')());
  await savesQuiet(page);
  assert.strictEqual(onDisk().length, 5, 'and the retry writes it');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('SAVE COUNT OK');
} finally {
  await l.close();
}

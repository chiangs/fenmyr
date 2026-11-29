// The boards and cards the app makes itself hold a note's words as `body` (format 6), as the ones made by hand do: every
// starter in the template picker, every framework it adds to the open board, and the note Myra makes on a birthday. A note
// from them has no `text`, and the words are drawn.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const first = board('b1', {
  cards: [card('n0', 'note', { x: 0, y: 0, w: 220, h: 120, r: 0, body: 'Zqfirst' })],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [first], open: 'b1' });
const { page } = l;
type Seen = { id: string; type: string; title?: string; body?: string; text?: string };
const notes = (): Promise<Seen[]> =>
  page.evaluate(() =>
    window.__fenmyr
      .curBoard()
      .cards.flatMap(c =>
        c.type === 'note' ? [{ id: c.id, type: c.type, title: c.title, body: c.body, text: c.text }] : [],
      ),
  );
const drawnWords = () =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('#cards .card.note .text')].filter(e => (e.textContent ?? '').trim() !== '').length,
  );
const rows = (attr: string) =>
  page.evaluate(
    attr => [...document.querySelectorAll<HTMLElement>(`#tplPick [${attr}]`)].map(e => e.getAttribute(attr) ?? ''),
    attr,
  );
const pick = (selector: string) => page.evaluate(sel => document.querySelector<HTMLElement>(sel)?.click(), selector);
// what is wrong with the notes now on the board, or nothing
const wrong = async (what: string, before: string[]) => {
  const now = (await notes()).filter(c => !before.includes(c.id));
  const words = now.filter(c => typeof c.body === 'string' && c.body !== '');
  return [
    ...(words.length ? [] : [`${what} made no note with words`]),
    ...now.filter(c => 'text' in c && c.text !== undefined).map(c => `${what}: ${c.id} holds text`),
    ...((await drawnWords()) >= words.length ? [] : [`${what} draws fewer notes with words than it made`]),
  ];
};
try {
  const starters = await rows('data-starter');
  assert.ok(starters.length >= 5, 'the picker offers the starter boards');
  const problems: string[] = [];
  for (const name of starters) {
    await pick(`#tplPick [data-starter="${name}"]`);
    await page.waitForFunction(n => window.__fenmyr.curBoard().name === n, name);
    await still(page);
    problems.push(...(await wrong(`starter ${name}`, [])));
  }
  assert.deepStrictEqual(
    problems,
    [],
    'every starter board holds its notes’ words as body, none as text, and draws them',
  );

  const frameworks = await rows('data-tpl');
  assert.ok(frameworks.length >= 3, 'the picker offers frameworks');
  const added: string[] = [];
  for (const key of frameworks) {
    const before = (await notes()).map(c => c.id);
    await pick(`#tplPick [data-tpl="${key}"]`);
    await still(page);
    added.push(...(await wrong(`framework ${key}`, before)));
  }
  assert.deepStrictEqual(added, [], 'and every framework adds its notes with their words as body, none as text');
  // the note Myra makes on a birthday
  const before = (await notes()).map(c => c.id);
  await page.evaluate(() =>
    window.__fenmyr.celebrateBirthday({ kind: 'today', year: 2027, days: 0, date: new Date() }, true),
  );
  const party = (await notes()).filter(c => !before.includes(c.id) && /Happy birthday/.test(c.title ?? ''));
  assert.deepStrictEqual(
    party.map(c => [typeof c.body === 'string' && c.body !== '', 'text' in c && c.text !== undefined]),
    [[true, false]],
    'and the note she makes on a birthday has its words as body',
  );
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT BODY BUILT IN OK');
} finally {
  await l.close();
}

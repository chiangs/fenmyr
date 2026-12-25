// Each tool, button, view, template, slash command, shortcut and menu item that a sentence on the demo project's boards sends a
// person to is still made by the code under that name, and the boards still say it. tests/support/namesDemo.ts says which file
// makes each and with what code: this fails when the file no longer holds it, which is a rename the words must follow, and
// when no board says it any more, which is a line to remove. Start here names the other boards as the library lists them,
// in its order, and the boards that sit inside a brief; a Canvas card is called what its board is; and Myra's how-to on Start
// here is the one the example board's template has. The README's About row says what Settings → About offers.
import assert from 'node:assert';
import fs from 'node:fs';
import { readManifest } from '../src/shared/fenmyrZip.ts';
import { checks } from './support/checks.ts';
import { demoBoards, demoWords } from './support/demoBoards.ts';
import { DEMO_NAMES } from './support/namesDemo.ts';

const c = checks();
const words = demoWords();
const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

for (const { name, file, code } of DEMO_NAMES)
  await c.check(name, () => {
    assert.ok(fs.readFileSync(file, 'utf8').includes(code), `${file} no longer has ${code}, so what is it called now?`);
    assert.match(words, new RegExp(`(?<!\\w)${escaped(name)}(?!\\w)`), 'the boards no longer say it');
  });

const read = readManifest(JSON.parse(fs.readFileSync('web/demo/manifest.json', 'utf8')));
assert.ok(read.ok, 'the manifest reads');
const boards = demoBoards();
const byId = new Map(boards.map(b => [b.id, b]));
const parentOf = (id: string) => byId.get(id)?.raw.parent;
const listed = read.value.boards.map(id => byId.get(id));
assert.ok(
  listed.every(b => b !== undefined),
  'every board the manifest lists has a file',
);
// the boards the library lists as they are, one after the other, and each brief's own, which sit inside it
const top = listed.filter(b => b && parentOf(b.id) === undefined && b.id !== 'start-here');
const startHere = byId.get('start-here');
const mapOf = (b: NonNullable<typeof startHere>) =>
  b.cards.filter(x => x.type === 'note' && x.color !== 'white' && !x.myra).sort((p, q) => p.y - q.y);

await c.check('Start here names each board as the library lists it, in the order the library has them', () => {
  assert.ok(startHere, 'Start here is a board of the demo');
  assert.deepStrictEqual(
    mapOf(startHere).map(n => (n.type === 'note' ? n.title : undefined)),
    top.map(b => b?.name),
  );
});

await c.check('Start here says which board is inside each brief, as the library lists it', () => {
  assert.ok(startHere);
  for (const [i, note] of mapOf(startHere).entries()) {
    const id = top[i]?.id,
      inside = boards.filter(b => b.raw.parent === id).map(b => b.name),
      last = note.type === 'note' ? (note.body ?? '').split('\n\n').pop() : undefined;
    if (inside.length) assert.strictEqual(last, `*Inside it: ${inside.join(', ')}.*`, `${top[i]?.name}`);
    else assert.ok(!(last ?? '').includes('Inside it'), `${top[i]?.name} holds no board`);
  }
});

await c.check('a Canvas card is called what the board it holds is called', () => {
  for (const b of boards)
    for (const card of b.cards) {
      if (card.type !== 'canvas') continue;
      assert.strictEqual(card.title, byId.get(card.board ?? '')?.name, `${b.file}: ${card.id}`);
    }
});

await c.check('Grow an idea hands off to the three briefs by the names the library gives them', () => {
  const grow = byId.get('grow-an-idea');
  const said = (grow?.cards ?? []).map(x => `${x.type === 'note' ? x.title : ''} ${x.type === 'note' ? x.body : ''}`);
  for (const name of top.slice(2).map(b => b?.name ?? ''))
    assert.ok(
      said.some(t => t.toLowerCase().includes(name.toLowerCase())),
      `no note of Grow an idea names ${name}`,
    );
});

await c.check('Myra’s how-to on Start here is the one the example board has, word for word', () => {
  const how = startHere?.cards.find(x => x.type === 'note' && x.myra);
  assert.ok(how?.type === 'note' && how.body, 'Start here has her note');
  assert.ok(
    fs.readFileSync('src/web/model/boards.ts', 'utf8').includes(how.body),
    'src/web/model/boards.ts has no note with these words, so the example board says it another way now',
  );
});

await c.check(
  'the README’s About row says the demo project, which Settings → About offers, and not the example board',
  () => {
    const row = fs
      .readFileSync('README.md', 'utf8')
      .split('\n')
      .find(line => line.startsWith('| **About** |'));
    assert.ok(row, 'the README has a row for the About tab');
    assert.ok(row.includes('the tour and the demo project'), `the row says: ${row}`);
  },
);

c.done();

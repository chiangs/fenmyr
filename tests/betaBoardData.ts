// The Beta testing board's data, with no app: betaBoard.json is a board file this build reads whole, every prompt note in
// an area's Your notes has one of the four tags, nothing in it holds a picture or a recording inside the file, its words
// use no retired phrase and name only keys the toolbar or the keymap has, and a board made from it has ids of its own
// with the This build note filled in. tests/betaBoard.ts makes it in the app.
import assert from 'node:assert';
import { appBuildOf } from '../src/shared/buildStamp.ts';
import { isRecord, parseBoard } from '../src/shared/model.ts';
import file from '../src/web/content/betaBoard.json' with { type: 'json' };
import { betaBoard, thisBuildLine } from '../src/web/content/betaBoard.ts';
import { SHORTCUTS } from '../src/web/input/keymap.ts';
import { TOOLBAR } from '../src/web/ui/toolbarTable.ts';
import { RULES } from './support/retiredRules.ts';

const raw: unknown = file;
const board = parseBoard(raw);
assert.ok(board, 'betaBoard.json is a board file');
const cards = board.cards ?? [];
const tray = board.tray ?? [];
const count = (list: string) => {
  const items = isRecord(raw) ? raw[list] : undefined;
  return Array.isArray(items) ? items.length : 0;
};
assert.ok(cards.length > 20, 'the board has its cards');
assert.strictEqual(cards.length, count('cards'), 'parseBoard keeps every card');
assert.strictEqual(tray.length, count('tray'), 'and every card in Unsorted');
assert.deepStrictEqual(
  [...cards, ...tray].filter(c => c.type === 'unknown').map(c => c.id),
  [],
  'this build reads every card',
);
const ids = [...cards, ...tray].map(c => c.id);
assert.strictEqual(new Set(ids).size, ids.length, 'no id is used twice');

// every string a card holds, with the key it sits under, however deep
function strings(x: unknown, key = ''): [key: string, text: string][] {
  if (typeof x === 'string') return [[key, x]];
  if (Array.isArray(x)) return x.flatMap(v => strings(v, key));
  return isRecord(x) ? Object.entries(x).flatMap(([k, v]) => strings(v, k)) : [];
}
const held = [...cards, ...tray].flatMap(c => strings(c));

// each prompt note in an area's Your notes is for one of the four things a tester tells us, so /tag finds it
const TAGS = ['worked', 'confusing', 'bug', 'wish'];
const areas = cards.filter(c => c.type === 'collection' && c.name === 'Your notes');
assert.ok(areas.length >= 6, `${areas.length} areas have Your notes`);
for (const area of areas) {
  assert.ok(area.type === 'collection');
  assert.ok(area.kids.length > 0, 'an area’s Your notes holds notes');
  for (const kid of area.kids) {
    const note = cards.find(c => c.id === kid);
    assert.ok(note?.type === 'note', `${kid} in Your notes is a note`);
    const tags = (note.tags ?? []).filter(t => TAGS.includes(t));
    assert.strictEqual(tags.length, 1, `“${note.title}” has exactly one of ${TAGS.join(', ')}, not ${tags.length}`);
  }
}

// a picture or recording inside the file would travel in the repo, and one held on this computer means nothing on another
for (const [key, text] of held)
  assert.ok(!/^(data|fenmyrmedia):/.test(text), `${key} holds a ${text.slice(0, text.indexOf(':') + 1)} URL`);

// the words
const WORDS = held
  .filter(([key]) => !['id', 'type', 'color', 'src', 'kids', 'mv'].includes(key))
  .map(([, text]) => text);
assert.ok(WORDS.length > 100, 'the board has its words');
for (const line of WORDS)
  for (const rule of RULES)
    assert.strictEqual([...line.matchAll(rule.pattern)].length, 0, `"${line}" uses a retired phrase: ${rule.say}`);

// a key in the words is a Mac-symbol chord (⌘K, which osWords.ts spells Ctrl+K on Linux) or a capital letter in brackets
// after what it does (Make a note (N)), or a letter after "press"
const KEYS = new Set([...TOOLBAR.tools.flatMap(t => (t.key ? [t.key] : [])), ...SHORTCUTS.map(s => s.keys)]);
const keysIn = (line: string) => [
  ...[...line.matchAll(/[⌃⌥⇧⌘]+[^\s,;:)]+/g)].map(m => m[0]),
  ...[...line.matchAll(/\(([A-Z])\)/g)].map(m => m[1] ?? ''),
  ...[...line.matchAll(/\bpress ([A-Z])\b/gi)].map(m => m[1] ?? ''),
];
// a chord that ends a sentence takes the full stop with it, and ⌘. is a key of its own
const real = (k: string) => KEYS.has(k) || (k.endsWith('.') && KEYS.has(k.slice(0, -1)));
const named = [...new Set(WORDS.flatMap(keysIn))];
assert.ok(named.length >= 15, `the words name ${named.length} keys; the search has stopped finding them`);
for (const k of named) assert.ok(real(k), `${k} is a key in the toolbar or the keymap`);

// a board made from it
const stamp = { commit: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', changes: false, builtAt: null };
const linux = { install: 'clone', platform: 'linux', arch: 'x64', electron: null, chrome: null } as const;
const beta = appBuildOf('1.1.0-beta.1', stamp, linux);
let n = 0;
const mint = () => `~${++n}~`;
const plain = betaBoard(null, 'beta', mint);
const made = betaBoard(beta, 'beta', mint);

{
  const fresh = [...made.cards, ...made.tray].map(c => c.id);
  assert.strictEqual(fresh.length, ids.length, 'every card is made');
  assert.strictEqual(new Set(fresh).size, fresh.length, 'with an id of its own');
  assert.ok(
    fresh.every(i => !ids.includes(i)),
    'none of them the file’s',
  );
  assert.deepStrictEqual(
    made.wires.map(l => l.id).filter(i => fresh.includes(i)),
    [],
    'a wire’s id is not a card’s',
  );
  assert.strictEqual(made.wires.length, count('wires'), 'every wire is made');
  assert.strictEqual(cards.filter(c => c.group).length, 0, 'the board holds no groups, so there is no group to renew');
  assert.strictEqual(cards.filter(c => c.onFrame).length, 0, 'and no card on a screen');
}

// with the new ids put back it is the board in the file, but for the note that says which build it is
{
  const was = new Map([...plain.cards, ...plain.tray].map((c, i) => [c.id, ids[i] ?? ''] as const));
  const back = (list: typeof plain.cards) =>
    JSON.parse(JSON.stringify(list).replace(/~\d+~/g, id => was.get(id) ?? id));
  assert.deepStrictEqual(back(plain.cards), cards, 'the cards are the file’s');
  assert.deepStrictEqual(back(plain.tray), tray, 'and the tray');
}

// the This build note
const noteOf = (b: typeof made) => b.cards.find(c => c.type === 'note' && c.title === 'This build');
const words = (b: typeof made) => {
  const note = noteOf(b);
  return note?.type === 'note' ? note.body : undefined;
};
assert.ok(noteOf(made), 'the board has a This build note');
assert.strictEqual(
  words(made),
  'Fenmyr 1.1.0-beta.1 · Commit a1b2c3d · Channel: Beta · Linux x64',
  'it says the version, the short commit, the channel and the system',
);
assert.strictEqual(words(made), thisBuildLine(beta, 'beta'));
assert.strictEqual(
  thisBuildLine(
    appBuildOf('1.1.0-beta.2', { ...stamp, changes: true }, { ...linux, platform: 'darwin', arch: 'arm64' }),
    'main',
  ),
  'Fenmyr 1.1.0-beta.2 · Commit a1b2c3d with uncommitted changes · Channel: Every change · macOS arm64',
  'with uncommitted changes when the stamp says so, and the channel as Settings names it',
);
assert.strictEqual(
  thisBuildLine(appBuildOf('1.1.0-beta.2', { commit: null, changes: false, builtAt: null }, linux), 'stable'),
  'Fenmyr 1.1.0-beta.2 · Channel: Stable · Linux x64',
  'a build with no commit leaves it out',
);
assert.notStrictEqual(words(plain), words(made), 'with no build known the note keeps the words it was written with');
assert.ok((words(plain) ?? '').includes('Filled in when this board is made'), 'the placeholder is the file’s own');
assert.deepStrictEqual(
  made.cards.filter(c => c.id !== noteOf(made)?.id).map(c => JSON.stringify(c).replace(/~\d+~/g, '')),
  plain.cards.filter(c => c.id !== noteOf(plain)?.id).map(c => JSON.stringify(c).replace(/~\d+~/g, '')),
  'and no other card differs',
);

console.log('ok');

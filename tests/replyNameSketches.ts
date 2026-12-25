// Myra can suggest names for sketches that have none (#566): her reply's `nameSketches` lists the pen strokes each goes
// round and its name, a bad entry drops alone and never costs her the reply, a name is one line of the length a board's is,
// and at most three are kept. The suggestion is stored with her message as a button's data, so it comes back when the
// chat is read from the board file, a broken one dropping alone. In Node: nothing is drawn, and whether the strokes
// still exist is looked at when the button is pressed, not here. On the page from tests/support/nodePage.ts, so her line
// can be made, which is where the suggestion is attached to it for the board that is open.
import './support/nodePage.ts';
import assert from 'node:assert';
import { type ChatAction, type ChatMsg, MAX_GUESSES, NAME_MAX, readMsgs } from '../src/shared/chat.ts';
import { parseBoard } from '../src/shared/model.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import { initSession } from '../src/web/core/base.ts';
import { session } from '../src/web/core/state.ts';
import { replyLine } from '../src/web/myra/replyLine.ts';
import { initSettings } from '../src/web/settings/settings.ts';
import { checks } from './support/checks.ts';

initSettings('linux');
initSession();

const c = checks();
const guesses = (nameSketches: unknown) => parseReply({ say: 'hi', nameSketches }).nameSketches;
const good = (n: number) => ({ strokes: [`s${n}a`, `s${n}b`], name: `Sketch ${n}` });

await c.check('a reply with guesses has them, and one without the key is as it was', () => {
  const got = parseReply({ say: 'These look like screens.', nameSketches: [good(1), good(2)] });
  assert.deepStrictEqual(got.nameSketches, [good(1), good(2)]);
  assert.strictEqual(got.say, 'These look like screens.', 'the rest of the reply stays');
  assert.deepStrictEqual(parseReply({ say: 'hi' }), { say: 'hi' }, 'no key, no guesses, nothing else changed');
  assert.deepStrictEqual(parseReply({ nameSketches: [] }).nameSketches, [], 'an empty list is no guesses');
  assert.deepStrictEqual(
    guesses([{ strokes: ['s1'], name: 'Login', note: 'her own extra' }]),
    [{ strokes: ['s1'], name: 'Login' }],
    'a field she makes up is not kept',
  );
});

await c.check('a bad entry drops alone', () => {
  const odd: unknown[] = [
    { strokes: [], name: 'No strokes' },
    { name: 'Strokes missing' },
    { strokes: ['s1'], name: '' },
    { strokes: ['s1'], name: '   \n  ' },
    { strokes: ['s1'] },
    { strokes: ['s1'], name: 5 },
    { strokes: ['s1'], name: ['Login'] },
    { strokes: [1, 2], name: 'Numbers' },
    { strokes: ['s1', 2], name: 'One number' },
    { strokes: 's1', name: 'Text for a list' },
    { strokes: null, name: 'Nothing' },
    'Login',
    7,
    null,
    ['s1', 'Login'],
  ];
  for (const bad of odd) {
    assert.deepStrictEqual(guesses([good(1), bad, good(2)]), [good(1), good(2)], `${JSON.stringify(bad)} drops alone`);
  }
  assert.deepStrictEqual(guesses(odd), [], 'a list of nothing but bad entries has none');
  for (const notAList of ['Login', 7, null, true, {}, { strokes: ['s1'], name: 'Login' }]) {
    const got = parseReply({ say: 'hi', nameSketches: notAList });
    assert.strictEqual(got.say, 'hi', `${JSON.stringify(notAList)} leaves the rest of the reply`);
    assert.strictEqual(got.nameSketches, undefined, `${JSON.stringify(notAList)} gives no guesses`);
  }
});

await c.check('a name is cut to one line of at most the length a board name has', () => {
  assert.strictEqual(NAME_MAX, 60);
  const [multi] = guesses([{ strokes: ['s1'], name: '  Sign in\n   screen\t\u202e ' }]) ?? [];
  assert.strictEqual(multi?.name, 'Sign in screen', 'one line, with the spaces tidied and no hidden direction marks');
  const [long] = guesses([{ strokes: ['s1'], name: `${'word '.repeat(60)}` }]) ?? [];
  assert.strictEqual(Array.from(long?.name ?? '').length, NAME_MAX, 'kept to the length of a board name');
  assert.ok(long?.name.endsWith('…'), 'with an ellipsis');
  const exact = 'x'.repeat(NAME_MAX);
  assert.strictEqual(
    guesses([{ strokes: ['s1'], name: exact }])?.[0]?.name,
    exact,
    'a name of that length stays whole',
  );
});

await c.check('at most three are kept, counting only the good ones', () => {
  assert.strictEqual(MAX_GUESSES, 3);
  const four = [1, 2, 3, 4].map(good);
  assert.deepStrictEqual(guesses(four), four.slice(0, 3), 'the fourth drops');
  const mixed = [{ strokes: [], name: 'Bad' }, good(1), 'bad', good(2), good(3), good(4), good(5)];
  assert.deepStrictEqual(guesses(mixed), [good(1), good(2), good(3)], 'a bad entry takes no place');
  assert.strictEqual(guesses(Array.from({ length: 5000 }, (_, i) => good(i)))?.length, 3, 'a huge list too');
});

const guess = { strokes: ['p1', 'p2'], name: 'Sign in' };
const act: ChatAction = { kind: 'nameSketches', board: 'b1', guesses: [guess, good(2)] };
const chat: ChatMsg[] = [
  { who: 'me', text: 'What are these sketches?', t: 1 },
  { who: 'myra', text: 'They look like screens.', t: 2, acts: [{ kind: 'next', text: 'Name them' }, act] },
];
const stored = (x: unknown): unknown => JSON.parse(JSON.stringify(x));

await c.check('the stored act comes back as it was from the chat as written and from the board file', () => {
  assert.deepStrictEqual(readMsgs(stored(chat)), chat, 'the chat as it is written and read back');
  const board = parseBoard({ id: 'b1', cards: [], chat: stored(chat) });
  assert.deepStrictEqual(board?.chat, chat, 'the same in a board file');
});

await c.check('a broken stored act drops alone, and its message and the other buttons stay', () => {
  const next = { kind: 'next', text: 'Name them' };
  const broken: unknown[] = [
    { kind: 'nameSketches', guesses: [guess] },
    { kind: 'nameSketches', board: 7, guesses: [guess] },
    { kind: 'nameSketches', board: 'b1' },
    { kind: 'nameSketches', board: 'b1', guesses: 'Sign in' },
    { kind: 'nameSketches', board: 'b1', guesses: [] },
    { kind: 'nameSketches', board: 'b1', guesses: [{ strokes: [], name: 'x' }, { name: 'y' }, 3] },
  ];
  for (const bad of broken) {
    const [msg] = readMsgs([{ who: 'myra', text: 'Here.', t: 5, acts: [next, bad] }]);
    assert.deepStrictEqual(msg?.acts, [next], `${JSON.stringify(bad)} drops and the next button stays`);
    assert.strictEqual(msg?.text, 'Here.');
  }
  const [mended] = readMsgs([
    {
      who: 'myra',
      text: 'Here.',
      t: 5,
      acts: [{ kind: 'nameSketches', board: 'b1', guesses: [guess, { strokes: [], name: 'x' }, 'y', good(2)] }],
    },
  ]);
  assert.deepStrictEqual(
    mended?.acts,
    [{ kind: 'nameSketches', board: 'b1', guesses: [guess, good(2)] }],
    'a bad guess',
  );
  const [cut] = readMsgs([
    {
      who: 'myra',
      text: 'Here.',
      t: 5,
      acts: [{ kind: 'nameSketches', board: 'b1', guesses: [1, 2, 3, 4, 5].map(good) }],
    },
  ]);
  const kept = cut?.acts?.[0];
  assert.strictEqual(
    kept?.kind === 'nameSketches' ? kept.guesses.length : 0,
    3,
    'a file with more than three keeps three',
  );
});

// her line as the chat gets it, for a reply she gave on the board `session.board` is
const lineFor = (reply: unknown) =>
  replyLine(
    {
      reply: parseReply(reply),
      q: 'What are these?',
      ctx: { asked: false, used: [], sees: { sel: [], pictures: false, vaults: [], web: false, added: [] } },
      pictures: [],
      template: null,
      notes: [],
    },
    [],
    [],
  );

await c.check('her line carries the guesses for the open board, and none without them', () => {
  session.board = { id: 'b9', name: 'B', cards: [], wires: [], tray: [] };
  const named = lineFor({ say: 'These look like screens.', nameSketches: [good(1), good(2)] });
  assert.deepStrictEqual(named.acts, [{ kind: 'nameSketches', board: 'b9', guesses: [good(1), good(2)] }]);
  assert.deepStrictEqual(lineFor({ say: 'Hi.', nameSketches: [{ name: 'x' }] }).acts, [], 'none left, no act');
  assert.deepStrictEqual(lineFor({ say: 'Hi.' }).acts, [], 'no key, no act');
  session.board = { id: 'b10', name: 'C', cards: [], wires: [], tray: [] };
  const other = lineFor({ nameSketches: [good(1)] }).acts[0];
  assert.deepStrictEqual(
    other,
    { kind: 'nameSketches', board: 'b10', guesses: [good(1)] },
    'for the board that is open',
  );
});

await c.check('the button is stored with the message and the other buttons stay', () => {
  session.board = { id: 'b9', name: 'B', cards: [], wires: [], tray: [] };
  const line = lineFor({ say: 'Try these.', next: ['Name them'], nameSketches: [good(1)] });
  assert.deepStrictEqual(
    line.acts.map(a => ('kind' in a ? a.kind : 'closure')),
    ['next', 'nameSketches'],
    'her own next step and the guesses',
  );
});

c.done();

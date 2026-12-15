// Library and board files keep what they had, keep the prototype fields when they're sound, and drop them when not.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { DRAFT_MAX } from '../src/shared/chat.ts';
import { parseBoard, parseLibrary } from '../src/shared/model.ts';
import { githubOf, readRepoLink, repoClash, repoNameFor, splitBuildReply } from '../src/shared/repos.ts';
import { storedBoard } from '../src/shared/stored.ts';

const json = (x: unknown) => JSON.parse(JSON.stringify(x));

const oldLibrary = {
  projects: [{ id: 'p1', name: 'Acme', open: true }],
  folders: [{ id: 'f1', name: 'Planning', project: 'p1' }],
  order: { f1: ['b1'] },
};
assert.deepStrictEqual(
  json(parseLibrary(oldLibrary)),
  oldLibrary,
  'a library from before prototypes saves back unchanged',
);

const oldBoard = { id: 'b1', name: 'Plan', cards: [], links: [], tray: [], chat: [{ who: 'me', text: 'hi', t: 1 }] };
const { links, ...oldRest } = oldBoard;
assert.deepStrictEqual(
  json(parseBoard(oldBoard)),
  { ...oldRest, wires: links, v: BOARD_FORMAT },
  'a board from before prototypes saves back unchanged, except that it now says its format and calls its wires wires',
);

const set = { added: ['a'], moved: ['b'], removed: ['c'], relaid: { kb: ['k1', 'kb'] }, wires: { added: ['l1'] } };
const everyKind = [
  { kind: 'next', text: 'Make it a list' },
  { kind: 'changes', reply: 'r1', set },
  { kind: 'changes', reply: 'r2', set, lines: ['+ 1 kanban, Phases, with 3 columns', '− 1 card removed'] },
  { kind: 'source', card: 'n1' },
  { kind: 'buildUndo', board: 'pb', snapshot: 'abc123' },
  { kind: 'buildUndo', board: 'pb', snapshot: 'def456', build: 'k3x9q2' },
  { kind: 'commit', board: 'pb', message: 'Make the heading' },
  {
    kind: 'read',
    notes: [{ vault: 'v1', rel: 'Plans/Roadmap.md', title: 'Roadmap' }],
    pages: [{ url: 'https://example.com/a', title: 'Planning in phases' }],
  },
];
const withActs = (acts: unknown) => ({
  v: BOARD_FORMAT,
  id: 'b1',
  name: 'Plan',
  cards: [],
  wires: [],
  tray: [],
  chat: [{ who: 'myra', text: 'Done!', t: 2, acts }],
});
assert.deepStrictEqual(
  json(parseBoard(withActs(everyKind))),
  withActs(everyKind),
  'every kind of stored button saves back as it was',
);
const kept = (acts: unknown) => parseBoard(withActs(acts))?.chat?.[0];
assert.deepStrictEqual(
  kept([
    { kind: 'offer', board: 'x' },
    { kind: 'next' },
    { kind: 'source', card: 7 },
    { kind: 'changes', reply: 'r1', set: { ...set, moved: [1] } },
    { kind: 'changes', reply: 'r1', set: { ...set, relaid: { kb: 'k1' } } },
    'next',
    null,
    { kind: 'commit', message: 'No board' },
    { kind: 'commit', board: 'pb', message: 'Keep me' },
  ])?.acts,
  [{ kind: 'commit', board: 'pb', message: 'Keep me' }],
  'an unknown kind and a malformed button are dropped, and the rest kept',
);
assert.deepStrictEqual(
  kept([
    {
      kind: 'changes',
      reply: 'r1',
      set: { ...set, edited: [], relaid: {}, wires: { added: [], removed: [] }, skipped: [] },
    },
  ])?.acts,
  [{ kind: 'changes', reply: 'r1', set: { added: ['a'], moved: ['b'], removed: ['c'] } }],
  'a change set keeps only the lists with something in them',
);
assert.deepStrictEqual(
  kept([{ kind: 'changes', reply: 'r1', set, lines: ['+ 1 note', 2] }])?.acts,
  [{ kind: 'changes', reply: 'r1', set }],
  'summary lines that are not all words are dropped, and what the reply changed is kept',
);
assert.deepStrictEqual(
  json(kept([{ kind: 'toString' }, { kind: 'next', text: 3 }])),
  { who: 'myra', text: 'Done!', t: 2 },
  'a message whose buttons are all unreadable stays, with no buttons key',
);
assert.deepStrictEqual(json(kept('next')), { who: 'myra', text: 'Done!', t: 2 }, 'buttons that are not a list too');
assert.deepStrictEqual(
  kept([
    {
      kind: 'read',
      notes: [
        { vault: 'v1', rel: 'a.md', title: 'A' },
        { vault: 'v1', rel: 'b.md' },
      ],
      pages: [
        { url: 'javascript:alert(1)', title: 'Script' },
        { url: 'file:///etc/passwd', title: 'File' },
        { url: 'obsidian://open?vault=x', title: 'App' },
        { url: 'http://example.com/', title: 'Kept' },
        { url: `https://example.com/${'a'.repeat(2100)}`, title: 'Too long' },
        { url: 'https://example.com/rtl', title: 'abc\u202Egpj.exe' },
      ],
    },
    { kind: 'read', pages: [{ url: 'https://example.com/b', title: 'Only pages' }] },
    { kind: 'read', notes: [], pages: [{ url: 'javascript:void 0', title: 'Nothing left' }] },
  ])?.acts,
  [
    {
      kind: 'read',
      notes: [{ vault: 'v1', rel: 'a.md', title: 'A' }],
      pages: [
        { url: 'http://example.com/', title: 'Kept' },
        { url: 'https://example.com/rtl', title: 'abc gpj.exe' },
      ],
    },
    { kind: 'read', notes: [], pages: [{ url: 'https://example.com/b', title: 'Only pages' }] },
  ],
  'what she read keeps only sound notes and http or https pages under 2048 characters, without bidi controls in titles; a missing list reads as empty, and an empty one goes',
);
const earlier = {
  v: BOARD_FORMAT,
  id: 'b1',
  name: 'Plan',
  chats: [{ id: 'c1', title: 'Before', t: 1, msgs: withActs(everyKind).chat }],
};
assert.deepStrictEqual(json(parseBoard(earlier)), earlier, 'an earlier chat keeps its buttons too');

const lib = parseLibrary({
  projects: [
    { id: 'p1', name: 'Acme', repo: { path: '/home/me/code/acme' } },
    { id: 'p2', name: 'Relative', repo: { path: 'code/acme' } },
    { id: 'p3', name: 'Junk', repo: 'yes' },
  ],
  folders: [
    { id: 'f1', name: 'Checkout prototypes', project: 'p1', kind: 'prototyping' },
    { id: 'f2', name: 'Odd', project: 'p1', kind: 'secret' },
  ],
});
assert.deepStrictEqual(lib.projects[0]?.repo, { path: '/home/me/code/acme' }, 'an absolute repo path is kept');
assert.strictEqual(lib.projects[1]?.repo, undefined, 'a relative repo path is dropped');
assert.strictEqual(lib.projects[2]?.repo, undefined, 'a repo that is not an object is dropped');
assert.strictEqual(lib.folders[0]?.kind, 'prototyping', 'a prototyping folder stays one');
assert.ok(!('kind' in (lib.folders[1] ?? {})), 'an unknown folder kind is dropped');
assert.deepStrictEqual(
  parseLibrary([{ id: 'f1', name: 'Old list', kind: 'prototyping' }]).folders[0]?.kind,
  'prototyping',
  'the oldest library format reads folder kinds too',
);

const proto = (p: unknown) => parseBoard({ id: 'b2', name: 'Checkout', kind: 'prototype', proto: p });
assert.deepStrictEqual(proto({ dir: 'prototypes/checkout-flow', stack: 'html' })?.proto, {
  dir: 'prototypes/checkout-flow',
  stack: 'html',
});
assert.strictEqual(proto({ dir: 'prototypes/checkout-flow' })?.proto?.stack, 'react', 'the stack defaults to React');
const named = { dir: 'prototypes/checkout-flow', stack: 'react', build: 'k3x9q2' };
assert.deepStrictEqual(json(proto(named)?.proto), named, 'a prototype keeps the build it last started');
for (const build of [7, '', 'x'.repeat(65)])
  assert.ok(!('build' in json(proto({ ...named, build })?.proto)), `a build of ${JSON.stringify(build)} is dropped`);
for (const dir of ['../escape', 'prototypes/../../etc', 'prototypes/a/b', 'src/app', 'prototypes/Checkout', '', 7]) {
  const b = json(proto({ dir, stack: 'react' }));
  assert.ok(!('kind' in b) && !('proto' in b), `a code folder of ${JSON.stringify(dir)} makes it a plain board`);
}
const strayProto = json(parseBoard({ id: 'b3', name: 'Plain', proto: { dir: 'prototypes/x', stack: 'react' } }));
assert.ok(!('proto' in strayProto), 'a code folder without the prototype kind is dropped');

// a doc card keeps the role that makes it a prototype board's own rules or design, and its Ignore switch, and a board
// saved before them opens as it was
const withDocs = (...docs: Record<string, unknown>[]) => ({
  id: 'b4',
  name: 'Guides',
  cards: docs.map((d, i) => ({ id: `d${i}`, type: 'doc', x: 0, y: i * 100, w: 240, h: 52, body: 'Words', ...d })),
  links: [],
  tray: [],
});
const docsOf = (...docs: Record<string, unknown>[]) => json(parseBoard(withDocs(...docs))?.cards);
const guided = [{ role: 'rules', ignoreRepo: true }, { role: 'design' }, {}];
assert.deepStrictEqual(
  docsOf(...guided),
  json(withDocs(...guided).cards),
  'a role and the Ignore switch save back as they were, and a doc without them is unchanged',
);
const odd = docsOf(
  { role: 'colours', ignoreRepo: true },
  { role: 'rules', ignoreRepo: 'yes' },
  { role: 'design', ignoreRepo: false },
  { role: 7, ignoreRepo: 1 },
);
assert.deepStrictEqual(
  odd.map((c: Record<string, unknown>) => [c.type, c.body, 'role' in c, 'ignoreRepo' in c]),
  [
    ['doc', 'Words', false, true],
    ['doc', 'Words', true, false],
    ['doc', 'Words', true, false],
    ['doc', 'Words', false, false],
  ],
  'a role that is neither word and a switch that is not true are each dropped alone, and the doc still opens',
);

const acme = { id: 'a', name: 'Acme', repo: { path: '/code/acme' } },
  none = { id: 'c', name: 'None' };
const clash = (self: string, root: string) => repoClash([acme, none], self, root)?.name;
assert.strictEqual(clash('x', '/code/acme'), 'Acme', 'the same repo is taken');
assert.strictEqual(clash('x', '/code/acme/inner'), 'Acme', 'a repo inside a linked one is taken');
assert.strictEqual(clash('x', '/code'), 'Acme', 'a repo around a linked one is taken');
assert.strictEqual(clash('x', '/code/acme2'), undefined, 'a name that only starts the same is free');
assert.strictEqual(clash('a', '/code/acme'), undefined, 'a project never clashes with itself');
const rootRepo = { id: 'r', name: 'Everything', repo: { path: '/' } };
assert.strictEqual(repoClash([rootRepo], 'x', '/code/b')?.name, 'Everything', 'a repo at / holds every other');

for (const url of [
  'https://github.com/ann-lee/acme',
  'https://github.com/ann-lee/acme.git',
  'git@github.com:ann-lee/acme.git',
  'ssh://git@github.com/ann-lee/acme.git',
])
  assert.deepStrictEqual(githubOf(url), { owner: 'ann-lee', name: 'acme' }, url);
for (const url of ['https://gitlab.com/ann/acme', 'https://github.com/ann', 'https://evil.com/github.com/a/b'])
  assert.strictEqual(githubOf(url), null, url);
assert.strictEqual(repoNameFor('Checkout Flow!'), 'checkout-flow');
assert.strictEqual(repoNameFor('✦✦'), 'prototypes', 'a name with nothing usable still gets one');

const github = { owner: 'ann-lee', name: 'acme', account: 'ann-work' };
assert.deepStrictEqual(readRepoLink({ path: '/code/acme', github }), { path: '/code/acme', github });
assert.deepStrictEqual(
  readRepoLink({ path: '/code/acme', github: { ...github, name: '../x y' } }),
  { path: '/code/acme' },
  'a GitHub copy with a bad part is dropped and the folder kept',
);

assert.deepStrictEqual(
  splitBuildReply('I built it.\nCARDS: src/App.tsx=a1, b2; ./src/Field.tsx=c3; ../outside.txt=z9'),
  { text: 'I built it.', sources: { 'src/App.tsx': ['a1', 'b2'], 'src/Field.tsx': ['c3'] }, next: [] },
  'the builder’s card line comes off its reply, and a path outside the folder is dropped',
);
assert.deepStrictEqual(splitBuildReply('I built it.\nCARDS: none\nNEXT: none'), {
  text: 'I built it.',
  sources: {},
  next: [],
});
assert.deepStrictEqual(splitBuildReply('No line at all.'), { text: 'No line at all.', sources: {}, next: [] });
assert.deepStrictEqual(
  splitBuildReply('I built it.\nNEXT: Add a total |  | Show a receipt \nCARDS: src/App.tsx=a1'),
  { text: 'I built it.', sources: { 'src/App.tsx': ['a1'] }, next: ['Add a total', 'Show a receipt'] },
  'the next steps come off before the card line as well as after it',
);
assert.deepStrictEqual(
  splitBuildReply('NEXT: Mentioned first.\nI built it.\nNEXT: Add a total\nNEXT: Show a receipt'),
  { text: 'NEXT: Mentioned first.\nI built it.\nNEXT: Add a total', sources: {}, next: ['Show a receipt'] },
  'only the last line of each kind comes off, and nothing above her words',
);
assert.deepStrictEqual(
  splitBuildReply('I built it.\n**CARDS:** src/App.tsx=a1\n**NEXT:** Add a total | Show a receipt'),
  { text: 'I built it.', sources: { 'src/App.tsx': ['a1'] }, next: ['Add a total', 'Show a receipt'] },
  'keys written in bold come off',
);
assert.deepStrictEqual(
  splitBuildReply('I built it.\n`CARDS:` none\n**NEXT**: `Add a total` | `Show a receipt`'),
  { text: 'I built it.', sources: {}, next: ['Add a total', 'Show a receipt'] },
  'keys in backticks come off, and so do the backticks around each step',
);
assert.deepStrictEqual(
  splitBuildReply('I built it.\nNEXT: None.'),
  { text: 'I built it.', sources: {}, next: [] },
  'None. with a capital and a full stop means no steps',
);

const withDraft = (chatDraft: unknown) => ({ id: 'd1', name: 'Draft', cards: [], links: [], tray: [], chatDraft });
assert.deepStrictEqual(
  parseBoard(withDraft({ text: 'Plan the launch\nwith dates' }))?.chatDraft,
  { text: 'Plan the launch\nwith dates' },
  'a stored draft is kept',
);
for (const [bad, why] of [
  [{ text: 5 }, 'a draft whose text is not a string'],
  [{ text: '' }, 'an empty draft'],
  [{ text: 'x'.repeat(DRAFT_MAX + 1) }, 'a draft past the limit'],
  ['words', 'a draft that is not an object'],
  [null, 'no draft'],
] as const)
  assert.ok(!('chatDraft' in (parseBoard(withDraft(bad)) ?? {})), `${why} is dropped`);
assert.strictEqual(
  parseBoard(withDraft({ text: 'x'.repeat(DRAFT_MAX) }))?.chatDraft?.text.length,
  DRAFT_MAX,
  'a draft of exactly the limit is kept',
);
assert.deepStrictEqual(
  json(parseBoard(json(storedBoard(withDraft({ text: 'round trip' }))))),
  { ...withDraft({ text: 'round trip' }), v: BOARD_FORMAT },
  'a draft saves and reads back unchanged',
);

const long = 'é🙂\r\nlong paste '.repeat(300);
assert.deepStrictEqual(
  parseBoard(withDraft({ text: '', pasted: [{ id: 'p1', text: long }] }))?.chatDraft,
  { text: '', pasted: [{ id: 'p1', text: long }] },
  'a draft of only a pasted text is kept, whole',
);
assert.deepStrictEqual(
  parseBoard(
    withDraft({
      text: 'hi',
      pasted: [{ id: 'p1', text: long }, { id: 2, text: 'no id' }, { id: 'p3', text: '' }, 'x'],
    }),
  )?.chatDraft,
  { text: 'hi', pasted: [{ id: 'p1', text: long }] },
  'a bad pasted entry drops alone',
);
assert.deepStrictEqual(
  parseBoard(withDraft({ text: 'hi', pasted: 'words' }))?.chatDraft,
  { text: 'hi' },
  'pasted that is not a list reads as none, and a draft from before pastes reads as it was',
);
assert.deepStrictEqual(
  parseBoard(withDraft({ text: '', pasted: [{ id: 'p1', text: '' }] }))?.chatDraft,
  undefined,
  'a draft with nothing in it is dropped',
);
assert.strictEqual(
  parseBoard(withDraft({ text: 'x', pasted: [{ id: 'p1', text: 'y'.repeat(DRAFT_MAX) }] }))?.chatDraft,
  undefined,
  'typed words and pastes together stay within the budget',
);
assert.deepStrictEqual(
  json(parseBoard(json(storedBoard(withDraft({ text: 't', pasted: [{ id: 'p1', text: long }] }))))),
  { ...withDraft({ text: 't', pasted: [{ id: 'p1', text: long }] }), v: BOARD_FORMAT },
  'a pasted text saves and reads back unchanged',
);
// a hand-written board file with no card or tray list must not leave an undefined key, which would overwrite the empty
// lists openBoard starts from when it spreads the board over its defaults
const bare = parseBoard({ id: 'b2', name: 'Hand-written' });
assert(bare && !('cards' in bare) && !('tray' in bare), 'a board with no lists has no cards or tray key');
assert.deepStrictEqual(
  { cards: [], tray: [], ...bare }.cards,
  [],
  'the default empty card list survives the board being spread over it',
);
const notLists = parseBoard({ id: 'b3', cards: 'x', tray: { a: 1 } });
assert(notLists && !('cards' in notLists) && !('tray' in notLists), 'a list that is not a list is left out, not kept');
const kept2 = parseBoard({ id: 'b4', cards: [{ id: 'n', type: 'note', text: 'hi' }], tray: [] });
assert.strictEqual(kept2?.cards?.length, 1, 'a board with a card list keeps it');
assert.deepStrictEqual(kept2?.tray, [], 'and an empty tray list stays an empty list');

// a card this build can't read is kept, as a placeholder that holds it, and is written back as it was read, apart from its id,
// where it is and how big
const alien = { id: 'a1', type: 'zorblax', x: 10, y: 20, w: 100, h: 50, glitter: { n: [1, 2] }, text: 'words' };
const broken = { id: 'a2', type: 'collection', x: 1, y: 2, w: 3, h: 4, kids: [1, 2] };
const unreadable = parseBoard({ id: 'b5', cards: [alien, broken, { type: 'note', text: 'no id' }], tray: [alien] });
assert.deepStrictEqual(
  unreadable?.cards?.map(c => [c.id, c.type]),
  [
    ['a1', 'unknown'],
    ['a2', 'unknown'],
  ],
  'a card of an unknown type and one that fails the shape check are kept, and one with no id is not',
);
assert.deepStrictEqual(
  unreadable?.tray?.map(c => c.type),
  ['unknown'],
  'and so is one in Unsorted',
);
const back = storedBoard(json(unreadable));
assert.deepStrictEqual(back.cards?.[0], alien, 'a placeholder is written back as it was read');
assert.deepStrictEqual(back.cards?.[1], broken, 'so is the one that failed the shape check');
const first = unreadable?.cards?.[0];
assert(first, 'the placeholder is there');
const moved = storedBoard({ ...unreadable, cards: [{ ...first, x: 99, y: 98, w: 7, h: 6 }] });
assert.deepStrictEqual(
  moved.cards?.[0],
  { ...alien, x: 99, y: 98, w: 7, h: 6 },
  'moved or resized, it changes only there',
);
assert.deepStrictEqual(
  storedBoard(json(parseBoard(json(storedBoard(json(unreadable)))))).cards?.[0],
  alien,
  'and a board saved and read again holds the same',
);
const wrapped = parseBoard(json({ id: 'b6', cards: unreadable?.cards }));
assert.deepStrictEqual(
  wrapped?.cards?.map(c => c.type),
  ['unknown', 'unknown'],
  'a placeholder read back from a copy is still one',
);

console.log('MODEL OK');

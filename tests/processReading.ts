// What Myra is told on a process board: its cards are a process, read as people, steps, moves, decisions, rules and
// messages, summed up before the first build with a question about anything missing, and asked for as a request that
// names them and asks for no screen. A process with its spec put on the board as a doc card is told which card, that it is
// a snapshot of an earlier build and not the process, and that the other cards win when they disagree; one with no spec
// card is told nothing of it. A note titled Start or End is read by its title, whatever its label says, for her and for
// the builder, which adds an end called Done when the cards give none. A screens board and a board that is no prototype
// are told none of it.
import assert from 'node:assert';
import { buildProcess } from '../src/host/processPrompt.ts';
import { ask } from '../src/host/prompts.ts';
import { type Card, isRecord, type Wire } from '../src/shared/model.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';

const base = {
  request: 'what do you read here?',
  boardJSON: '{"prototype":{"stack":"react","kind":"process"}}',
  style: { name: 'Myra', chat: 'normal' as const, emoji: true },
  commands: undefined,
  confirmed: false,
  mobbin: false,
  higgs: false,
  web: false,
  vaultNotes: [],
  vaultTasks: undefined,
  canVault: false,
  files: [],
  plan: undefined,
};
const section = (prompt: string) => {
  const from = prompt.indexOf('PROCESS BOARD:');
  assert.notStrictEqual(from, -1, 'the prompt has a process section');
  return prompt.slice(from, prompt.indexOf('\nGIT:', from));
};

const on = ask({ ...base, prototype: true, process: true });
const reading = section(on);
assert.ok(
  on.indexOf('BUILDING: on a prototype board') < on.indexOf('PROCESS BOARD:') &&
    on.indexOf('PROCESS BOARD:') < on.indexOf('GIT:'),
  'it follows what she is told about building, before git',
);

for (const says of [
  'the board JSON\'s "prototype" has "kind": "process"',
  'the builder writes only its flow',
  'A note, or a checklist item, is a step',
  "A section is one person's lane, its name the person or role",
  'a wire of no kind is a move only with an arrowhead',
  "A move's words are the condition",
  'a number such as "over £1,000" splits on an amount',
  'a word such as Approve or Reject is a decision',
  "The order a card's wires are checked in",
  'A dashed wire is an optional path, taken only by choice',
  'A note or doc called Rules',
  'a doc called Messages holds the messages, with slots like {amount}',
])
  assert.ok(reading.includes(says), `she reads a process so: ${says}`);

// before the first build: a sum-up in the five kinds of thing, and a question about what is missing
for (const says of [
  'Before the first build, sum up in "say" what you read as people, steps, decisions, messages and rules',
  'ask about anything missing: a step with nobody to do it',
  'a wire with no words where a step splits two ways',
  "a threshold that isn't clear",
])
  assert.ok(reading.includes(says), `she is told: ${says}`);

// the request she writes for the builder, and the controls she offers
for (const says of [
  'The build request names the people, steps, decisions, messages and rules with the real words and the cards they come from',
  'asks for no screen, colour or code',
  'offer numbers in the flow, such as how long a step takes, when a reminder goes out or a threshold',
])
  assert.ok(reading.includes(says), `she is told: ${says}`);

// the spec card: named only when the board has one, and always as a printout the other cards outrank
const SPEC =
  'The doc card with id "sp1" is the spec Fenmyr wrote from an earlier build: a snapshot, not part of the process. It may be out of date, so when it disagrees with the other cards the other cards are right; never change it, and never ask the person which is right because of it. Changes go on the other cards.';
assert.ok(!reading.includes('snapshot'), 'with no spec card she is told nothing of one');
assert.strictEqual(
  section(ask({ ...base, prototype: true, process: true, spec: '' })),
  reading,
  'an empty spec id is no spec card',
);
const printed = section(ask({ ...base, prototype: true, process: true, spec: 'sp1' }));
assert.ok(printed.includes(SPEC), 'with one, she is told which it is and what it is');
assert.strictEqual(printed.replace(` ${SPEC}`, ''), reading, 'and nothing else of what she reads changes');
assert.ok(
  ask({ ...base, prototype: true, process: false, spec: 'sp1' }) === ask({ ...base, prototype: true }),
  'a board that is not a process is never told of a spec',
);

// the builder is sent a dashed wire as an optional path wherever it is drawn: inside a section, between sections and from a
// checklist, and is told what that is for and what to do about it
const at = (id: string, x: number, y: number, w: number, h: number) => ({ id, x, y, w, h });
const lanes: Card[] = [
  { ...at('drafters', 0, 0, 300, 400), type: 'section', name: 'Drafters' },
  { ...at('lawyers', 400, 0, 300, 400), type: 'section', name: 'Lawyers' },
  { ...at('draft', 40, 40, 200, 100), type: 'note', title: 'Draft' },
  { ...at('edit', 40, 240, 200, 100), type: 'note', title: 'Edit' },
  { ...at('legal', 440, 40, 200, 100), type: 'note', title: 'Legal review' },
  { ...at('checks', 800, 40, 200, 100), type: 'checklist', title: 'Checks', items: [{ t: 'Sources', done: false }] },
  { ...at('publish', 800, 240, 200, 100), type: 'note', title: 'Publish' },
  { ...at('links', 800, 440, 200, 100), type: 'note', title: 'Check the links' },
];
const wired: Wire[] = [
  { id: 'inside', a: 'draft', b: 'edit', arrow: true, dash: true },
  { id: 'between', a: 'drafters', b: 'lawyers', arrow: true, dash: true },
  { id: 'list', a: 'checks', b: 'publish', arrow: true, dash: true },
  { id: 'plain', a: 'legal', b: 'checks', arrow: true },
  { id: 'flow', a: 'edit', b: 'legal', kind: 'flow' },
  { id: 'part', a: 'publish', b: 'links', kind: 'hierarchy', angled: true, arrow: true },
];
const { briefs } = buildBriefs({ cards: lanes, wires: wired }, new Set(), false);
const sent = new Map(
  briefs.flatMap(b => {
    const card: unknown = JSON.parse(b.text);
    return isRecord(card) ? [[b.id, card] as const] : [];
  }),
);
for (const [from, to] of Object.entries({ draft: 'edit', drafters: 'lawyers', checks: 'publish' }))
  assert.deepStrictEqual(
    sent.get(from)?.wires,
    [{ to, arrow: 'end', optional: true }],
    `the builder is sent the dashed wire from ${from} to ${to} as optional`,
  );
assert.deepStrictEqual(sent.get('legal')?.wires, [{ to: 'checks', arrow: 'end' }], 'and a solid one as it is');
assert.deepStrictEqual(
  sent.get('edit')?.wires,
  [{ to: 'legal', arrow: 'none', kind: 'flow' }],
  'a flow wire with no arrowhead is sent as flow, with arrow none',
);
assert.deepStrictEqual(
  sent.get('publish')?.wires,
  [{ to: 'links', arrow: 'end', kind: 'hierarchy' }],
  'and a hierarchy wire as one, listed on its parent',
);
const told = buildProcess({
  request: 'Build it.',
  purpose: '',
  cards: briefs.map(b => b.text).join('\n'),
  errors: '',
  design: '',
  myra: '',
  boardDesign: '',
  boardRules: '',
  ignoreRepo: { rules: false, design: false },
  pictures: '',
});
for (const says of [
  'A "flow" wire is always a move from its card to the card it goes to, whatever its "arrow"',
  'A "hierarchy" wire is never a move, with or without an arrowhead',
  'it is no step: its words say what this step needs, uses or checks, its time is inside this step\'s, and its id goes in this step\'s "cards"',
  "A hierarchy wire that is dashed is a part done only sometimes, which flow.json can't say, so say so in your reply",
  'A wire with no kind goes by its "arrow"',
  'A dashed wire that is a move (a flow wire always is) is an optional path, taken only by choice: give its move "optional": true, a "choice" and no "if"',
  "write it before the card's other moves",
  "Its choice is the wire's words, or when it has none the name of the step or end it leads to",
  'never Skip, which says nothing of where it goes',
  'A step with an optional move also needs a move that is not optional',
  'When a dashed wire is a card\'s only way out, the card it leads to may be left out, so add a move from the card with no "choice"',
  'and otherwise to an end',
  'and say in your reply that you added it',
  'For each dashed wire add a case that picks its choice at that step, and for each step with dashed wires one that picks none of them',
])
  assert.ok(told.includes(says), `the builder is told: ${says}`);
// a note titled Start or End by its title, and an end added when the cards give none
for (const says of [
  'a note\'s "title", "body" and "label" (who does the step, when the note sits in no section)',
  'A note titled End, Finish, Finished or Done is an end, whatever its "label" or its section says: nobody does it, and it is never a step',
  'When its body describes work someone does, say in your reply that the work needs a note of its own before it',
  'A note that nobody does, outside every section and with no way on (such as Paid or Rejected), is an end too',
  'When a note has no section, its "label" says who does it, or else a name in its "title"',
  'A note titled Start is the flow\'s first step, whatever its "label" says',
  'The engine starts every case at the first of "steps", so write it first there',
  'when a step that nothing leads to has a move to Start: that step is first, and you say so in your reply',
  'the person of the step it leads to does it, and it "takes" 0, rather than a person called Someone',
  'When the cards give no end at all, add one called Done, and a move to it with no "choice" from each step that has no way on',
  'Each move lists the cards of that step in its "cards"',
  'that you added it, and that a note titled End would name it',
  'reads a first step done by a person with no limit as that person bringing the case in, so it never waits for their hours',
  'When the cards say a case arrives by itself, such as an email, a call or an order, and someone then picks it up, the first step is the arrival instead',
  'It is the note titled Start when there is one, and otherwise a step of its own, with an id no card has, such as arrival, whose "cards" and "takesSaid" name the card that says so',
  'Add only what the cards say, apart from the end called Done and the arrival above',
])
  assert.ok(told.includes(says), `the builder is told: ${says}`);
assert.ok(!told.includes('or Skip when it has none'), 'and not that a wire with no words is Skip');
assert.ok(
  reading.includes(
    'a flow wire ("kind": "flow", goes next) is always a move from one step to the next, whatever its arrowheads',
  ) &&
    reading.includes('A hierarchy wire ("kind": "hierarchy", is part of) is never a move') &&
    reading.includes('draw "kind": "flow" between steps and "kind": "hierarchy" from a step to a part of it'),
  'she reads a wire’s kind as the builder does, and draws each when she puts a process on the board',
);
assert.ok(
  reading.includes('give each new step a "key" and join the steps by key in "connect" in the same reply'),
  'and gives each new step a key, so its wires are drawn in the same reply',
);
assert.ok(
  reading.includes('draft it as swim lanes (see CHARTS)') &&
    reading.includes(
      'list the steps in a "lanes" chart, a lane for each person, named for them as the board\'s sections are',
    ),
  'and drafts the process as lanes, a lane for each person, so each step lands in its person’s lane',
);
assert.ok(
  reading.includes("a dashed wire that is a step's only way on"),
  "she asks before the first build when a dashed wire is a step's only way on",
);

// where a case starts and ends, and who does a step
for (const says of [
  'A note\'s "label" is who does the step when it sits in no section',
  'A note titled Start is where a case begins, and one titled End, Finish or Done is a finish, whatever its label says',
  'put the name in the step\'s "label", and never give an end one',
  'Say in the sum-up where the process starts and where it ends, and when no card finishes it, ask what does',
])
  assert.ok(reading.includes(says), `she is told: ${says}`);

// a request that says the numbers stay as they are makes the builder pass over a card whose number was edited
assert.ok(
  reading.includes(
    "The builder keeps every part that the request doesn't name and no card has changed, so never tell it to keep or leave the times, the numbers or anything else as they are unless they asked for that",
  ),
  'she leaves it to the builder to keep what nobody changed',
);

// no other prototype, and no other board, is told any of it
const screens = ask({ ...base, boardJSON: '{"prototype":{"stack":"react"}}', prototype: true });
assert.ok(!screens.includes('PROCESS BOARD:'), 'a screens prototype is not told to read a process');
assert.strictEqual(
  screens,
  ask({ ...base, boardJSON: '{"prototype":{"stack":"react"}}', prototype: true, process: false }),
);
assert.ok(!ask({ ...base, prototype: false }).includes('PROCESS BOARD:'), 'nor is an ordinary board');
console.log('processReading: ok');

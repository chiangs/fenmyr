// What Myra is told on a process board: its cards are a process, read as people, steps, moves, decisions, rules and
// messages, summed up before the first build with a question about anything missing, and asked for as a request that
// names them and asks for no screen. A screens board and a board that is no prototype are told none of it.
import assert from 'node:assert';
import { ask } from '../src/host/prompts.ts';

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
  return prompt.slice(from, prompt.indexOf('\nGIT ON PROTOTYPES:', from));
};

const on = ask({ ...base, prototype: true, process: true });
const reading = section(on);
assert.ok(
  on.indexOf('BUILDING: on a prototype board') < on.indexOf('PROCESS BOARD:') &&
    on.indexOf('PROCESS BOARD:') < on.indexOf('GIT ON PROTOTYPES:'),
  'it follows what she is told about building, before git',
);

for (const says of [
  'the board JSON\'s "prototype" has "kind": "process"',
  'the builder writes only its flow',
  'A note, or a checklist item, is a step',
  "A section is one person's lane, its name the person or role",
  'A wire with an arrowhead is a move from one step to the next',
  'Its words are the condition',
  'a number such as "over £1,000" splits on an amount',
  'a word such as Approve or Reject is a decision',
  "The order a card's wires are checked in",
  'A dashed wire is a path taken only by choice',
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

// no other prototype, and no other board, is told any of it
const screens = ask({ ...base, boardJSON: '{"prototype":{"stack":"react"}}', prototype: true });
assert.ok(!screens.includes('PROCESS BOARD:'), 'a screens prototype is not told to read a process');
assert.strictEqual(
  screens,
  ask({ ...base, boardJSON: '{"prototype":{"stack":"react"}}', prototype: true, process: false }),
);
assert.ok(!ask({ ...base, prototype: false }).includes('PROCESS BOARD:'), 'nor is an ordinary board');
console.log('processReading: ok');

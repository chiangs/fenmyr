// What Myra is told on a process board: its cards are a process, read as people, steps, moves, decisions, rules and
// messages, summed up before the first build with a question about anything missing, and asked for as a request that
// names them and asks for no screen. A process with its spec put on the board as a doc card is told which card, that it is
// a snapshot of an earlier build and not the process, and that the other cards win when they disagree; one with no spec
// card is told nothing of it. A screens board and a board that is no prototype are told none of it.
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

// no other prototype, and no other board, is told any of it
const screens = ask({ ...base, boardJSON: '{"prototype":{"stack":"react"}}', prototype: true });
assert.ok(!screens.includes('PROCESS BOARD:'), 'a screens prototype is not told to read a process');
assert.strictEqual(
  screens,
  ask({ ...base, boardJSON: '{"prototype":{"stack":"react"}}', prototype: true, process: false }),
);
assert.ok(!ask({ ...base, prototype: false }).includes('PROCESS BOARD:'), 'nor is an ordinary board');
console.log('processReading: ok');

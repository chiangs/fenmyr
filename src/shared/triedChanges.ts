// The changes a person tried on a process prototype's preview and asks to put on the board, and what a build left of them.
// The preview's frame sends them (the kit's views/tryBoard.ts), the page reads them where they enter and asks Myra to change
// the cards they came from, and the build is sent the same list so the host can check its flow against it (src/host/
// processTries.ts). A build's event and record keep the ones it didn't make, to say so and to try again with them.

/** One change as the preview lists it. try: the kit's own description of it, which only the host reads (the kit's
 *  readTries); what, was: in the words the panel shows; cards: the ids of the cards and wires the parts it touches came
 *  from; withRule, rules: the person said to change the rule it goes against too, with the text and cards of each; draw: for
 *  a change that is a wire more or less, such as a step started sooner, the wires to draw and take off, with their cards. */
export type TriedChange = {
  try: unknown;
  what: string;
  was: string;
  cards: string[];
  withRule: boolean;
  rules?: { text: string; cards: string[] }[];
  draw?: string;
};

/** The most changes that go on the board at once, and the most their JSON may be, which the preview can't exceed. */
export const MAX_TRIED = 20;
export const MAX_TRIED_JSON = 20_000;
const LISTED = 10;

// not model.ts's, which sits in the cycle build.ts is in; this module is read by build.ts
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const texts = (x: unknown): string[] | null =>
  Array.isArray(x) && x.every(s => typeof s === 'string') ? x.map(String) : null;

function readRule(x: unknown): { text: string; cards: string[] } | null {
  const cards = isRecord(x) ? texts(x.cards) : null;
  return isRecord(x) && typeof x.text === 'string' && cards ? { text: x.text, cards } : null;
}

/** One change, or null when it isn't one: a `try` that is a record, its words, its cards and whether the rule goes too. */
function readTriedChange(x: unknown): TriedChange | null {
  if (!isRecord(x) || !isRecord(x.try) || typeof x.what !== 'string' || x.what === '') return null;
  const cards = texts(x.cards),
    rules = Array.isArray(x.rules) ? x.rules.map(readRule) : [];
  if (!cards || typeof x.withRule !== 'boolean' || rules.some(r => r === null)) return null;
  const read = rules.flatMap(r => r ?? []);
  return {
    try: x.try,
    what: x.what,
    was: typeof x.was === 'string' ? x.was : '',
    cards,
    withRule: x.withRule,
    ...(read.length ? { rules: read } : {}),
    ...(typeof x.draw === 'string' && x.draw !== '' ? { draw: x.draw } : {}),
  };
}

export type TriedRead = { kind: 'ok'; tries: TriedChange[] } | { kind: 'refused'; why: string };

/** The list a frame sent, read where it enters. Refused as a whole, with why in words for the preview's log, when it isn't
 *  a list of changes, lists none, lists more than `MAX_TRIED` or is longer than `MAX_TRIED_JSON`: half of what a person
 *  tried put on the board would read as all of it. */
export function readTriedChanges(x: unknown): TriedRead {
  if (!Array.isArray(x) || x.length === 0)
    return { kind: 'refused', why: 'The preview sent no changes to put on the board.' };
  if (x.length > MAX_TRIED)
    return {
      kind: 'refused',
      why: `More than ${MAX_TRIED} changes can’t be put on the board at once, so it is as it was.`,
    };
  if (JSON.stringify(x).length > MAX_TRIED_JSON)
    return { kind: 'refused', why: 'Those changes are too long to put on the board, so it is as it was.' };
  const tries = x.map(readTriedChange);
  return tries.every(t => t !== null)
    ? { kind: 'ok', tries: tries.flatMap(t => t ?? []) }
    : { kind: 'refused', why: 'The preview sent changes Fenmyr couldn’t read, so the board is as it was.' };
}

/** The changes a build's event or record lists as not made, a bad one dropping alone. */
export const readMissed = (x: unknown): TriedChange[] =>
  (Array.isArray(x) ? x : []).slice(0, MAX_TRIED).flatMap(t => readTriedChange(t) ?? []);

/** The ids of the cards and wires the changes came from, and the rules they go against, each once, in the order met. */
export const triedCards = (tries: readonly TriedChange[]): string[] => [
  ...new Set(tries.flatMap(t => [...t.cards, ...(t.rules ?? []).flatMap(r => r.cards)])),
];

const listed = (words: readonly string[]) => {
  const more = words.length - LISTED;
  return (more > 0 ? [...words.slice(0, LISTED), `and ${more} more`] : [...words]).join(', ');
};

const ruleWords = (t: TriedChange) =>
  t.withRule
    ? ` The rule goes too: ${(t.rules ?? []).map(r => `“${r.text}” (cards ${r.cards.join(', ') || 'none'})`).join('; ') || 'the one it goes against'}.`
    : '';

const FROM =
  'Change the cards and wires each one came from, in their own words, so the board says what was tried, and nothing else.';
const HOW =
  'A wire’s words are set with "wires": [{"a": "card id", "b": "card id", "label": "the new words"}], naming the two cards the wire joins, and a card’s words with "edit". Then set "build" with a request that names each change in the process’s own words, so the flow is built to match the board.';
// said only when a change is a wire more or less: how a wire goes on and comes off, and that a card's going waits for a yes
const WIRES =
  'A wire is drawn with "connect": [{"a": "card id", "b": "card id", "kind": "flow"}] and taken off with "disconnect": [["card id it starts at", "card id it ends at"]], which leaves both cards. The changes are in the order they were tried, each on the process the ones before it made, so draw what is left of all of them, and leave alone a wire already as it should be. Name in the build request what each one does, and which step waits for which.';

/** The question that puts the changes on the board. shown: the person's own line in the chat; sent: that with what Myra
 *  needs to do it, which the chat doesn't show. */
export function triedQuestion(tries: readonly TriedChange[]): { shown: string; sent: string } {
  const shown = `Put these on the board: ${tries.map(t => t.what).join('; ')}`;
  const each = tries.map(
    (t, i) =>
      `${i + 1}. ${t.what}${t.was ? ` (${t.was})` : ''}. From the cards: ${t.cards.join(', ') || 'none'}.${ruleWords(t)}${t.draw ? ` ${t.draw}` : ''}`,
  );
  const wires = tries.some(t => t.draw) ? `\n${WIRES}` : '';
  return {
    shown,
    sent: `${shown}\n\nThey tried these on the process in its preview and they work. ${FROM}\n${each.join('\n')}\n${HOW}${wires}`,
  };
}

/** What a build says of the changes it didn't make: "I didn't make 1 of the changes you tried: Skip Manager approves". */
export const missedWords = (missed: readonly TriedChange[]) =>
  `I didn’t make ${missed.length} of the changes you tried: ${listed(missed.map(t => t.what))}`;

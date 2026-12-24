// The tour's step tables and the rules worked out without the page: which steps show for each context and layout, what
// the counter says, where Back and Continue go, the try-its' gates, and the words: no retired phrase, every key a real
// one, the toolbar's groups by number and name, and under 220 words in all, about a minute of reading. The prototype boards' tours, for screens and
// for a process: their steps, the columns they open, Myra's line for what she lacks, and under 170 words, about half a minute.
import assert from 'node:assert';
import { counterOf, nextShown, placeCard, shownSteps, type TourContext, textOf } from '../src/web/app/tourPlan.ts';
import { TOUR } from '../src/web/app/tourSteps.ts';
import { SHORTCUTS } from '../src/web/input/keymap.ts';
import { PROCESS_TOUR, PROTO_TOUR, protoTourFor } from '../src/web/proto/tourSteps.ts';
import { TOOLBAR } from '../src/web/ui/toolbarTable.ts';
import { RULES } from './support/retiredRules.ts';

const ids = (shown: number[]) => shown.map(i => TOUR[i]?.id);
const CONTEXTS: TourContext[] = [null, 'thinkingOff', 'noClaude'].flatMap(lacks =>
  [false, true].map(proto => ({
    lacks: lacks === 'thinkingOff' || lacks === 'noClaude' ? lacks : null,
    proto,
    controls: proto,
  })),
);
const ALL = ['tools', 'connect', 'capture', 'boards', 'myra', 'settings'];
const everything = () => true;
// the layout's selectors that find something seen; anything else finds nothing
const only = (seen: string[]) => (sel: string) => seen.includes(sel);
const stepOf = (id: string) => {
  const st = TOUR.find(s => s.id === id);
  if (!st) throw new Error(`no ${id} step`);
  return st;
};
const sel = (id: string) => stepOf(id).el ?? '';
const counts = (o: Partial<{ cards: number; wires: number; tray: number; chat: boolean }>) => ({
  cards: 0,
  wires: 0,
  tray: 0,
  chat: false,
  ...o,
});
const ON: TourContext = { lacks: null, proto: false, controls: false },
  OFF: TourContext = { lacks: 'thinkingOff', proto: false, controls: false },
  NO_CLAUDE: TourContext = { lacks: 'noClaude', proto: false, controls: false };

assert.deepStrictEqual(
  TOUR.map(s => s.id),
  ALL,
  'the six steps, by id',
);

for (const c of CONTEXTS) {
  const shown = shownSteps(TOUR, c, everything);
  const want = c.proto ? ALL.filter(id => id !== 'myra') : ALL;
  assert.deepStrictEqual(ids(shown), want, `with everything seen, ${JSON.stringify(c)}`);
  assert.strictEqual(counterOf(shown, shown[0] ?? -1), `1 of ${want.length}`, 'the counter counts what shows');
}

// the agreed words, as the owner agreed them on 3 December
assert.strictEqual(
  textOf(stepOf('myra'), ON),
  "And that's me! Press M or click me to chat. Ask me to sort notes, plan a project or build screens. Type / to see what else I can do.",
);
assert.strictEqual(
  textOf(stepOf('myra'), OFF),
  "And that's me! Without thinking I can tidy notes, set timers, find things and add templates. Type / to see how. Turn on my thinking in Settings → Myra and I can plan and build too.",
);
// thinking on but Claude Code not found: she doesn't send people to a switch that is already on
assert.strictEqual(
  textOf(stepOf('myra'), NO_CLAUDE),
  "And that's me! I can't find Claude Code yet, so for now I can tidy notes, set timers, find things and add templates. Type / to see how. Connect it in Settings → Connections and I can plan and build too.",
);
// when she can't think, for either reason, she says building waits for it, and promises nothing else that needs it
for (const c of [OFF, NO_CLAUDE])
  for (const st of TOUR) {
    const words = `${textOf(st, c)} ${st.try?.text ?? ''}`.replace('I can plan and build too', '');
    assert.doesNotMatch(words, /\bbuild|landing page|plan a/i, `${st.id} when ${c.lacks}: "${words}"`);
  }

// Unsorted out of sight: the capture step is a centred card, not skipped
{
  const st = stepOf('capture');
  assert.strictEqual(st.el, '#tray');
  assert.strictEqual(st.fallback, null);
  const shown = shownSteps(TOUR, ON, only(['#tools', sel('connect'), '#side .box', '#mPill', '#gearBtn']));
  assert.deepStrictEqual(ids(shown), ALL, 'Unsorted hidden still shows the capture step');
}

// the connect step rings the newest card's dot, else any card, and is skipped with no card in sight
{
  const st = stepOf('connect');
  assert.ok(st.el?.includes('.knob') && st.fallback === '#cards .card');
  const noDot = shownSteps(TOUR, ON, only(['#tools', '#cards .card', '#tray', '#side .box', '#mPill', '#gearBtn']));
  assert.deepStrictEqual(ids(noDot), ALL, 'a card with its dot unseen still shows the step');
  const none = shownSteps(TOUR, ON, only(['#tools', '#tray', '#side .box', '#mPill', '#gearBtn']));
  assert.deepStrictEqual(
    ids(none),
    ALL.filter(id => id !== 'connect'),
  );
  assert.strictEqual(counterOf(none, TOUR.length - 1), '5 of 5');
}

// every panel hidden (Ctrl+\) and no card in sight: only the centred capture step is left
{
  const shown = shownSteps(TOUR, ON, only([]));
  assert.deepStrictEqual(ids(shown), ['capture']);
  assert.strictEqual(counterOf(shown, shown[0] ?? -1), '1 of 1');
}

// Back and Continue go to the steps that show, and stop at the ends
{
  const shown = [0, 2, 3, 5];
  assert.strictEqual(nextShown(shown, -1, 1), 0, 'the tour starts on the first that shows');
  assert.strictEqual(nextShown(shown, 0, 1), 2, 'Continue skips a step that does not show');
  assert.strictEqual(nextShown(shown, 3, -1), 2, 'Back goes to the one before');
  assert.strictEqual(nextShown(shown, 2, -1), 0, 'and over a skipped one');
  assert.strictEqual(nextShown(shown, 0, -1), undefined, 'nothing before the first');
  assert.strictEqual(nextShown(shown, 5, 1), undefined, 'and nothing after the last, which ends the tour');
}

// the try-its: each is done by what it asks for, and connect waits for two cards
{
  const t = (id: string) => {
    const x = stepOf(id).try;
    if (!x) throw new Error(`${id} has no try-it`);
    return x;
  };
  assert.ok(t('tools').done(counts({ cards: 3 }), counts({ cards: 4 })));
  const wire = t('connect');
  assert.strictEqual(wire.ready?.(counts({ cards: 1 }), ON), false, 'one card: no try-it');
  assert.strictEqual(wire.ready?.(counts({ cards: 2 }), ON), true, 'two cards: the try-it shows');
  assert.ok(wire.done(counts({ cards: 2 }), counts({ cards: 2, wires: 1 })));
  assert.ok(!wire.done(counts({ cards: 2 }), counts({ cards: 3 })));
  assert.ok(t('capture').done(counts({ tray: 5 }), counts({ tray: 6 })));
  assert.ok(t('myra').done(counts({}), counts({ chat: true })), 'the chat opening');
  assert.ok(!t('myra').done(counts({ chat: true }), counts({ chat: true })), 'not a chat already open');
  assert.strictEqual(stepOf('boards').try, undefined);
  assert.strictEqual(stepOf('settings').try, undefined);
}

// the words: every text and try-it, in each context it reads differently in
const lines = [...TOUR, ...PROTO_TOUR, ...PROCESS_TOUR].flatMap(st =>
  [...new Set(CONTEXTS.map(c => textOf(st, c)))].concat(st.try?.text ?? [], st.folded ?? []),
);

for (const line of lines)
  for (const rule of RULES)
    assert.strictEqual([...line.matchAll(rule.pattern)].length, 0, `"${line}" uses a retired phrase: ${rule.say}`);

// the tools step counts the toolbar's groups and names them in the table's order
{
  const GROUPS: Record<string, string> = { write: 'writing', structure: 'structure', media: 'media', draw: 'drawing' };
  const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
  const groups = [...new Set(TOOLBAR.tools.map(t => t.group))].map(g => GROUPS[g] ?? `the new group “${g}”`);
  const said = `in ${COUNTS[groups.length]} groups: ${groups.slice(0, -1).join(', ')} and ${groups.at(-1)}.`;
  const text = stepOf('tools').text;
  assert.ok(typeof text === 'string' && text.includes(said), `the tools step says the tools are ${said}`);
}

// a key in the words is a Mac-symbol chord (⌘K, which osWords.ts spells Ctrl+K on Linux) or a letter after "press"
const KEYS = new Set([...TOOLBAR.tools.flatMap(t => (t.key ? [t.key] : [])), ...SHORTCUTS.map(s => s.keys)]);
const keysIn = (line: string) => [
  ...[...line.matchAll(/[⌃⌥⇧⌘]+[^\s,.]+/g)].map(m => m[0]),
  ...[...line.matchAll(/\bpress ([A-Z])\b/gi)].map(m => m[1] ?? ''),
];
const named = lines.flatMap(keysIn);
assert.deepStrictEqual([...new Set(named)].sort(), ['M', '⌘K'], 'the keys the words name');
for (const k of named) assert.ok(KEYS.has(k), `${k} is a key in the toolbar or the keymap`);

// about a minute of reading: the longer of each step's texts, and its try-it
const words = (s: string) => s.split(/\s+/).filter(w => /\w/.test(w)).length;
const total = TOUR.reduce(
  (n, st) => n + Math.max(...CONTEXTS.map(c => words(textOf(st, c)))) + words(st.try?.text ?? ''),
  0,
);
assert.ok(total < 220, `the tour has ${total} words; keep it under 220`);

// the card goes on the preferred side when it fits, else the roomiest side that does, else a far corner
{
  const card = { w: 320, h: 200 },
    win = { w: 1440, h: 900 };
  const clear = (p: { x: number; y: number }, r: { left: number; top: number; width: number; height: number }) =>
    p.x + card.w <= r.left || p.x >= r.left + r.width || p.y + card.h <= r.top || p.y >= r.top + r.height;
  const right = { left: 1166, top: 267, width: 248, height: 355 };
  assert.deepStrictEqual(
    placeCard(right, card, win, 'left'),
    { x: 1166 - 18 - 320, y: 267 + 150 - 100 },
    'left of a panel on the right',
  );
  const left = { left: 6, top: 249, width: 248, height: 166 };
  const p = placeCard(left, card, win, 'left');
  assert.strictEqual(p.x, 6 + 248 + 18, 'no room on the left, so on the right');
  assert.ok(clear(p, left));
  const pill = { left: 612, top: 824, width: 216, height: 66 };
  assert.strictEqual(placeCard(pill, card, win, 'top').y, 824 - 18 - 200, 'above the pill');
  const huge = { left: 10, top: 10, width: 1420, height: 880 };
  assert.deepStrictEqual(placeCard(huge, card, win, 'left'), { x: 16, y: 16 }, 'no side fits: a corner');
  const narrow = { w: 640, h: 800 },
    mid = { left: 200, top: 300, width: 240, height: 200 };
  const q = placeCard(mid, card, narrow, 'left');
  assert.ok(q.x >= 16 && q.x + card.w <= 640 - 16 && q.y >= 16 && q.y + card.h <= 800 - 16, 'inside a narrow window');
  assert.ok(clear(q, mid), 'and clear of the ring');
  assert.deepStrictEqual(placeCard(null, card, win), { x: 560, y: 350 }, 'no target: centred');
}

// the prototype board's tour: five steps, the board and the code open their folded column, and Myra's chat line says
// what she lacks and where to put it right
assert.deepStrictEqual(
  PROTO_TOUR.map(s => [s.id, s.column ?? null]),
  [
    ['board', 'canvas'],
    ['chat', null],
    ['preview', null],
    ['code', 'code'],
    ['git', null],
  ],
);
const PROTO: TourContext = { lacks: null, proto: true, controls: true },
  chatStep = PROTO_TOUR.find(s => s.id === 'chat');
if (!chatStep) throw new Error('no chat step');
const ASKED =
  'Ask for one thing at a time, like “build the sign-in screen from my wireframe”. The strip above shows what I’ll read. My note on the board says what I see and what I don’t.';
assert.strictEqual(textOf(chatStep, PROTO), ASKED);
assert.strictEqual(
  textOf(chatStep, { ...PROTO, lacks: 'thinkingOff' }),
  `${ASKED} My thinking is off, so turn it on in Settings → Myra before you ask.`,
);
assert.strictEqual(
  textOf(chatStep, { ...PROTO, lacks: 'noClaude' }),
  `${ASKED} I can’t find Claude Code yet, so connect it in Settings → Connections before you ask.`,
);
// every step shows in every context: none depends on her thinking
for (const c of CONTEXTS)
  assert.deepStrictEqual(
    shownSteps(PROTO_TOUR, c, everything),
    [0, 1, 2, 3, 4],
    `all five show for ${JSON.stringify(c)}`,
  );
// what she lacks is left out of the count: it is said only until it is put right
const totalOf = (tour: typeof PROTO_TOUR) => tour.reduce((n, st) => n + words(textOf(st, PROTO)), 0);
const protoTotal = totalOf(PROTO_TOUR),
  processTotal = totalOf(PROCESS_TOUR);
assert.ok(protoTotal < 170, `the screens tour has ${protoTotal} words; keep it under 170`);
assert.ok(processTotal < 170, `the process tour has ${processTotal} words; keep it under 170`);

// a process board's tour: six steps, none of them on the code or on Point, which a process board has no use for or lacks
assert.strictEqual(protoTourFor('process'), PROCESS_TOUR);
assert.strictEqual(protoTourFor(undefined), PROTO_TOUR);
assert.deepStrictEqual(
  PROCESS_TOUR.map(s => [s.id, s.column ?? null]),
  [
    ['process-board', 'canvas'],
    ['process-chat', null],
    ['process-preview', null],
    ['process-try', null],
    ['process-bar', null],
    ['process-git', null],
  ],
);
for (const c of CONTEXTS) {
  assert.strictEqual(shownSteps(PROCESS_TOUR, c, everything).length, 6, `all six show for ${JSON.stringify(c)}`);
  for (const st of PROCESS_TOUR) assert.doesNotMatch(textOf(st, c), /\bPoint\b|\bfiles?\b/, `${st.id}`);
}
const processChat = PROCESS_TOUR.find(s => s.id === 'process-chat');
if (!processChat) throw new Error('no process-chat step');
const START =
  'Start with the main path and one decision, then ask me to build it. The strip above shows what I’ll read.';
assert.strictEqual(textOf(processChat, PROTO), START);
assert.ok(textOf(processChat, { ...PROTO, lacks: 'thinkingOff' }).startsWith(`${START} My thinking is off`));
assert.ok(textOf(processChat, { ...PROTO, lacks: 'noClaude' }).startsWith(`${START} I can’t find Claude Code yet`));

// only the newest build has Undo this build, so neither git card promises it for each
for (const st of [PROTO_TOUR.at(-1), PROCESS_TOUR.at(-1)]) {
  const said = st ? textOf(st, PROTO) : '';
  assert.ok(said.includes('Undo this build') && !said.includes('each build'), said);
}

// tests/support/tour.ts looks a step up by its id alone
const everyId = [...TOUR, ...PROTO_TOUR, ...PROCESS_TOUR].map(s => s.id);
assert.strictEqual(new Set(everyId).size, everyId.length, 'no two steps share an id');

console.log(`TOUR STEPS OK: ${total} words, the screens tour ${protoTotal}, the process tour ${processTotal}`);

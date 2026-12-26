// /learn's chapters as data, with no app: their words and ids are their own, each card and chapter is short enough to read,
// they use the app's names for a card's parts, and /learn's words find the right one.
import assert from 'node:assert';
import {
  type Chapter,
  chapterAfter,
  chapterNamed,
  shownSteps,
  type TourContext,
  textOf,
} from '../src/web/app/tourPlan.ts';
import { TOUR } from '../src/web/app/tourSteps.ts';
import { PROCESS_CHAPTERS } from '../src/web/proto/learnProcess.ts';
import { SCREENS_CHAPTERS } from '../src/web/proto/learnScreens.ts';
import { checks } from './support/checks.ts';
import { RULES } from './support/retiredRules.ts';

const c = checks();
const CARD = 40,
  CHAPTER = 180;
// what she lacks is said only until it is put right, so it is left out of the counts
const READY: TourContext = { lacks: null, proto: true, controls: true };
const count = (text: string) => text.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
const everything = () => true;

for (const [kind, chapters] of [
  ['screens', SCREENS_CHAPTERS],
  ['process', PROCESS_CHAPTERS],
] as const) {
  await c.check(`${kind}: Look around is first, and words and names are each used once`, () => {
    assert.strictEqual(chapters[0]?.word, 'look');
    for (const key of ['word', 'name'] as const)
      assert.strictEqual(new Set(chapters.map(ch => ch[key].toLowerCase())).size, chapters.length, key);
    for (const ch of chapters) assert.match(ch.word, /^[a-z]+$/, 'a word is one word, typed as it is listed');
  });
  for (const ch of chapters)
    await c.check(`${kind}, ${ch.name}: short enough, and in the app's names`, () => {
      const said = ch.steps.map(st => ({ id: st.id, text: textOf(st, READY) }));
      for (const { id, text } of said) {
        assert.ok(count(text) <= CARD, `${id} has ${count(text)} words, at most ${CARD}`);
        assert.ok(!/[—–]/.test(text), `${id} has no long dash`);
        for (const rule of RULES)
          assert.strictEqual([...text.matchAll(rule.pattern)].length, 0, `${id} uses a retired phrase (${rule.id})`);
      }
      const total = said.reduce((n, s) => n + count(s.text), 0);
      assert.ok(total <= CHAPTER, `${total} words, at most ${CHAPTER}`);
    });
}

await c.check('no two steps share an id, in the core tour or any chapter', () => {
  const all = [...TOUR, ...[...SCREENS_CHAPTERS, ...PROCESS_CHAPTERS].flatMap(ch => ch.steps)].map(s => s.id);
  assert.strictEqual(new Set(all).size, all.length);
});

const made = (word: string, name: string): Chapter => ({ word, name, steps: [] });
const first = made('look', 'Look around'),
  // named by another's word, which the word wins
  second = made('board', 'Asking'),
  third = made('asking', 'After a build'),
  // typed with a straight apostrophe
  fourth = made('views', 'Myra’s views'),
  three = [first, second, third],
  four = [...three, fourth];

await c.check('/learn’s words find a chapter by its word first, then its name, in any case', () => {
  for (const [asked, want] of [
    ['board', second],
    [' Look ', first],
    ['ASKING', third],
    ['after A build', third],
    ['zzz', undefined],
    ['', undefined],
    ["myra's views", fourth],
  ] as const)
    assert.strictEqual(chapterNamed(four, asked), want, `/learn ${asked}`);
});

await c.check('a prototype that can have no controls is not told where they are listed', () => {
  const values = (controls: boolean) =>
    SCREENS_CHAPTERS.flatMap(ch => ch.steps).filter(st => textOf(st, { ...READY, controls }).includes('Values')).length;
  assert.deepStrictEqual([values(true), values(false)], [2, 0]);
});

await c.check('a chapter goes on to the one after it, and the last to none', () => {
  assert.deepStrictEqual(
    three.map(ch => chapterAfter(three, ch)),
    [second, third, undefined],
  );
});

await c.check('a step about controls is left out where a preview has none', () => {
  const steps = [
    { id: 'a', el: 'x', text: '' },
    { id: 'b', el: 'x', text: '', when: (ctx: TourContext) => ctx.controls },
  ];
  assert.deepStrictEqual(shownSteps(steps, READY, everything), [0, 1]);
  assert.deepStrictEqual(shownSteps(steps, { ...READY, controls: false }, everything), [0]);
});
c.done();

// The tour's step table and the rules worked out without the page: which steps show for each context and layout, what
// the counter says, where Back and Continue go, and the Unsorted try-it's ready gate.
import assert from 'node:assert';
import { counterOf, nextShown, shownSteps, type TourContext } from '../src/web/app/tourPlan.ts';
import { TOUR } from '../src/web/app/tourSteps.ts';

const ids = (shown: number[]) => shown.map(i => TOUR[i]?.id);
const CONTEXTS: TourContext[] = [
  { canThink: true, proto: false },
  { canThink: false, proto: false },
  { canThink: true, proto: true },
  { canThink: false, proto: true },
];
const ALL = ['tools', 'templates', 'capture', 'unsorted', 'boards', 'wireframe', 'myra', 'settings'];
const everything = () => true;
// the layout's selectors that find something seen; anything else finds nothing
const only = (seen: string[]) => (sel: string) => seen.includes(sel);
const stepOf = (id: string) => {
  const st = TOUR.find(s => s.id === id);
  if (!st) throw new Error(`no ${id} step`);
  return st;
};
const tpl = stepOf('templates'),
  frame = stepOf('wireframe');
const own = (st: typeof tpl) => st.el ?? '';
const tucked = (st: typeof tpl) => st.fallback ?? '';

assert.deepStrictEqual(
  TOUR.map(s => s.id),
  ALL,
  'the steps, by id',
);
assert.strictEqual(new Set(TOUR.map(s => s.id)).size, TOUR.length, 'every id is its own');

for (const c of CONTEXTS) {
  const shown = shownSteps(TOUR, c, everything);
  const want = c.proto ? ALL.filter(id => id !== 'myra') : ALL;
  assert.deepStrictEqual(ids(shown), want, `with everything seen, ${JSON.stringify(c)}`);
  assert.strictEqual(counterOf(shown, shown[0] ?? -1), `1 of ${want.length}`, 'the counter counts what shows');
}

// Templates and Wireframe switched off: neither their buttons nor ··· for them is seen
{
  const seen = ['#tools', '#tray', '#side .box', '#mPill', '#gearBtn'];
  const shown = shownSteps(TOUR, CONTEXTS[0] ?? { canThink: true, proto: false }, only(seen));
  assert.deepStrictEqual(ids(shown), ['tools', 'capture', 'unsorted', 'boards', 'myra', 'settings']);
  assert.strictEqual(
    counterOf(
      shown,
      TOUR.findIndex(s => s.id === 'capture'),
    ),
    '2 of 6',
  );
  assert.strictEqual(counterOf(shown, TOUR.length - 1), '6 of 6');
}

// both tucked into ···: each step still shows, and rings ··· through its fallback
{
  const seen = ['#tools', '#tray', '#side .box', '#gearBtn', tucked(tpl), tucked(frame)];
  const shown = shownSteps(TOUR, { canThink: true, proto: true }, only(seen));
  assert.deepStrictEqual(ids(shown), ['tools', 'templates', 'capture', 'unsorted', 'boards', 'wireframe', 'settings']);
  assert.ok(tucked(tpl).includes('#tbMore') && tucked(frame).includes('#tbMore'), 'both fall back to ···');
  assert.ok(tucked(tpl).includes('tb-over') && tucked(frame).includes('tb-over'), 'only when the tool is tucked');
  assert.ok(own(tpl).includes(':not(.tb-over)') && own(frame).includes(':not(.tb-over)'));
}

// every panel hidden (Ctrl+\): only the centred capture step is left
{
  const shown = shownSteps(TOUR, { canThink: true, proto: false }, only([]));
  assert.deepStrictEqual(ids(shown), ['capture']);
  assert.strictEqual(counterOf(shown, shown[0] ?? -1), '1 of 1');
}

// Back and Continue go to the steps that show, and stop at the ends
{
  const shown = [0, 2, 3, 7];
  assert.strictEqual(nextShown(shown, -1, 1), 0, 'the tour starts on the first that shows');
  assert.strictEqual(nextShown(shown, 0, 1), 2, 'Continue skips a step that does not show');
  assert.strictEqual(nextShown(shown, 3, -1), 2, 'Back goes to the one before');
  assert.strictEqual(nextShown(shown, 2, -1), 0, 'and over a skipped one');
  assert.strictEqual(nextShown(shown, 0, -1), undefined, 'nothing before the first');
  assert.strictEqual(nextShown(shown, 7, 1), undefined, 'and nothing after the last, which ends the tour');
}

// the Unsorted try-it waits for an idea that shows there
{
  const tray = stepOf('unsorted').try;
  assert.ok(tray?.ready, 'the Unsorted try-it has a ready gate');
  const c = { canThink: true, proto: false };
  assert.strictEqual(tray.ready({ cards: 3, tray: 0, screens: 0, trayShown: 0 }, c), false, 'empty');
  assert.strictEqual(tray.ready({ cards: 3, tray: 5, screens: 0, trayShown: 0 }, c), false, 'minimised');
  assert.strictEqual(tray.ready({ cards: 3, tray: 5, screens: 0, trayShown: 5 }, c), true, 'ideas in sight');
  assert.ok(
    tray.done({ cards: 3, tray: 5, screens: 0, trayShown: 5 }, { cards: 4, tray: 4, screens: 0, trayShown: 4 }),
  );
}

console.log('TOUR STEPS OK');

// The tour's step table and the rules worked out without the page: which steps show for each context and layout, what
// the counter says, where Back and Continue go, and the Unsorted try-it's ready gate.
import assert from 'node:assert';
import { counterOf, nextShown, placeCard, shownSteps, type TourContext, textOf } from '../src/web/app/tourPlan.ts';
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

// without thinking, no step promises building
for (const c of CONTEXTS.filter(x => !x.canThink))
  for (const st of TOUR) {
    const words = `${textOf(st, c)} ${st.try?.text ?? ''}`;
    assert.doesNotMatch(words, /\bbuild|landing page/i, `${st.id} without thinking: "${words}"`);
  }
assert.match(
  textOf(stepOf('myra'), { canThink: true, proto: false }),
  /build/,
  'with thinking, Myra still says she builds',
);
assert.strictEqual(
  textOf(stepOf('myra'), { canThink: false, proto: false }),
  "And that's me! Without my thinking I can still tidy notes, set timers, find things and add templates. Type / in my chat to see how.",
);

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

console.log('TOUR STEPS OK');

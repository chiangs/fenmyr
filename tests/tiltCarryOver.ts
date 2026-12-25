// The two answers of the tilt switch as they load from what an older version saved: Loose, tilted cards stays the answer for
// the themes that tilt cards, and Clear and Lantern tilt theirs only where it was on and Straight cards was off. It holds
// on a second load, once Straight cards is gone from what is saved. No window: localStorage is a stand-in.
import assert from 'node:assert';
import { initSettings, keepSettings, settings } from '../src/web/settings/settings.ts';
import { checks } from './support/checks.ts';

const KEY = 'fenmyr:settings';
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
});

// what loads from `saved`, and what loads again once that has been saved back
function loads(saved: Record<string, unknown> | null) {
  store.clear();
  if (saved) store.set(KEY, JSON.stringify(saved));
  initSettings('linux');
  const first = [settings.tilt, settings.tiltClear];
  keepSettings();
  const kept: unknown = JSON.parse(store.get(KEY) ?? '{}');
  initSettings('linux');
  return { first, second: [settings.tilt, settings.tiltClear], kept };
}

const c = checks();

for (const [tilt, straightCards, tiltClear] of [
  [true, true, false],
  [true, false, true],
  [false, true, false],
  [false, false, false],
] as const)
  await c.check(`tilt ${tilt} with Straight cards ${straightCards}`, () => {
    const got = loads({ tilt, straightCards });
    assert.deepStrictEqual(got.first, [tilt, tiltClear], '[tilt, tiltClear] on the first load');
    assert.deepStrictEqual(got.second, [tilt, tiltClear], 'and on the second');
    assert(
      typeof got.kept === 'object' && got.kept !== null && !('straightCards' in got.kept),
      'straightCards is gone',
    );
  });

await c.check('nothing saved', () => {
  const got = loads(null);
  assert.deepStrictEqual(got.first, [true, false]);
  assert.deepStrictEqual(got.second, [true, false]);
});

await c.check('a saved answer for Clear and Lantern is kept, whatever an old Straight cards says', () => {
  assert.deepStrictEqual(loads({ tilt: false, tiltClear: true, straightCards: true }).second, [false, true]);
  assert.deepStrictEqual(loads({ tilt: true, tiltClear: false, straightCards: false }).second, [true, false]);
});

c.done();
console.log('TILT CARRY OVER OK');

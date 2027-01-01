// How Myra's settings load from what an older version saved, where Show her character was a switch of its own: someone
// with her hidden opens on Hidden, whatever level was saved beside it, and stays there on a second load. The other
// levels are kept, and neither old key is saved again. No window: localStorage is a stand-in.
import assert from 'node:assert';
import { keepSettings, loadSettings, settings } from '../src/web/settings/settings.ts';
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
function loads(saved: Record<string, unknown>) {
  store.clear();
  store.set(KEY, JSON.stringify(saved));
  loadSettings('linux');
  const first = settings.myraCalm;
  keepSettings();
  const kept: unknown = JSON.parse(store.get(KEY) ?? '{}');
  loadSettings('linux');
  return { first, second: settings.myraCalm, kept };
}

const c = checks();

for (const myraCalm of ['lively', 'calm', 'calmest', undefined])
  await c.check(`hidden with ${myraCalm ?? 'no level'} saved opens on Hidden`, () => {
    const got = loads({ myraChar: false, myraCalm });
    assert.strictEqual(got.first, 'hidden', 'on the first load');
    assert.strictEqual(got.second, 'hidden', 'and on the second');
  });

for (const myraCalm of ['lively', 'calm', 'calmest'])
  await c.check(`shown and ${myraCalm} stays ${myraCalm}`, () => {
    const got = loads({ myraChar: true, myraCalm });
    assert.deepStrictEqual([got.first, got.second], [myraCalm, myraCalm]);
  });

await c.check('a level that is not one of the four loads as Lively', () => {
  assert.strictEqual(loads({ myraCalm: 'sleepy' }).first, 'lively');
});

await c.check('neither old key is saved again', () => {
  const { kept } = loads({ myraChar: false, chatMax: '20' });
  assert(typeof kept === 'object' && kept !== null);
  assert(!('myraChar' in kept), 'myraChar is gone');
  assert(!('chatMax' in kept), 'chatMax is gone');
});

c.done();
console.log('MYRA CARRY OVER OK');

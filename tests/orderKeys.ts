// The keys that say where an item stands in a list: always one between two others, a list's keys sorted in its order
// after any change, and only the items that moved, came or had no key given new ones. Plain Node.
import assert from 'node:assert';
import { isKey, keyBetween, rekey } from '../src/shared/orderKeys.ts';
import { checks } from './support/checks.ts';

const c = checks();
const sorted = (keys: readonly string[]) => keys.every((k, i) => i === 0 || (keys[i - 1] ?? '') < k);

await c.check('there is always a key between two others, and before and after any', () => {
  let lo = keyBetween(null, null),
    hi = keyBetween(lo, null);
  for (let i = 0; i < 2000; i++) {
    const mid = keyBetween(lo, hi);
    assert(lo < mid && mid < hi && isKey(mid), `${lo} < ${mid} < ${hi}`);
    if (i % 2) lo = mid;
    else hi = mid;
  }
  let first = lo;
  for (let i = 0; i < 500; i++) {
    const before = keyBetween(null, first);
    assert(before < first && isKey(before));
    first = before;
  }
  let last = hi;
  for (let i = 0; i < 500; i++) {
    const after = keyBetween(last, null);
    assert(after > last && isKey(after));
    last = after;
  }
  assert.throws(() => keyBetween('b', 'a'));
  // and between any two keys at all, however they came to be
  const D = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  const any = () => {
    const n = 1 + Math.floor(Math.random() * 4);
    let k = '';
    for (let i = 0; i < n - 1; i++) k += D.charAt(Math.floor(Math.random() * 62));
    return k + D.charAt(1 + Math.floor(Math.random() * 61));
  };
  for (let i = 0; i < 20000; i++) {
    const [x, y] = [any(), any()].sort();
    if (x === undefined || y === undefined || x === y) continue;
    const m = keyBetween(x, y);
    assert(x < m && m < y && isKey(m), `${x} < ${m} < ${y}`);
  }
});

await c.check('keys stay short when items are added one after another', () => {
  let k = keyBetween(null, null);
  for (let i = 0; i < 1000; i++) k = keyBetween(k, null);
  assert(k.length <= 20, `${k.length} characters after 1000`);
});

await c.check('a list worked on at random keeps its keys in order, and a change rekeys one item at most', () => {
  type Item = { id: number; key?: string };
  let items: Item[] = [],
    next = 0;
  const random = (n: number) => Math.floor(Math.random() * n);
  for (let step = 0; step < 3000; step++) {
    const before = new Map(items.map(i => [i.id, i.key]));
    const roll = random(4);
    let touched: number | null = null;
    if (roll === 0 || items.length < 3) {
      touched = next++;
      items.splice(random(items.length + 1), 0, { id: touched });
    } else if (roll === 1) items.splice(random(items.length), 1);
    else {
      const [one] = items.splice(random(items.length), 1);
      assert(one);
      touched = one.id;
      items.splice(random(items.length + 1), 0, one);
    }
    const keys = rekey(items.map(i => i.key));
    items = items.map((item, i) => ({ ...item, key: keys[i] }));
    assert(sorted(keys), `in order at step ${step}`);
    const changed = items.filter(i => before.get(i.id) !== undefined && before.get(i.id) !== i.key).map(i => i.id);
    // moving one of two neighbours past the other is the same as moving the other, so either may be the one rekeyed
    const moved = roll === 0 || items.length < 3 ? changed.every(id => id === touched) : changed.length <= 1;
    assert(moved, `at step ${step}, ${changed} changed when ${touched} moved`);
  }
});

await c.check('missing, broken and repeated keys are mended with the fewest changes', () => {
  assert.deepStrictEqual(rekey(['a', 'b', 'c']), ['a', 'b', 'c'], 'keys in order stay');
  const mended = rekey(['a', undefined, 'c', 'c', 'b0', 7, 'd']);
  assert(sorted(mended), `in order: ${mended}`);
  const given = ['a', undefined, 'c', 'c', 'b0', 7, 'd'];
  assert.deepStrictEqual([mended[0], mended[6]], ['a', 'd'], 'and those that were in order keep theirs');
  assert.strictEqual(mended.filter((k, i) => k === given[i]).length, 3, 'three of them');
  const older = rekey(['c', 'a', 'b']);
  assert.deepStrictEqual(older.slice(1), ['a', 'b'], 'an item an older build moved to the top is the one rekeyed');
  assert(older[0] && older[0] < 'a');
  const copied = rekey(['a', 'b', 'b', 'c']);
  assert.deepStrictEqual([copied[1], copied[2] !== 'b'], ['b', true], 'of two with one key, the earlier keeps it');
});

c.done();

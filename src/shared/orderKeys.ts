// Where an item stands in a list, as a key that sorts the list, so two computers that each move or add items in the same
// list can be merged by sorting on the keys, item by item, instead of one list replacing the other.
//
// A key is a fraction between 0 and 1 written in base 62 after the point, so between any two keys there is always another.
// It never ends in its 0 digit, since "a" and "a0" would be the same place. Two computers adding an item at the same
// place make the same key, and a merge orders those by the items' ids; the next save here gives one of them a new key.
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const VALID = /^[0-9A-Za-z]*[1-9A-Za-z]$/;

export const isKey = (k: unknown): k is string => typeof k === 'string' && VALID.test(k);

const digit = (k: string, i: number) => (i < k.length ? DIGITS.indexOf(k.charAt(i)) : 0);

// A short key after `a` and before `b`; a < b. With no `b` it is the next digit up, and with an empty `a` (the start of the
// list) the next one down, not halfway: items are added at the ends most, and halving would add a digit every few times.
function midpoint(a: string, b: string | null): string {
  let shared = 0;
  if (b !== null) while (digit(a, shared) === digit(b, shared) && shared < b.length) shared++;
  const head = b === null ? '' : b.slice(0, shared),
    lo = digit(a, shared),
    hi = b === null ? DIGITS.length : digit(b, shared);
  if (hi - lo > 1) {
    const step = b === null ? lo + 1 : a === '' && shared === 0 ? hi - 1 : Math.round((lo + hi) / 2);
    return head + DIGITS.charAt(step);
  }
  // the next digit of b is one more than a's: b's digit alone is after a, and before b if b goes on
  if (b !== null && b.length > shared + 1) return b.slice(0, shared + 1);
  return head + DIGITS.charAt(lo) + midpoint(a.slice(shared + 1), null);
}

/** A key after `a` and before `b`: `a` null for the start of the list, `b` null for its end. */
export function keyBetween(a: string | null, b: string | null): string {
  if (a !== null && b !== null && a >= b) throw new Error(`no key between ${a} and ${b}`);
  return midpoint(a ?? '', b);
}

// the places of the longest run of keys, read in the list's order, that only go up
function inOrder(keys: readonly (string | undefined)[]): Set<number> {
  const ends: number[] = [],
    before = new Map<number, number>();
  keys.forEach((k, i) => {
    if (k === undefined) return;
    let lo = 0,
      hi = ends.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((keys[ends[mid] ?? 0] ?? '') < k) lo = mid + 1;
      else hi = mid;
    }
    // a key already held by an earlier item, as a copy's is, stays with the earlier one, so the copy is what moves
    if (keys[ends[lo] ?? -1] === k) return;
    if (lo > 0) before.set(i, ends[lo - 1] ?? 0);
    ends[lo] = i;
  });
  const kept = new Set<number>();
  for (let i = ends.at(-1); i !== undefined; i = before.get(i)) kept.add(i);
  return kept;
}

/** Keys for a list in the order it has now, from the keys its items had. The most items possible keep theirs; an item
 *  that moved, is new, or has no key or a broken one gets one between the neighbours that kept theirs. */
export function rekey(was: readonly unknown[]): string[] {
  const keys = was.map(k => (isKey(k) ? k : undefined)),
    kept = inOrder(keys),
    out: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    const own = keys[i];
    if (own !== undefined && kept.has(i)) {
      out.push(own);
      continue;
    }
    let next: string | null = null;
    for (let j = i + 1; j < keys.length && next === null; j++) if (kept.has(j)) next = keys[j] ?? null;
    out.push(keyBetween(out.at(-1) ?? null, next));
  }
  return out;
}

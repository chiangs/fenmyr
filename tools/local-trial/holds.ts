// Whether a name or a number is still in some words, however it is written there: a model that turns 08:00 into 8 am, 9
// into nine or 412 300 into 412,300 has kept it.

const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
const NUMMER = 'null en to tre fire fem seks sju åtte ni ti elleve tolv'.split(' ');
// these are words of their own far more often than they are numbers
const COMMON = new Set(['one', 'en', 'to', 'fire', 'ti']);
const DIGITS = new Map(
  [NUMBERS, NUMMER].flatMap(list => list.flatMap((word, n) => (COMMON.has(word) ? [] : [[word, String(n)] as const]))),
);

function piecesOf(words: string): string[] {
  const plain = words
    .toLowerCase()
    // the spaces, points and commas that set thousands apart
    .replace(/(?<![\d.,])\d{1,3}(?:[\s.,'’]\d{3})+(?![\d]|[.,]\d)/g, n => n.replace(/\D/g, ''))
    // a full hour is the same with and without its minutes
    .replace(/(?<![\d.:])(\d{1,2})[.:]00(?![\d:])/g, '$1');
  return (plain.match(/\d+(?:[.,:]\d+)*|\p{L}+/gu) ?? []).map(p =>
    /^\d/.test(p) ? p.replace(/^0+(?=\d)/, '').replace(',', '.') : (DIGITS.get(p) ?? p),
  );
}

/** Whether `words` has `what`, its pieces side by side and in order. A word can have an ending of its own there, and a
 *  number can't: 20 isn't in 200. */
export function holds(words: string, what: string): boolean {
  const all = piecesOf(words),
    sought = piecesOf(what);
  if (!sought.length) throw new Error(`nothing to look for in "${what}"`);
  const same = (piece: string | undefined, s: string) => (/^\d/.test(s) ? piece === s : piece?.startsWith(s));
  return all.some((_, i) => sought.every((s, n) => same(all[i + n], s)));
}

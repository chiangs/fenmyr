// Whether a name or a number is still in some words, however it is written there: a model that turns 08:00 into 8 am, 14:30
// into 2.30 pm, 23 into twenty-three or 412 300 into 412,300 has kept it. A name that has become another has not
// been kept, so a word may have only the ending of a plural or an owner.

const ONES =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen';
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety';
const NTH = 'fourth fifth sixth seventh eighth ninth tenth eleventh twelfth';
const NUMMER = 'null en to tre fire fem seks sju åtte ni ti elleve tolv';
const VALUES = new Map<string, number>([
  ...ONES.split(' ').map((w, n) => [w, n] as const),
  ...TENS.split(' ').map((w, n) => [w, (n + 2) * 10] as const),
  ...NTH.split(' ').map((w, n) => [w, n + 4] as const),
  ...NUMMER.split(' ').map((w, n) => [w, n] as const),
  // no third, which is a share as often as a date. The rest are the dates of the Norwegian task, in words
  ['twentieth', 20],
  ['tjue', 20],
  ['tjuende', 20],
  ['tjueseks', 26],
  ['tjuesjette', 26],
]);
// words of their own far more often than numbers, so they are numbers only beside one, or after the word for a clock
const COMMON = new Set(['one', 'en', 'to', 'fire', 'ti']);
const CLOCK = new Set(['kl', 'klokken', 'klokka']);
const TIMES = new Map([
  ['hundred', 100],
  ['thousand', 1_000],
  ['hundre', 100],
  ['tusen', 1_000],
]);

// The number that begins at a word and how many words it takes: "twenty three" is 23 and "one hundred and fifty" 150.
function numberAt(words: readonly string[], at: number): { value: number; took: number } | undefined {
  let value = 0,
    part = 0,
    i = at;
  for (; i < words.length; i++) {
    const word = words[i] ?? '',
      n = VALUES.get(word),
      times = TIMES.get(word);
    // twenty to thirty is two numbers
    if (i > at && word !== 'one' && COMMON.has(word)) break;
    if (times && part) {
      value += part * times;
      part = 0;
    } else if (n !== undefined && (part === 0 || (part >= 20 && part % 10 === 0 && n > 0 && n < 10))) part += n;
    else if ((word === 'and' || word === 'og') && value && VALUES.has(words[i + 1] ?? '')) continue;
    else break;
    if (n === 0) return { value: 0, took: i + 1 - at };
  }
  const took = i - at,
    first = words[at] ?? '';
  if (!took || (took === 1 && COMMON.has(first) && !CLOCK.has(words[at - 1] ?? ''))) return undefined;
  return { value: value + part, took };
}

// A time of day as its hour in 24 and, when there are any, its minutes: 14:30 for 14.30 and 2:30 pm, 8 for 08:00 and 8 am
const timesIn = (s: string) =>
  s
    .replace(/(?<![\d.:])(\d{1,2})[.:]([0-5]\d)(?![\d:]|\.\d)/g, (_, h: string, m: string) =>
      m === '00' ? h : `${h}:${m}`,
    )
    .replace(/(?<![\d.:])(\d{1,2})(:\d\d)?\s*([ap])\.?m\b\.?/g, (_, h: string, m: string | undefined, half: string) => {
      const hour = (Number(h) % 12) + (half === 'p' ? 12 : 0);
      return ` ${hour}${m ?? ''} `;
    });

function piecesOf(words: string): string[] {
  const plain = timesIn(
      words
        .toLowerCase()
        // the spaces, points and commas that set thousands apart
        .replace(/(?<![\d.,])\d{1,3}(?:[\s.,'’]\d{3})+(?!\d|[.,]\d)/g, n => n.replace(/\D/g, '')),
    ),
    found = (plain.match(/\d+(?:[.,:]\d+)*|\p{L}+\*?/gu) ?? []).map(p =>
      /^\d/.test(p) ? p.replace(/^0+(?=\d)/, '').replace(',', '.') : p,
    ),
    pieces: string[] = [];
  for (let i = 0; i < found.length; ) {
    const number = numberAt(found, i);
    pieces.push(number ? String(number.value) : (found[i] ?? ''));
    i += number?.took ?? 1;
  }
  return pieces;
}

const sameWord = (piece: string | undefined, sought: string) =>
  sought.endsWith('*') ? !!piece?.startsWith(sought.slice(0, -1)) : piece === sought || piece === `${sought}s`;

/** Whether `words` has `what`, its pieces side by side and in order. `book*` is any word that begins so. */
export function holds(words: string, what: string): boolean {
  const all = piecesOf(words.replaceAll('*', ' ')),
    sought = piecesOf(what);
  if (!sought.length) throw new Error(`nothing to look for in "${what}"`);
  return all.some((_, i) => sought.every((s, n) => (/^\d/.test(s) ? all[i + n] === s : sameWord(all[i + n], s))));
}

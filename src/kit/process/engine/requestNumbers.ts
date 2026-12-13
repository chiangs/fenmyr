// The numbers a build's request says, in digits or in words, so that a number no card says can be told from one the person
// gave in the request. Generous on purpose, as unasked.ts is: a number kept that was read from a loose phrase costs less than
// one the person gave and had taken away. Pure.

const WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  dozen: 12,
  weekly: 1,
  once: 1,
  twice: 2,
  fortnight: 2,
  fortnights: 2,
  fortnightly: 2,
  biweekly: 2,
  month: 4,
  months: 4,
  monthly: 4,
  quarterly: 13,
};

// how often, said as a part of the whole: the longer ones first, so "two thirds" is not "a third"
const FRACTIONS: [RegExp, number][] = [
  [/\b(?:two|2)[ -]thirds?\b/, 2 / 3],
  [/\b(?:three|3)[ -]quarters?\b/, 0.75],
  [/\b(?:a |one |1 )?(?:half|1\/2)\b/, 0.5],
  [/\b(?:a |one |1 )?(?:third|1\/3)\b/, 1 / 3],
  [/\b(?:a |one |1 )?(?:quarter|1\/4)\b/, 0.25],
  [/\b(?:a |one |1 )?(?:fifth|1\/5)\b/, 0.2],
  [/\b(?:a |one |1 )?(?:tenth|1\/10)\b/, 0.1],
  [/\bevery other week\b/, 2],
];

/** Every number the text says: digits, with a comma between thousands and a point for a fraction, the small numbers and
 *  tens in words, a dozen, how often a meeting comes ("monthly" is 4 weeks), and a part of the whole ("a third", and 0.35
 *  for "35%" or "35 per cent"). */
export function numbersIn(text: string): number[] {
  const said = text.toLowerCase();
  const digits = [...said.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(m => Number(m[0].replaceAll(',', '')));
  const percents = [...said.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/g)].map(m => Number(m[1]) / 100);
  const words = [...said.matchAll(/[a-z]+/g)].flatMap(m => {
    const n = Object.hasOwn(WORDS, m[0]) ? WORDS[m[0]] : undefined;
    return n === undefined ? [] : [n];
  });
  return [
    ...digits,
    ...percents,
    ...words,
    ...FRACTIONS.filter(([pattern]) => pattern.test(said)).map(([, n]) => n),
  ].filter(n => Number.isFinite(n));
}

const SLACK = 0.006;

/** Whether the numbers say `figure`, a count, an amount or a number of weeks. */
export const hasFigure = (nums: readonly number[], figure: number): boolean =>
  nums.some(n => Math.abs(n - figure) < 1e-9);

// the weeks in a day, a fortnight, a month, a quarter and a year, and the 5 working days of a week both ways
const SPANS = [1 / 5, 1 / 7, 2, 52 / 12, 13, 52, 5, 7].map(weeks => 1 / weeks);

/** Whether the numbers say `figure` as so many a day or a week, which a person may say of another length of time ("25 a
 *  month" is 5.8 a week), rounded to a tenth or to a whole number. */
export const hasRate = (nums: readonly number[], figure: number): boolean =>
  hasFigure(nums, figure) ||
  nums.some(n => SPANS.some(by => Math.abs(n * by - figure) <= 0.05 + 1e-9 || Math.round(n * by) === figure));

/** Whether the numbers say the share `of`, from 0 to 1, as 0.35, as a percentage or as a part of the whole ("a third"). */
export const hasShare = (nums: readonly number[], of: number): boolean => nums.some(n => Math.abs(n - of) <= SLACK);

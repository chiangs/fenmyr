// The numbers a build's request says, in digits or in words, and the lengths of time it says, so that a number no card says
// can be told from one the person gave in the request. Generous on purpose, as unasked.ts is: a number kept that was read from a loose phrase costs less than
// one the person gave and had taken away. Pure.

// the counts said in words, which a length of time is said in too (timesIn)
const COUNTS: Record<string, number> = {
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
};

const WORDS: Record<string, number> = {
  ...COUNTS,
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

// the hours in each unit a length of time is said in: a month as four weeks, 30 days or a twelfth of a year
const UNIT_HOURS: [RegExp, number[]][] = [
  [/^min/, [1 / 60]],
  [/^(?:h|hr|hour)/, [1]],
  [/^day/, [24]],
  [/^week/, [168]],
  [/^fortnight/, [336]],
  [/^month/, [672, 720, 730]],
];
const COUNT = `\\d[\\d,]*(?:\\.\\d+)?|half an?|an?|${Object.keys(COUNTS).join('|')}`;
const SPAN = new RegExp(
  `\\b(?:(${COUNT})\\s*(?:to|or|-|–)\\s*)?(${COUNT})\\s*(working |business )?(minutes?|mins?|hours?|hrs?|h|days?|weeks?|fortnights?|months?)\\b`,
  'g',
);

const countOf = (said: string): number => {
  if (said.startsWith('half')) return 0.5;
  if (said === 'a' || said === 'an') return 1;
  return COUNTS[said] ?? Number(said.replaceAll(',', ''));
};

/** Every length of time the text says, in hours, each way it could be meant: "2 days" is 48, "half an hour" 0.5, "two to
 *  three weeks" both 336 and 504, and a number of working days is also that many days with the weekends the clock runs
 *  through, so "5 working days" is 120 and 168 hours. With `units`, a role's working day and week in hours, a day and a
 *  week are also those, as a step's work is told in them: "2 days of work" is 16 hours on an office day as well as 48. */
export function timesIn(text: string, units?: { day: number; week: number }): number[] {
  return [...text.toLowerCase().matchAll(SPAN)].flatMap(m => {
    const unit = m[4] ?? '';
    const clock = UNIT_HOURS.find(([u]) => u.test(unit))?.[1] ?? [];
    const own = units && /^day/.test(unit) ? [units.day] : units && /^week/.test(unit) ? [units.week] : [];
    const hours = [...clock, ...own];
    const counts = [m[1], m[2]].flatMap(c => (c === undefined ? [] : [countOf(c)]));
    const days = m[3] === undefined ? [1] : [1, 7 / 5];
    return counts.flatMap(n => hours.flatMap(h => days.map(d => n * h * d)));
  });
}

/** Whether the lengths of time say `hours`, to within a hundredth of it. */
export const hasTime = (times: readonly number[], hours: number): boolean =>
  times.some(t => Math.abs(t - hours) <= hours / 100 + 1e-9);

/** The hours of the day a request says: "08:30" is 8.5, "4pm" and "16:00" are 16, "8am" is 8, and a bare whole number from 0
 *  to 24 is that hour ("works 8 to 16"). */
export function clockHoursIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/gi)) {
    const [, h, min, half] = m;
    let hour = Number(h) + Number(min ?? 0) / 60;
    if (half?.toLowerCase() === 'pm' && hour < 12) hour += 12;
    if (half?.toLowerCase() === 'am' && hour >= 12) hour -= 12;
    if (hour <= 24) out.push(hour);
  }
  return out;
}

/** Whether a request says the hour of the day `hour`, as clockHoursIn reads it. */
export const hasHour = (hours: readonly number[], hour: number): boolean => hours.some(h => Math.abs(h - hour) < 1e-6);

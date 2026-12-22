/** A setting as Search knows it: a row or a section of the Settings window, or a keyboard shortcut. */
export type SettingEntry = {
  id: string;
  name: string;
  tab: string;
  section: string;
  /** The row's everyday words. */
  words: string;
  /** The row's description. */
  about: string;
  shortcut: boolean;
};
export type SettingHit = { entry: SettingEntry; marks: [start: number, end: number][] };
/** One tab's hits, or every shortcut's, whose `tab` is empty. */
export type HitGroup = { tab: string; shortcuts: boolean; hits: SettingHit[] };

// How well one query word matches a setting: a higher rank is a better match.
const RANK = { nameStart: 6, nameWord: 5, inName: 4, everyday: 3, heading: 2, about: 1, none: 0 } as const;
// Anything shorter inside a word would match nearly every name.
const SHORTEST_RUN = 3;

type Marks = SettingHit['marks'];
type Found = SettingHit & { rank: number };

const wordsOf = (text: string) =>
  Array.from(text.matchAll(/[\p{L}\p{N}]+/gu), m => ({ text: m[0].toLowerCase(), at: m.index }));

// "fonts" finds Default font: a plural reads as its singular too, from three letters, so "as" is not a plural of "a"
const begins = (text: string, word: string) =>
  text.startsWith(word) || (text.length >= SHORTEST_RUN && word === `${text}s`);

const startsAWord = (text: string, word: string) => wordsOf(text).some(w => begins(w.text, word));

const queryOf = (query: string) =>
  wordsOf(query).map(w => w.text.replaceAll('color', 'colour').replaceAll('gray', 'grey'));

function inName(name: string, word: string): { rank: number; marks: Marks } {
  const words = wordsOf(name);
  const starting = words.filter(w => begins(w.text, word));
  if (starting.length) {
    const rank = starting[0] === words[0] ? RANK.nameStart : RANK.nameWord;
    return { rank, marks: starting.map(w => [w.at, w.at + Math.min(word.length, w.text.length)]) };
  }
  const holding = word.length < SHORTEST_RUN ? [] : words.filter(w => w.text.includes(word));
  const marks: Marks = holding.map(w => {
    const start = w.at + w.text.indexOf(word);
    return [start, start + word.length];
  });
  return { rank: marks.length ? RANK.inName : RANK.none, marks };
}

function matchWord(entry: SettingEntry, word: string, wider: boolean): { rank: number; marks: Marks } {
  const named = inName(entry.name, word);
  if (named.rank) return named;
  if (startsAWord(entry.words, word)) return { rank: RANK.everyday, marks: [] };
  if (wider && startsAWord(entry.section, word)) return { rank: RANK.heading, marks: [] };
  if (wider && startsAWord(entry.about, word)) return { rank: RANK.about, marks: [] };
  return { rank: RANK.none, marks: [] };
}

function joined(marks: Marks): Marks {
  const out: Marks = [];
  for (const [start, end] of marks.toSorted((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && start < last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

function hitsOf(words: string[], entries: readonly SettingEntry[], wider: boolean): Found[] {
  return entries.flatMap(entry => {
    const each = words.map(word => matchWord(entry, word, wider));
    if (each.some(m => !m.rank)) return [];
    const rank = each.reduce((sum, m) => sum + m.rank, 0) / each.length;
    return [{ entry, rank, marks: joined(each.flatMap(m => m.marks)) }];
  });
}

/** The settings that match what someone typed, in the groups and order the results list shows them. */
export function matchSettings(query: string, entries: readonly SettingEntry[]): HitGroup[] {
  const words = queryOf(query);
  if (!words.length) return [];
  const named = hitsOf(words, entries, false);
  const found = named.length ? named : hitsOf(words, entries, true);
  const groups = new Map<string | null, HitGroup>();
  // Sorting before grouping puts the groups in the order of their best hits, and leaves ties as they came.
  for (const { entry, marks } of found.toSorted((a, b) => b.rank - a.rank)) {
    const key = entry.shortcut ? null : entry.tab;
    const group = groups.get(key) ?? { tab: key ?? '', shortcuts: entry.shortcut, hits: [] };
    group.hits.push({ entry, marks });
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => Number(a.shortcuts) - Number(b.shortcuts));
}

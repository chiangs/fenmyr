import { mainKeyOf, mainWords, nameOf, titleOf, wordKeysOf } from './cardTypes.ts';
import { rankCards } from './contextFit.ts';
import type { SeenCard } from './localEdits.ts';
import type { LocalFigures } from './localFigures.ts';
import type { Card } from './model.ts';

// What a local model is sent, fitted to the window it is run with. Its window is a tenth of Claude's or less, so what is
// left for the board is worked out from what the job takes, and a card goes with only what a local model can change or
// sort by. All of it is pure and takes a board, since the trial of local models sends what the app does.

const tokens = (chars: number, { charsPerToken }: LocalFigures) => Math.ceil(chars / charsPerToken);

/** The tokens left for the board in a window of so many. `said`: the characters of the person's own words, and of the line that
 *  names the selected cards. */
export function roomForBoard(window: number, said: number, figures: LocalFigures): number {
  const { prompt, answer } = figures.jobs.ask;
  return Math.max(0, Math.floor(window * (1 - figures.margin)) - prompt - answer - tokens(said, figures));
}

/** Whether a rewrite fits: its whole `prompt` with room to answer, and an answer as long as the `text` it rewrites. */
export function rewriteFits(prompt: string, text: string, window: number, figures: LocalFigures): boolean {
  const { answer } = figures.jobs.rewrite;
  return (
    tokens(prompt.length, figures) + answer <= window * (1 - figures.margin) &&
    tokens(text.length, figures) <= answer * (1 - figures.margin)
  );
}

/** The tokens some words come to, as near as can be told without the model. */
export const tokensIn = (words: string, figures: LocalFigures) => tokens(words.length, figures);

/** How long a rewrite of these words may take once it has begun, which grows with them. */
export const rewriteSeconds = (text: string, figures: LocalFigures) =>
  figures.jobs.rewrite.seconds.done + tokensIn(text, figures) / figures.slowest;

// how far a card's words are cut when the board is too big, and how long they have to be for that to save anything
const CUT = 300;
const LONG = 350;
// the size the prompt says a note has, so only another size is worth its tokens
const NOTE = { w: 220, h: 140 };

type Words = (c: Card) => string;
const bodyIn = (c: Card, bodyOf: Words) => (c.type === 'note' || c.type === 'doc' ? bodyOf(c) : '');
const textIn = (c: Card) => (mainKeyOf(c.type) === 'text' ? (mainWords(c) ?? '') : '');
const isLong = (c: Card, bodyOf: Words) => bodyIn(c, bodyOf).length > LONG || textIn(c).length > LONG;
// a stroke has no words, and a card the app can't read is one nobody could act on
const isShown = (c: Card) => c.type !== 'drawing' && c.type !== 'unknown';
const kidsOf = (c: Card): readonly string[] => ('kids' in c && c.kids) || [];

// a link that was never given a title has its address for one
function titleIn(c: Card): string | undefined {
  const title = titleOf(c)?.trim();
  return title && /^https?:\/\/\S+$/i.test(title) && URL.canParse(title) ? new URL(title).hostname : title || undefined;
}

// Words a card has and the model isn't sent, such as a checklist's items or what was said in a voice memo. The card is
// marked as one that is cut, so it isn't taken for an empty one.
const SENT: ReadonlySet<string> = new Set(['title', 'name', 'text', 'body', 'label', 'doc']); // a doc's `doc` is its body
const hidesWords = (c: Card) =>
  c.type === 'vaultNote' ||
  wordKeysOf(c.type).some(key => {
    const words: unknown = SENT.has(key) ? undefined : Reflect.get(c, key);
    return Array.isArray(words) ? words.length > 0 : typeof words === 'string' && words.trim() !== '';
  });

// the start of the words, and never half of a letter written as two
const startOf = (s: string) => s.slice(0, CUT).replace(/[\uD800-\uDBFF]$/, '');

type Entry = SeenCard & Record<string, unknown>;
/** `there`: whether a card of a group is sent too. */
type Shown = { selected: ReadonlySet<string>; cut: ReadonlySet<string>; there: (id: string) => boolean; bodyOf: Words };
function entryOf(c: Card, { selected, cut, there, bodyOf }: Shown): Entry {
  const short = cut.has(c.id),
    noteSized = c.type === 'note' && Math.round(c.w) === NOTE.w && Math.round(c.h) === NOTE.h,
    marks = { selected: selected.has(c.id) || undefined, cut: short || hidesWords(c) || undefined },
    place = {
      id: c.id,
      type: c.type,
      x: Math.round(c.x),
      y: Math.round(c.y),
      ...(noteSized ? {} : { w: Math.round(c.w), h: Math.round(c.h) }),
    };
  // a note in a vault is read only with the person's leave, and not from here
  if (c.type === 'vaultNote') return { ...place, ...marks };
  const upTo = (s: string) => (short ? startOf(s) : s) || undefined,
    kids = kidsOf(c),
    seen = kids.filter(there);
  return {
    ...place,
    color: c.type === 'note' ? c.color : undefined,
    title: titleIn(c),
    name: nameOf(c),
    text: upTo(textIn(c)),
    body: upTo(bodyIn(c, bodyOf)),
    kids: 'kids' in c ? seen : undefined,
    // without it a group whose cards were left out reads as an empty one
    more: kids.length - seen.length || undefined,
    label: c.label || undefined,
    due: c.due || undefined,
    ...marks,
  };
}

// The cards that fit in so many characters, the highest ranked first. A card in a group goes only with its group: without
// it, it reads as a loose card that can be moved anywhere. A smaller card can still go in after one that didn't fit.
function keepRanked(ranked: readonly Card[], chars: number, o: Omit<Shown, 'there'>): Set<string> {
  const groupOf = new Map(ranked.flatMap(g => kidsOf(g).map(id => [id, g] as const))),
    kept = new Set<string>();
  // its entry and a comma. A group is counted with none of its cards, and each of those with its id in the group's list
  const cost = (c: Card) => JSON.stringify(entryOf(c, { ...o, there: () => false })).length + 1;
  let spare = chars;
  for (const c of ranked) {
    if (kept.has(c.id)) continue;
    const group = groupOf.get(c.id),
      also = group && !kept.has(group.id) ? cost(group) : 0,
      all = cost(c) + also + (group ? JSON.stringify(c.id).length + 1 : 0);
    if (all > spare) continue;
    spare -= all;
    kept.add(c.id);
    if (group) kept.add(group.id);
  }
  return kept;
}

/** The selected cards as the prompt names them. A pen stroke is never shown to a model, so it isn't one of them, and a note
 *  in a vault keeps its title to itself, as it does on the board. */
export const namedIn = (
  cards: readonly Card[],
  selected: ReadonlySet<string>,
): { id: string; title?: string | undefined }[] =>
  cards
    .filter(c => isShown(c) && selected.has(c.id))
    .map(c => ({ id: c.id, title: c.type === 'vaultNote' ? undefined : titleIn(c) }));

/** `seen`: the cards as the model was shown them, which is what its answer is checked against. `left`: the ids of the
 *  cards left out to fit, and `shortened` of the ones whose words were cut. */
type LocalBoard = {
  board: string;
  seen: SeenCard[];
  left: string[];
  shortened: string[];
  tokens: number;
};

/** The board for a local model, in `room` tokens: whole, or with the long cards' words cut short, or with cards left out as
 *  well, the lowest ranked first. A selected card is what the question is about, so it goes whole, with its group.
 *  Undefined when those alone don't fit, or when no card does. `bodyOf`: a note's or a doc's words, as a model may write
 *  them back. */
export function localBoard(
  { cards, wires }: { cards: readonly Card[]; wires: readonly { a: string; b: string }[] },
  selected: ReadonlySet<string>,
  room: number,
  { bodyOf, figures }: { bodyOf: Words; figures: LocalFigures },
): LocalBoard | undefined {
  const shown = cards.filter(isShown),
    long = new Set(shown.filter(c => !selected.has(c.id) && isLong(c, bodyOf)).map(c => c.id));
  const written = (some: readonly Card[], cut: ReadonlySet<string>): LocalBoard => {
    const there = new Set(some.map(c => c.id)),
      seen = some.map(c => entryOf(c, { selected, cut, there: id => there.has(id), bodyOf })),
      board = JSON.stringify(seen);
    return {
      board,
      seen,
      left: shown.filter(c => !there.has(c.id)).map(c => c.id),
      shortened: some.filter(c => cut.has(c.id)).map(c => c.id),
      tokens: tokens(board.length, figures),
    };
  };
  const whole = written(shown, new Set());
  if (whole.tokens <= room) return whole;
  const short = written(shown, long);
  if (short.tokens <= room) return short;

  // the list has two brackets, and one comma less than it has cards
  const chars = Math.floor(room * figures.charsPerToken) - 1,
    kept = keepRanked(rankCards(shown, selected, wires), chars, { selected, cut: long, bodyOf });
  if (!kept.size || shown.some(c => selected.has(c.id) && !kept.has(c.id))) return undefined;
  return written(
    shown.filter(c => kept.has(c.id)),
    long,
  );
}

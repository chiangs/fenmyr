import { type ChatAction, clip, type ReadNote, type WebPage } from '../../shared/chat.ts';
import { leftWords } from '../../shared/contextFit.ts';
import { session } from '../core/state.ts';
import { buildPieces } from '../proto/buildBlock.ts';
import { buildUndoButton, commitButton, explainButton } from '../proto/buildButtons.ts';
import { sourceButton } from '../proto/sources.ts';
import { offerPieces } from '../repo/offer.ts';
import { openNote } from '../vault/notes.ts';
import { ask } from './chat.ts';
import { planPieces } from './heldPlan.ts';
import { leftOutButton } from './leftOut.ts';
import { changesPieces } from './replyUndo.ts';
import type { SayAction } from './say.ts';
import { showMeButton } from './sketchAsk.ts';

// A button under one of her lines: a stored kind, kept with the message, or a closure that lasts only as long as the
// window shows it.
export type Act = SayAction | ChatAction;

export const storedOf = (acts: readonly Act[]): ChatAction[] => acts.filter(a => 'kind' in a);

// Under her words, always in this order, whatever order the acts are kept in.
export const SLOTS = ['summary', 'reply', 'other', 'sources', 'next'] as const;
type Row = Exclude<(typeof SLOTS)[number], 'summary' | 'sources'>;

// what a click takes away: nothing, this button, or every button in its row
export type After = 'stay' | 'self' | 'row';
// live: whether it still applies when pressed, as it did when drawn
export type Button = SayAction & { title?: string; after: After; live?: () => boolean };
// how a step in a list stands: done, being done now, waiting its turn, or gone wrong
export type Mark = 'done' | 'now' | 'wait' | 'bad';
// A box of lines under her words: what a reply changed, a plan's numbered steps, or a build's. cls: its kind, for the
// look. dim: the lines that no longer apply. hover: told which line the pointer is on, or null when it leaves them.
// plan: the waiting plan whose steps these are, so they can be reworded where they show. busy: a moving bar under the
// head, for work with no known end. marks: one per line, in order. tips: one per line, in order, shown on hover and
// focus, its lines on separate lines of the tooltip.
export type Piece =
  | {
      slot: 'summary';
      head: string;
      lines: readonly string[];
      numbered?: boolean;
      cls?: string;
      dim?: ReadonlySet<number>;
      hover?: (line: number | null) => void;
      plan?: string;
      busy?: boolean;
      marks?: readonly Mark[];
      tips?: readonly (string | undefined)[];
    }
  | { slot: 'sources'; head: string; links: readonly Button[] }
  | { slot: Row; button: Button };

const one = (slot: Row, after: After, b: Omit<Button, 'after'> | null): Piece[] =>
  b ? [{ slot, button: { ...b, after } }] : [];

const count = (n: number, single: string, plural: string) => `${n} ${n === 1 ? single : plural}`;
const link = (label: string, title: string, run: () => unknown): Button => ({ label, title, after: 'stay', run });

// The site follows her title so a lookalike address shows; the tooltip holds the whole title and address.
function pageLink({ url, title }: WebPage) {
  const host = new URL(url).hostname,
    label = title === host ? host : `${clip(title, 80)} · ${host}`;
  return link(label, title === host ? url : `${title}\n${url}`, () => Fenmyr.openURL(url));
}

// what she read: one line of links for her vault notes, and one for the pages she opened
function readPieces({ notes, pages }: { notes: readonly ReadNote[]; pages: readonly WebPage[] }): Piece[] {
  const pieces: Piece[] = [];
  if (notes.length)
    pieces.push({
      slot: 'sources',
      head: `I read ${count(notes.length, 'note', 'notes')} from your vault`,
      links: notes.map(n => link(n.title, 'Open in Obsidian', () => openNote(n.vault, n.rel))),
    });
  if (pages.length)
    pieces.push({
      slot: 'sources',
      head: `I read ${count(pages.length, 'web page', 'web pages')}`,
      links: pages.map(pageLink),
    });
  return pieces;
}

// A reply whose board was trimmed to fit: what was cut, as lines to look at, and a way to see which cards. Her chat lives
// with its board, so the cards are the open board's.
function contextPieces({ use }: Extract<ChatAction, { kind: 'context' }>): Piece[] {
  const lines = leftWords(use);
  // with the whole board sent, all that is missing is a picture of a card they selected
  const head =
    use.left.length + use.shortened.length ? 'Not all of the board fitted' : 'Not every picture went with your message';
  return [
    { slot: 'summary', head, lines, marks: lines.map((): Mark => 'bad'), cls: 'context' },
    ...leftOutButton(use, session.board.id),
  ];
}

// One view per stored kind; a kind without one fails the type check. A view gives nothing when it has nothing to show
// now: its card is gone, its prototype isn't the open board, or a newer build's Undo is in the chat.
const VIEW: { [K in ChatAction['kind']]: (a: Extract<ChatAction, { kind: K }>) => Piece[] } = {
  next: a => one('next', 'row', { label: a.text, cls: 'next', run: () => ask(a.text) }),
  changes: changesPieces,
  source: a => one('other', 'stay', sourceButton(a.card)),
  buildUndo: a => one('other', 'self', buildUndoButton(a)),
  explain: a => one('other', 'stay', explainButton(a)),
  commit: a => one('other', 'self', commitButton(a)),
  build: buildPieces,
  read: readPieces,
  plan: planPieces,
  offer: offerPieces,
  context: contextPieces,
  sketches: () => one('other', 'stay', showMeButton()),
  // draws nothing yet: its one button comes with the prompt text that makes her give guesses
  nameSketches: () => [],
};

const viewOf = <K extends ChatAction['kind']>(k: K, a: Extract<ChatAction, { kind: K }>) => VIEW[k](a);

// A closure is a one-off choice, such as Yes and Not now, so clicking one takes its row, unless it says it stays.
export const piecesOf = (a: Act): Piece[] =>
  'kind' in a ? viewOf(a.kind, a) : one('other', a.stays ? 'stay' : 'row', a);

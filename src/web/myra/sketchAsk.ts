import type { ChatAction, SketchGuess } from '../../shared/chat.ts';
import { counted } from '../../shared/contextFit.ts';
import type { Card } from '../../shared/model.ts';
import { isUnnamed, type Sketch, sketchesOf } from '../../shared/sketches.ts';
import { fit } from '../canvas/handles.ts';
import { remember, save } from '../core/history.ts';
import { rememberedIds } from '../core/remembered.ts';
import { byId, session } from '../core/state.ts';
import { showOffer } from '../tools/sketchNudge.ts';
import { nameSketch, renameSection } from '../wireframe/sections.ts';
import type { Button } from './acts.ts';
import { addMsg } from './chatLog.ts';
import { reply } from './say.ts';

// Her one line when a question or a build includes sketches nobody has named, with a button that steps through them.
// Naming is how a sketch comes to mean something to her and to the builder, but she must not nag: one line, never a
// button for each sketch, and a sketch is mentioned once, even after a restart.
type When = 'question' | 'build';

const mentioned = rememberedIds('fenmyr:sketchAsked', 500);

// what naming is for, said of one sketch and of several
const WHY: Record<When, { one: string; many: string }> = {
  question: { one: "I'll know what it is for", many: "I'll know what each one is for" },
  build: { one: "I'll build the right thing", many: "I'll build the right thing" },
};

function lineFor(n: number, when: When) {
  const one = n === 1,
    without = one ? 'a name' : 'names',
    them = one ? 'it' : 'them',
    why = WHY[when][one ? 'one' : 'many'];
  return `I can see ${counted(n, 'sketch', 'sketches')} without ${without}. Name ${them} and ${why} ✦`;
}

// the sketch the button showed last, so the next press goes on to the one after it
let shownLast = '';

// Each press looks at the board as it is now, so a sketch named since, or drawn since, is counted right.
function showNext() {
  const board = session.board;
  if (!board) return;
  const all = sketchesOf(board.cards),
    was = all.findIndex(s => s.id === shownLast),
    unnamed = all.filter(s => isUnnamed(s, board.cards)),
    next = unnamed.find(s => all.indexOf(s) > was) ?? unnamed[0];
  if (!next) return;
  shownLast = next.id;
  fit([next.box]);
  // a sketch's own section is named by typing in it; loose strokes are offered the section the way a sketch just drawn is
  const section = next.in && byId(next.in.id);
  if (section) renameSection(section);
  else showOffer(next);
}

/** Show me, while the board has a sketch with no name; none, once every one is named or gone. */
export function showMeButton() {
  const board = session.board;
  if (!board?.cards || !sketchesOf(board.cards).some(s => isUnnamed(s, board.cards))) return null;
  return { label: 'Show me', run: showNext };
}

/** Says, once, that `sketches` have no names, when any of them is unnamed and not mentioned before. They are looked up
 *  again on the board as it is now, since her answer may have landed after the person left it or named one. When her
 *  answer carried `guesses` that still name something, her own line asks, with its button, so this says nothing and the
 *  sketches she guessed count as mentioned. */
export function askToName(sketches: readonly Sketch[], when: When, guesses: readonly SketchGuess[] = []) {
  const board = session.board;
  if (!board) return;
  const guessed = guessedSketches(guesses, board.cards);
  if (guessed.length) {
    mentioned.add(...guessed.map(s => s.id));
    return;
  }
  const wanted = new Set(sketches.map(s => s.id)),
    fresh = sketchesOf(board.cards).filter(s => wanted.has(s.id) && isUnnamed(s, board.cards) && !mentioned.has(s.id));
  if (!fresh.length) return;
  mentioned.add(...fresh.map(s => s.id));
  // a stored button, so it comes back when the chat is drawn again
  addMsg('myra', lineFor(fresh.length, when), [{ kind: 'sketches' }]);
}

// Her guesses at names for sketches that have none (#566), offered as one button under her line. What a guess names is
// looked at when the button is drawn and when it is pressed, on the board as it is then, since the strokes may have been
// deleted, moved apart or named by the person in the meantime.
type Guesses = Extract<ChatAction, { kind: 'nameSketches' }>;
type Use = { sketch: Sketch; strokes: Card[]; name: string };

// A guess names something while every stroke it goes round is still on the board, they all belong to one sketch, and
// that sketch has no name: all of it, or a part of it.
function useOf(g: SketchGuess, cards: readonly Card[], sketches: readonly Sketch[]): Use | null {
  const ids = new Set(g.strokes),
    strokes = cards.filter(c => ids.has(c.id));
  if (strokes.length !== ids.size) return null;
  const sketch = sketches.find(s => strokes.every(c => s.strokes.includes(c.id)));
  return sketch && isUnnamed(sketch, cards) ? { sketch, strokes, name: g.name } : null;
}

const usable = (guesses: readonly SketchGuess[], cards: readonly Card[]) => {
  // most answers have no guesses, and then the board's sketches are not worked out for them
  const sketches = guesses.length ? sketchesOf(cards) : [];
  return guesses.flatMap(g => useOf(g, cards, sketches) ?? []);
};

/** The sketches that `guesses` name now, each once. */
const guessedSketches = (guesses: readonly SketchGuess[], cards: readonly Card[]): Sketch[] => [
  ...new Set(usable(guesses, cards).map(u => u.sketch)),
];

// what she says when some or all of her guesses could not be used: their strokes were deleted, or named since
function leftLine(named: number, left: number) {
  const one = left === 1;
  if (!named)
    return `I couldn't use ${one ? 'that name' : 'those names'}: ${one ? 'the sketch already has a name, has changed or is' : 'the sketches already have names, have changed or are'} gone.`;
  const why = one ? 'it already has a name, has changed or is' : 'they already have names, have changed or are';
  return `I named ${counted(named, 'sketch', 'sketches')} and left ${left} alone, since ${why} gone.`;
}

// Names every guess that still applies as one change: one undo step and one save. Each is looked at after the one before
// it landed, so two guesses that go round the same strokes name them once.
function useNames({ board, guesses }: Guesses) {
  if (session.board?.id !== board) return;
  let named = 0;
  if (usable(guesses, session.board.cards).length) {
    remember();
    for (const g of guesses) {
      const use = useOf(g, session.board.cards, sketchesOf(session.board.cards));
      if (!use) continue;
      nameSketch(use.strokes, use.name);
      named++;
    }
    save();
  }
  if (named < guesses.length) reply(leftLine(named, guesses.length - named), 9000);
}

/** Use these names, one button for all of her guesses, while the board they were made on is open and at least one still
 *  names something; none otherwise. It stays after a press, which then finds them named and draws nothing. */
export function namesButton(a: Guesses): Omit<Button, 'after'> | null {
  const board = session.board;
  if (board?.id !== a.board) return null;
  const names = usable(a.guesses, board.cards).map(u => u.name);
  if (!names.length) return null;
  const which = names.length === 1 ? 'sketch' : 'sketches',
    quoted = names.map(n => `“${n}”`).join(', ');
  return {
    label: 'Use these names',
    title: `Name the ${which} ${quoted}`,
    live: () => session.board?.id === a.board,
    run: () => useNames(a),
  };
}

import { counted } from '../../shared/contextFit.ts';
import { isUnnamed, type Sketch, sketchesOf } from '../../shared/sketches.ts';
import { fit } from '../canvas/handles.ts';
import { rememberedIds } from '../core/remembered.ts';
import { byId, session } from '../core/state.ts';
import { showOffer } from '../tools/sketchNudge.ts';
import { renameSection } from '../wireframe/sections.ts';
import { addMsg } from './chatLog.ts';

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
 *  again on the board as it is now, since her answer may have landed after the person left it or named one. */
export function askToName(sketches: readonly Sketch[], when: When) {
  const board = session.board;
  if (!board) return;
  const wanted = new Set(sketches.map(s => s.id)),
    fresh = sketchesOf(board.cards).filter(s => wanted.has(s.id) && isUnnamed(s, board.cards) && !mentioned.has(s.id));
  if (!fresh.length) return;
  mentioned.add(...fresh.map(s => s.id));
  // a stored button, so it comes back when the chat is drawn again
  addMsg('myra', lineFor(fresh.length, when), [{ kind: 'sketches' }]);
}

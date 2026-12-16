// The review of what the other computer changed on this board too (#518). A bar over the board says how many clashes it
// keeps, and Review opens a panel under it that takes them one at a time: what each is about, the words on each side,
// and the two choices. Taking the other computer's version is this computer's own edit, one Undo step; keeping this
// computer's drops the clash. A board the other computer took out of the project is one question, Keep here or Remove
// here, and removing it asks once more, since it can't be undone.
import { editBoard } from '../../shared/boardEdits.ts';
import type { KeptClash } from '../../shared/clashes.ts';
import { clashWords } from '../../shared/clashWords.ts';
import { fit } from '../canvas/handles.ts';
import { renderAll } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { $ } from '../core/dom.ts';
import { remember, save, whenSaved } from '../core/history.ts';
import { session } from '../core/state.ts';
import { paintClashMarks, reviewsWith } from '../library/clashMark.ts';
import { whenOpened } from '../library/openBoard.ts';
import { destroy } from '../library/rowMenu.ts';
import { drawSide, keepBoth, sidesOf } from './clashCards.ts';

// The clashes the review takes, in the order the board keeps them. A board taken out on the other computer has nothing
// there to choose between, so that is the only question left.
function waiting(): KeptClash[] {
  const all = session.board.clashes ?? [],
    gone = all.find(c => c.kind === 'removedThere');
  return gone ? [gone] : all;
}
const goneThere = (c: KeptClash | undefined) => c?.kind === 'removedThere';

// Remove here was pressed once, and asks again
let confirming = false;

// the clashes Later put off, by board and what they were then, so a read that brings more shows the bar again
let later = '';
const laterKey = () => `${session.board.id}|${JSON.stringify(waiting().map(c => [c.at, c.when]))}`;

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }),
  TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const when = (t: number) => (t ? `, on ${DAY.format(t)} at ${TIME.format(t)}` : '');

// the open board and how many clashes it kept when the marks were last painted
let marked = '';

function paintBar() {
  // the board list's marks follow the open board's clashes as they are settled, and only that: this runs on every save
  const now = `${session.board?.id}:${session.board?.clashes?.length ?? 0}`;
  if (now !== marked) {
    marked = now;
    paintClashMarks();
  }
  const list = waiting(),
    bar = $('clashBar');
  bar.hidden = !list.length || later === laterKey();
  if (bar.hidden) {
    if (!list.length) closeReview();
    return;
  }
  const newest = Math.max(...list.map(c => c.when)),
    need = list.length === 1 ? '1 change needs you' : `${list.length} changes need you`;
  $('cbText').textContent = goneThere(list[0])
    ? `The other computer took this board out of the project${when(newest)}.`
    : `The other computer changed this board too${when(newest)}. ${need}.`;
}

// the one the panel shows, by its place in the list
let at = 0;

function paintReview() {
  const list = waiting(),
    clash = list[Math.min(at, list.length - 1)];
  if (!clash) return closeReview();
  at = list.indexOf(clash);
  const words = clashWords(session.board, clash),
    sides = words.ours !== undefined || words.theirs !== undefined;
  // a count of one says nothing
  $('crCount').textContent = list.length > 1 ? `${at + 1} of ${list.length}` : '';
  $('crWhat').textContent = words.what;
  $('crHow').textContent = words.how;
  const drawn = sidesOf(clash),
    // a part with no words, such as a colour, is only drawn
    said = (w: string | undefined) => (w === undefined ? '' : w || 'Empty');
  $('crOurs').textContent = said(words.ours);
  $('crTheirs').textContent = said(words.theirs);
  $('crSides').hidden = !sides && !drawn;
  for (const [text, box, card] of [
    ['crOurs', 'crOursCard', drawn?.ours],
    ['crTheirs', 'crTheirsCard', drawn?.theirs],
  ] as const) {
    $(text).classList.toggle('drawn', !!card);
    $(box).hidden = !card;
    if (card) drawSide($(box), card);
  }
  $('crBoth').hidden = !drawn;
  const asking = confirming && goneThere(clash);
  if (asking) $('crHow').textContent = `Remove “${session.board.name}” from this computer too? This can’t be undone.`;
  $('crKeep').textContent = words.keep;
  $('crTake').textContent = asking ? 'Remove' : words.take;
  $('crTake').classList.toggle('danger', asking);
  $('crShow').hidden = !cardsOf([clash]).length;
  $('crAll').hidden = list.length < 2;
}

function openReview() {
  at = 0;
  confirming = false;
  $('clashReview').hidden = false;
  $('cbReview').setAttribute('aria-expanded', 'true');
  paintReview();
  $('crKeep').focus();
}

function closeReview() {
  const panel = $('clashReview');
  if (panel.hidden) return;
  const inside = panel.contains(document.activeElement);
  confirming = false;
  panel.hidden = true;
  $('cbReview').setAttribute('aria-expanded', 'false');
  if (inside && !$('clashBar').hidden) $('cbReview').focus();
}

// the cards on this board a clash is about
const cardsOf = (list: KeptClash[]) => {
  const ids = new Set(list.flatMap(c => (c.at[0] === 'wire' || c.at[0] === 'board' ? [] : [c.at[1]]))),
    cards = session.board.cards.filter(c => ids.has(c.id));
  return cards;
};

// Settles `done`: the other computer's version taken for those in `take`, as one step, and all of them dropped.
function settle(done: KeptClash[], take: KeptClash[]) {
  const gone = new Set(done);
  if (take.length) {
    remember();
    Object.assign(
      session.board,
      editBoard(
        session.board,
        take.flatMap(c => c.take),
      ),
    );
  }
  session.board.clashes = (session.board.clashes ?? []).filter(c => !gone.has(c));
  if (!session.board.clashes.length) delete session.board.clashes;
  if (take.length) renderAll();
  save();
  paintBar();
  if (!$('clashReview').hidden) paintReview();
  if (!$('clashReview').hidden) $('crKeep').focus();
}

const current = () => waiting()[at];

// Remove here: the board goes from this computer as the library's Delete takes it, the next board opening in its place
async function removeHere() {
  confirming = false;
  closeReview();
  await destroy('board', { id: session.board.id, name: session.board.name });
}

function act(what: string) {
  const clash = current();
  if (what === 'take' && goneThere(clash)) {
    if (confirming) return void removeHere();
    confirming = true;
    return paintReview();
  }
  confirming = false;
  if (what === 'keep' && clash) settle([clash], []);
  else if (what === 'take' && clash) settle([clash], [clash]);
  else if (what === 'both' && clash && keepBoth(clash)) settle([clash], []);
  else if (what === 'keepAll') settle(waiting(), []);
  else if (what === 'takeAll') settle(waiting(), waiting());
  else if (what === 'show' && clash) {
    const cards = cardsOf([clash]);
    selectOnly(cards.map(c => c.id));
    fit(cards);
  } else if (what === 'close') closeReview();
}

/** The bar follows the open board's clashes: drawn when a board opens and after each change to it. */
export function initClashReview() {
  whenOpened(() => {
    later = '';
    closeReview();
    paintBar();
  });
  whenSaved(paintBar);
  reviewsWith(() => {
    // a board with no clashes left has nothing to review
    if (waiting().length) openReview();
  });
  $('cbReview').addEventListener('click', () => ($('clashReview').hidden ? openReview() : closeReview()));
  $('cbLater').addEventListener('click', () => {
    later = laterKey();
    closeReview();
    paintBar();
  });
  $('clashReview').addEventListener('click', e => {
    const button = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-cr]') : null;
    if (button?.dataset.cr) act(button.dataset.cr);
  });
  $('clashReview').addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    closeReview();
  });
}

// Myra's one line about /vibe, said once on a board that has gathered a mood, with a button that puts /vibe in her box.
// It is looked for when a save has added cards and not otherwise, so typing, dragging and a 500-card board cost nothing
// between additions.
import { hasVibeOffer, moodCount, NUDGE_AT, VIBE_NUDGE } from '../../shared/vibe.ts';
import { $ } from '../core/dom.ts';
import { whenSaved } from '../core/history.ts';
import { rememberedIds } from '../core/remembered.ts';
import { session } from '../core/state.ts';
import { settings } from '../settings/settings.ts';
import { elementById } from '../ui/dom.ts';
import { setChatText } from './chatInput.ts';
import { chatLog } from './chatLog.ts';
import { chatOpen, myraOpen } from './chatWindow.ts';
import { chirp, inChat } from './say.ts';

// The boards she has said it on, kept on this computer and not in the board file, so a restart doesn't say it again and a
// board that is copied or synced doesn't carry it. '*' stands for every board, which tests use to keep her quiet.
const told = rememberedIds('fenmyr:vibeNudged', 500);
const EVERY_BOARD = '*';

// the open board and how many cards it had when a save last looked, so only a save that adds cards counts
let seen = { board: '', cards: 0 };

/** A board has just opened: what it already holds is not an addition. */
export function nudgeBoardOpened() {
  const b = session.board;
  seen = { board: b?.id ?? '', cards: b?.cards.length ?? 0 };
}

/** Puts /vibe and a space in her box with the caret after them, opening her chat first. For her button and the empty chat's
 *  suggestion. */
export function tryVibe() {
  if (!chatOpen()) myraOpen(true);
  setChatText('/vibe ');
  elementById('mcInput', HTMLTextAreaElement).focus();
}

// a reading from the board's mood leaves the offer of a new prototype board in its chat, this chat or an earlier one
function readFromVibe() {
  const { board } = session;
  return hasVibeOffer([...chatLog(), ...(board?.chats ?? []).flatMap(c => c.msgs)]);
}

function speak(id: string) {
  const b = session.board;
  // a quiet Myra says nothing, so it waits for a time she can say it
  if (!b || b.id !== id || b.kind === 'prototype' || told.has(id) || settings.chat === 'quiet') return;
  if (moodCount(b.cards) < NUDGE_AT || readFromVibe()) return;
  // her bubble is showing something already, so this waits for the next card instead of taking its place
  if (!inChat() && $('mBubble').classList.contains('on')) return;
  told.add(id);
  chirp(VIBE_NUDGE, 12000, [{ label: 'Try /vibe', cls: 'next', run: tryVibe }]);
}

/** The board was saved. When that added cards to a board she hasn't said it on, and it now holds a mood, she says it. */
function nudgeSaved() {
  const b = session.board;
  if (!b || b.id !== seen.board) return;
  const added = b.cards.length > seen.cards;
  seen.cards = b.cards.length;
  if (!added || b.kind === 'prototype' || told.has(b.id) || told.has(EVERY_BOARD)) return;
  const id = b.id;
  // after the rest of the change, so a line it says in the same breath, such as "Pasted 3 cards", is not covered by this one
  queueMicrotask(() => speak(id));
}

export function initVibeNudge() {
  whenSaved(s => {
    if (!s.now) nudgeSaved();
  });
}

import type { ChatMsg } from '../../shared/chat.ts';
import type { Sees } from './sees.ts';

// The last message a person typed on each board, for as long as it can still be edited: from when it is sent until her
// answer is in, or until another line of theirs follows it. One that was stopped has no answer coming, so it stays. All
// of it lives in memory until Fenmyr closes, so a board's file never grows by a message's pictures.

/** Which line of a board's chat. The board is read from its file again each time it opens, so a line is known by when it
 *  was said and its words, not by its object. */
export type Line = Pick<ChatMsg, 't' | 'text'>;

/** A message as it was sent. `withdraw` ends the asking of it, if that is still going on, and says nothing of it. */
export type Sent = { line: Line; words: string; sees: Sees; withdraw: () => void };

/** An edit that is open, and its box, which holds the words as they are now and stands in the message's place in the
 *  chat each time that is drawn. `giveBack` is there once the message has been refused meanwhile: what gives it back to
 *  the person, should the edit end any other way than by sending it. */
type Edit = { sent: Sent; box: HTMLElement; words: () => string; giveBack?: () => void };

const sents = new Map<string, Sent>();
const edits = new Map<string, Edit>();

export const sameLine = (a: Line, b: Line) => a.t === b.t && a.text === b.text;

export const keepSent = (board: string, sent: Sent) => void sents.set(board, sent);

/** The message on this board that can be edited, if there is one. */
export const lastSent = (board: string) => sents.get(board);

/** Another line of the person's has followed it, or, given its line, her answer to it is in: it can't be edited. */
export function dropSent(board: string, line?: Line) {
  const sent = sents.get(board);
  if (sent && (!line || sameLine(sent.line, line))) sents.delete(board);
}

export const openEdit = (board: string) => edits.get(board);
export const beginEdit = (board: string, edit: Edit) => void edits.set(board, edit);
export const endEdit = (board: string) => void edits.delete(board);

/** The edit of this message, if it is being edited. */
export function editOf(board: string, line: Line | undefined) {
  const edit = edits.get(board);
  return edit && line && sameLine(edit.sent.line, line) ? edit : undefined;
}

/** After the chat has scrolled to its newest line: the box being written in stays in sight. */
export function keepEditSeen() {
  for (const { box } of edits.values())
    if (box.contains(document.activeElement)) box.scrollIntoView({ block: 'nearest' });
}

/** Lets go of everything held for these boards. */
export function forgetSent(boards: Iterable<string> = [...sents.keys(), ...edits.keys()]) {
  for (const board of boards) {
    sents.delete(board);
    edits.delete(board);
  }
}

/** For a test: how many messages are held, and how many edits are open. */
export const sentHeld = () => ({ sent: sents.size, edits: edits.size });

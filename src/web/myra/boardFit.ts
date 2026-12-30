import type { ChatMsg } from '../../shared/chat.ts';
import { type ContextUse, fitRanked, rankCards, roomOf, tokensOf } from '../../shared/contextFit.ts';
import { session } from '../core/state.ts';
import { brief, isLong, sendable, snapshot, UNTRIMMED } from './snapshot.ts';

type Board = ReturnType<typeof snapshot>;
const NO_PICTURES = { count: 0, tokens: 0 };
const sizeOf = (x: unknown) => JSON.stringify(x).length;

/** The board for a question, fitted to the model's `window`. It goes whole when it fits the room, then with every long
 *  unselected card's words cut short, then with cards left out, the ones ranked lowest first, so a selected card is the last to go.
 *  The `pictures` go with the question, and take their `tokens` out of the room. `use` says what went: nothing, for a
 *  board that fitted. Three snapshots at most, and one measure of each card. `asking`: the person's line for the question,
 *  which the board goes without (see snapshot). */
export function fitBoard(
  selected: ReadonlySet<string>,
  window: number,
  pictures: { count: number; tokens: number } = NO_PICTURES,
  asking?: ChatMsg,
): { board: Board; use: ContextUse } {
  const room = roomOf(window) - pictures.tokens;
  const used = (board: Board, left: string[], shortened: string[]): ContextUse => {
    const { recentChat, ...rest } = board;
    return {
      window,
      parts: [
        { kind: 'board', tokens: tokensOf(sizeOf(rest)), count: board.cards.length + board.unsorted.length },
        { kind: 'chat', tokens: tokensOf(sizeOf(recentChat)) },
        ...(pictures.count ? [{ kind: 'pictures' as const, ...pictures }] : []),
      ],
      left,
      pictures: [],
      shortened,
      unseen: [],
      sketched: [],
      tooBig: [],
    };
  };

  const whole = snapshot(selected, UNTRIMMED, asking);
  if (tokensOf(sizeOf(whole)) <= room) return { board: whole, use: used(whole, [], []) };

  // what the snapshot sends is what it can be cut from
  const onBoard = session.board.cards.filter(sendable),
    tray = session.board.tray.filter(sendable),
    // a selected card keeps its words whole: it is what the question is about, and selecting it is how to send it whole
    short = new Set([...onBoard, ...tray].filter(c => isLong(c) && !selected.has(c.id)).map(c => c.id)),
    cut = snapshot(selected, { short, drop: new Set() }, asking);
  if (tokensOf(sizeOf(cut)) <= room) return { board: cut, use: used(cut, [], [...short]) };

  // A card costs its shortened entry and a comma, and a stroke its id in its sketch's list and a comma. The rest of the
  // cut board, its wires and its sketches' boxes too, is what they share the room with.
  const ranked = [...rankCards(onBoard, selected, session.board.wires), ...tray],
    entries = ranked.map(c => ({ id: c.id, chars: sizeOf(c.type === 'drawing' ? c.id : brief(c, selected, true)) })),
    fixed = tokensOf(sizeOf(cut) - entries.reduce((n, e) => n + e.chars + 1, 0)),
    left = fitRanked(entries, room - fixed, e => tokensOf(e.chars) + 1).left.map(e => e.id),
    dropped = new Set(left),
    board = snapshot(selected, { short, drop: dropped }, asking),
    cutStill = [...short].filter(id => !dropped.has(id));
  return { board, use: used(board, left, cutStill) };
}

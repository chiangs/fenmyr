import { cardNamesOf, flowCardIds } from '../../shared/flowCards.ts';
import type { Board } from '../../shared/model.ts';
import { whenSaved } from '../core/history.ts';
import { session } from '../core/state.ts';
import { FLOW_FILE } from './compareVersions.ts';

// Tells a process prototype's preview what the board calls the cards its flow.json names, so the page can say which card a
// number came from. The names go to the frame as `fenmyrCards` (the kit's cardNames.ts) by id, only for the cards the flow
// names, when the frame has loaded and again whenever a save changes one. A card that is not on the board is left out, which is
// how the page knows it is gone.
type Prototype = Extract<Board, { kind: 'prototype' }>;

let shown: { b: Prototype; frame: HTMLIFrameElement; ids: string[]; sent: string } | null = null;
// each frame told, counted, so that a flow.json read that comes back after a newer frame loaded is dropped
let told = 0;

// the board as it is now when it is the one shown, else as it was when the frame loaded
const boardOf = (b: Prototype): Board => (session.board.id === b.id ? session.board : b);

function idsOf(text: string): string[] {
  try {
    return flowCardIds(JSON.parse(text));
    // ignores on purpose: a flow.json that does not read names no cards, and the page says what is wrong with it
  } catch {
    return [];
  }
}

function post(w: NonNullable<typeof shown>) {
  const board = boardOf(w.b);
  const names = cardNamesOf([...board.cards, ...board.tray], w.ids);
  const text = JSON.stringify(names);
  if (text === w.sent) return;
  w.sent = text;
  w.frame.contentWindow?.postMessage({ fenmyrCards: names }, '*');
}

/** A process prototype's frame that has just loaded is told the names of the cards its flow names. */
export async function sendCardNames(b: Prototype, root: string, frame: HTMLIFrameElement) {
  if (b.proto.kind !== 'process') return;
  const turn = ++told;
  const text = await Fenmyr.protoRead({ root, dir: b.proto.dir, file: FLOW_FILE }).catch((): string => '');
  if (turn !== told) return;
  shown = { b, frame, ids: idsOf(text), sent: '' };
  post(shown);
}

/** Sends the names again after a save, when one of them changed. */
export function initCardNames() {
  whenSaved(() => {
    const w = shown;
    if (w && w.frame.isConnected && session.board.id === w.b.id) post(w);
  });
}

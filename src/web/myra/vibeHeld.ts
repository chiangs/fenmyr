// Myra's reading of a /vibe. On a prototype board it is held behind Build it and Cancel; on any other board it comes with
// the card that offers a new prototype board made from the cards she read. One waits at a time, in memory, for the board it
// was read on, and goes when another board opens, as a waiting plan does (heldPlan.ts). Its text is '' while her first
// reading is still being asked for. A correction is sent the same cards, the colours measured from their pictures and the
// reading that waits, and her new reading replaces it.
import { type MyraReply, vibeOffer } from '../../shared/myraReply.ts';
import type { VibeAsk, VibePalette } from '../../shared/ops.ts';
import {
  keepColours,
  type PictureLeft,
  readingText,
  type VibeReading,
  vibeMissed,
  withMissed,
} from '../../shared/vibe.ts';
import { uid } from '../core/base.ts';
import { session } from '../core/state.ts';
import { startBuild } from '../proto/build.ts';
import { type Offer, withdrawOffer } from '../repo/offer.ts';
import { reply } from './say.ts';
import type { Sees } from './sees.ts';
import { namesOf } from './vibe.ts';

type Vibe = { id: string; board: string; what: string; cards: string[]; palettes: VibePalette[]; text: string };

let vibe: Vibe | null = null;

// The card the newest reading came with, kept apart from the reading so a /vibe that fails or is asked again, or another
// board that opens, doesn't lose it: the next reading takes it away, so only the newest card can start a build.
let offered: Offer | null = null;

const REPLACED = 'That reading was replaced by the one below.';
const GONE = 'That reading isn’t waiting any more.';
const ASIDE = 'I’ve set that reading aside. Nothing was built.';
const EMPTY = "I couldn't get a feel for it that time. Try /vibe again?";

// the words the app sends for a fresh reading, which no typed message can start with: those go to the slash commands
const ASK = '/vibe ';
/** Whether this message is the app asking for a reading, whose words are the person's idea of what to make and no request
 *  for a timer, an animation or a tidy-up. */
export const isReadingAsk = (q: string) => q.startsWith(ASK);
export const readingAsk = (what: string) => `${ASK}${what}`;

const here = (board: string) => (vibe?.board === board ? vibe : null);

/** A reading is being asked for on this board, from these cards and the colours measured from their pictures, replacing
 *  any earlier one. Returns its id. */
export function startVibe(board: string, what: string, cards: string[], palettes: VibePalette[]) {
  const id = uid();
  vibe = { id, board, what, cards, palettes, text: '' };
  return id;
}

/** The reading's ask has ended. If no reading came (an error, a stop, or her words alone), nothing waits for one, so the
 *  next message isn't taken for a correction of it. */
export function endAsk(id: string) {
  if (vibe?.id === id && vibe.text === '') vibe = null;
}

/** What goes with a message on this board for the reading in hand; none when there isn't one. */
export function vibeAsk(board: string): VibeAsk | undefined {
  const v = here(board);
  return v ? { what: v.what, waiting: v.text, ...(v.palettes.length ? { palettes: v.palettes } : {}) } : undefined;
}

/** What a message is sent with on this board: the cards the reading read and their pictures, so a correction is about the
 *  same cards whatever is selected now. */
export function vibeSees(board: string, sees: Sees): Sees {
  const v = here(board);
  return v ? { ...sees, sel: v.cards, pictures: true } : sees;
}

export function dropVibe() {
  vibe = null;
}

// a button of an earlier reading, which is no longer the one that waits
function current(id: string) {
  if (vibe?.id === id) return vibe;
  reply(vibe ? REPLACED : GONE);
  return null;
}

function buildIt(id: string) {
  const v = current(id);
  if (!v) return;
  vibe = null;
  void startBuild(v.what, v.cards, { vibe: { reading: v.text } });
}

function setAside(id: string) {
  if (!current(id)) return;
  vibe = null;
  reply(ASIDE);
}

/** Her reading arrives. On a prototype board it waits behind Build it and Cancel; on any other it comes with a card that
 *  offers a new prototype board made from the cards she read, her own offer (`hers`) deciding its name, stack and device.
 *  Every colour card among those she read is kept as it is, and what the app knows she couldn't use (a song, the pictures
 *  that `left` out) goes in front of her own words. Not a reading when it has no mood: the one that waited, if any, still
 *  does. */
export function holdReading(board: string, reading: VibeReading, hers: MyraReply['offerPrototype'], left: PictureLeft) {
  const v = here(board);
  if (!v || session.board.id !== board) return;
  if (!reading.mood) return void reply(EMPTY);
  const colours = session.board.cards.flatMap(c =>
    c.type === 'colour' && v.cards.includes(c.id) ? [{ hex: c.hex, name: c.name ?? '' }] : [],
  );
  const missed = vibeMissed(session.board.cards, v.cards, left, new Set(v.palettes.map(p => p.card))),
    text = readingText(v.what, namesOf(v.cards), withMissed(keepColours(reading, colours), missed)),
    id = uid();
  vibe = { ...v, id, text };
  if (offered) withdrawOffer(offered);
  offered = null;
  if (session.board.kind === 'prototype')
    return void reply(text, 0, [
      { label: 'Build it', run: () => buildIt(id) },
      { label: 'Cancel', ghost: true, run: () => setAside(id) },
    ]);
  const offer = vibeOffer(hers, v.what, v.cards, text);
  if (offer) offered = { kind: 'offer', board, offer };
  reply(text, 0, offered ? [offered] : []);
}

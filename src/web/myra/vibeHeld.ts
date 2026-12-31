// Myra's reading of a /vibe. On a prototype board it is held behind Build it and Cancel; on any other board it comes with
// the card that offers a new prototype board made from the cards she read. One waits at a time, in memory, for the board it
// was read on, and goes when another board opens, as a waiting plan does (heldPlan.ts). Its text is '' while her first
// reading is still being asked for. A correction is sent the same cards, the colours measured from their pictures and the
// reading that waits, and her new reading replaces it. Under a reading that took in a song, album or artist not yet looked
// up she offers to look it up; Look it up stores what was found on the cards and reads the board again as a correction
// does, and nothing is looked up without it. A song's lyrics go with that one ask and no other, and are in nothing the app
// keeps: her reading comes back clean of them (chat.ts) and only the themes she wrote for them are put on the song's card.
import { type MyraReply, vibeOffer } from '../../shared/myraReply.ts';
import type { SongLyrics, VibeAsk, VibePalette } from '../../shared/ops.ts';
import { lookingWords, lyricsOf, offerableOf, songFill, songOffer } from '../../shared/songOffer.ts';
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
import { ask } from './chat.ts';
import { reply } from './say.ts';
import type { Sees } from './sees.ts';
import { namesOf } from './vibe.ts';
import { lookUp, storeFound, storeThemes } from './vibeSongs.ts';

// skipped: the person said Not now to looking the songs up, so no correction of this reading offers it again
export type Vibe = {
  id: string;
  board: string;
  what: string;
  cards: string[];
  palettes: VibePalette[];
  text: string;
  skipped?: true;
};

let vibe: Vibe | null = null;

// The card the newest reading came with, kept apart from the reading so a /vibe that fails or is asked again, or another
// board that opens, doesn't lose it: the next reading takes it away, so only the newest card can start a build.
let offered: Offer | null = null;

const REPLACED = 'That reading was replaced by the one below.';
const GONE = 'That reading isn’t waiting any more.';
const ASIDE = 'I’ve set that reading aside. Nothing was built.';
const EMPTY = "I couldn't get a feel for it that time. Try /vibe again?";
const NOTHING = 'I didn’t find anything to add to those cards, so the reading stays as it is.';

// the words the app sends for a fresh reading, which no typed message can start with: those go to the slash commands
const ASK = '/vibe ';
// what she is sent to read the board again once what a lookup found is on its cards; no line of the person's goes with it
const FOUND =
  'Read the board again: what the lookup found on its songs (genres, mood tags and background) is now on their cards.';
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

/** The reading being asked for on this board, which is waiting for her answer. */
export const readingAsked = (board: string) => (here(board)?.text === '' ? here(board) : null);

/** A reading that was refused is asked for again, on another model: it waits for her answer once more, as `startVibe`
 *  leaves it. */
export async function readAgain(v: Vibe, asking: () => Promise<unknown> | unknown) {
  vibe = v;
  try {
    await asking();
  } finally {
    endAsk(v.id);
  }
}

/** What goes with a message on this board for the reading in hand; none when there isn't one. `lyrics`: those of the songs
 *  the reading is read again for, which are only in the ask that is sent for it. */
export function vibeAsk(board: string, lyrics: SongLyrics[] = []): VibeAsk | undefined {
  const v = here(board);
  return v
    ? {
        what: v.what,
        waiting: v.text,
        ...(v.palettes.length ? { palettes: v.palettes } : {}),
        ...(lyrics.length ? { lyrics } : {}),
      }
    : undefined;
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
  // before what she couldn't use is worked out, which names the lyric themes a song now has
  storeThemes(reading.lyricThemes ?? []);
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
    reply(text, 0, [
      { label: 'Build it', run: () => buildIt(id) },
      { label: 'Cancel', quiet: true, run: () => setAside(id) },
    ]);
  else {
    const offer = vibeOffer(hers, v.what, v.cards, text);
    if (offer) offered = { kind: 'offer', board, offer };
    reply(text, 0, offered ? [offered] : []);
  }
  offerSongs(vibe);
}

// Her line under a reading that took in songs not yet looked up, once for each reading: Not now stays said for its
// corrections, and a new /vibe offers again.
function offerSongs(v: Vibe) {
  const songs = v.skipped ? null : songOffer(session.board.cards, v.cards);
  if (!songs) return;
  reply(songs.words, 0, [
    { label: 'Look it up', run: () => lookUpSongs(v.id, songs.cards) },
    { label: 'Not now', quiet: true, run: () => skipSongs(v.id) },
  ]);
}

function skipSongs(id: string) {
  const v = current(id);
  if (v) v.skipped = true;
}

// The cards are looked at as they are when the button is pressed, since one may have gone or been looked up since. What
// came is wanted only while the reading is still the one that waits: another board opening, a correction or a build in
// the meantime leaves the cards as they were. Nothing found leaves the reading as it is; anything found is on the cards in
// one step, and the board is read again with it as a correction is, with no line from the person. The lyrics of the songs
// go with that ask alone, held by it until its answer arrives or it fails, so a correction after it is sent none.
async function lookUpSongs(id: string, ids: readonly string[]) {
  const v = current(id);
  if (!v) return;
  const cards = offerableOf(session.board.cards, ids);
  if (!cards.length) return void reply(NOTHING);
  reply(lookingWords(cards), 0);
  const found = await lookUp(cards);
  if (vibe?.id !== id || session.board.id !== v.board) return;
  const stored = storeFound(
      cards.map(c => c.id),
      found.map(f => f && songFill(f)),
    ),
    lyrics = lyricsOf(cards, found);
  if (!stored && !lyrics.length) return void reply(NOTHING);
  return ask(FOUND, false, undefined, false, false, lyrics);
}

// The /vibe a message is part of, as it arrives over the bridge: IPC data like the rest, so it is read as `unknown`, cut to a
// size a prompt can carry, and only whole parts of it are kept. The measured palettes and the songs' lyrics come this way.
import { capLyrics } from '../shared/lyricGuard.ts';
import type { SongLyrics, VibeAsk, VibePalette } from '../shared/ops.ts';
import { PALETTE_CARDS, PALETTE_COLOURS, type Swatch } from '../shared/palette.ts';
import { isRecord, text } from './util.ts';

const HEX = /^#[0-9a-f]{6}$/i;
// a colour of a measured palette: a #rrggbb and a share of the picture from 0 to 100, which a prompt gives in whole percents
function parseSwatch(x: unknown): Swatch[] {
  if (!isRecord(x) || typeof x.hex !== 'string' || !HEX.test(x.hex)) return [];
  const share = x.share;
  return typeof share === 'number' && share >= 0 && share <= 100
    ? [{ hex: x.hex.toLowerCase(), share: Math.round(share) }]
    : [];
}
// a picture's palette, when it has a card, a name to give it and at least one colour that is whole
function parsePalette(x: unknown): VibePalette[] {
  if (!isRecord(x)) return [];
  const card = text(x.card).slice(0, 80),
    name = text(x.name).slice(0, 80),
    colours = (Array.isArray(x.colours) ? x.colours : []).flatMap(parseSwatch).slice(0, PALETTE_COLOURS);
  return card && name && colours.length ? [{ card, name, colours }] : [];
}
// a song's lyrics, when it has a card to put its themes on and some words
const parseSong = (x: unknown): SongLyrics[] =>
  isRecord(x) && text(x.card) && text(x.lyrics)
    ? [{ card: text(x.card), name: text(x.name), lyrics: text(x.lyrics) }]
    : [];

// the most songs one ask takes lyrics for: only so many fit in the room they have anyway
const MAX_SONGS = 12;

/** The /vibe the message is part of, cut to a size a prompt can carry; none without the words to make something of. The
 *  measured palettes are IPC data like the rest, so only whole ones are kept. Each song's lyrics and all of them are cut as
 *  the window cut them before it sent them (src/shared/lyricGuard.ts), so they can't be longer than that here. */
export function parseVibe(x: unknown): VibeAsk | undefined {
  if (!isRecord(x) || !text(x.what)) return undefined;
  const palettes = (Array.isArray(x.palettes) ? x.palettes : []).flatMap(parsePalette).slice(0, PALETTE_CARDS),
    lyrics = capLyrics((Array.isArray(x.lyrics) ? x.lyrics : []).slice(0, MAX_SONGS).flatMap(parseSong));
  return {
    what: text(x.what).slice(0, 200),
    waiting: text(x.waiting).slice(0, 12000),
    ...(palettes.length ? { palettes } : {}),
    ...(lyrics.length ? { lyrics } : {}),
  };
}

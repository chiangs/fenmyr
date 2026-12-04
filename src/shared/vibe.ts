// Which cards a /vibe reads: those that carry a feeling (photos, colours, fonts, songs, sketches) and the prose that goes
// with them. It depends on the cards and the selection alone, so a test with no app can check every case.

import type { BuildRecord } from './build.ts';
import { isMood } from './cardTypes.ts';
import type { ChatMsg } from './chat.ts';
import { isGuide } from './guides.ts';
import type { Card } from './model.ts';
import { type Box, sketchesOf } from './sketches.ts';

export type VibeRead =
  // nothing to feel: no mood card, and no selected prose
  | { kind: 'empty' }
  // one piece and nothing else: the id of that card, for a sketch its first stroke
  | { kind: 'thin'; card: string }
  // every card id she reads, in board order
  | { kind: 'read'; cards: string[] };

// How far a note or doc may sit from a mood card, on each axis, and still be read with it. A board is full of notes, so only
// the ones beside the mood cards say anything about the mood.
const NEAR = 160;

// a prototype's own Rules and Design say how to build, not how it feels
const isProse = (c: Card) => (c.type === 'note' || c.type === 'doc') && !isGuide(c);

// 0 when the two overlap on this axis, as in sketches.ts
const gap = (a: number, aLen: number, b: number, bLen: number) => Math.max(0, a - (b + bLen), b - (a + aLen));
const near = (a: Box, b: Box) => gap(a.x, a.w, b.x, b.w) <= NEAR && gap(a.y, a.h, b.y, b.h) <= NEAR;

// A card has no parent field. A section is the person's own grouping, so the smallest one that holds a card's middle is its
// parent, as sketches.ts and the Layers panel decide it.
function parentOf(c: Card, sections: readonly Card[]) {
  const mx = c.x + c.w / 2,
    my = c.y + c.h / 2;
  let parent: Card | undefined;
  for (const s of sections)
    if (mx > s.x && mx < s.x + s.w && my > s.y && my < s.y + s.h && (!parent || s.w * s.h <= parent.w * parent.h))
      parent = s;
  return parent?.id;
}

// What the cards with these ids come to: one piece for each sketch that has a stroke among them, ids in stroke order, then
// one for every other card.
function piecesOf(cards: readonly Card[], read: ReadonlySet<string>) {
  const pieces: string[][] = [],
    drawn = new Set<string>();
  for (const sketch of sketchesOf(cards)) {
    const strokes = sketch.strokes.filter(id => read.has(id));
    if (!strokes.length) continue;
    pieces.push(strokes);
    for (const id of strokes) drawn.add(id);
  }
  for (const id of read) if (!drawn.has(id)) pieces.push([id]);
  return pieces;
}

/** What a /vibe reads. With a selection (any selected id on the board) only the selected cards count, and the person chose
 *  their prose by selecting it. Without one it is every mood card and the notes and docs that sit among them: near one or in
 *  the same section. A sketch is one piece however many strokes it has. A card hidden in Layers is left out. */
export function vibeRead(cards: readonly Card[], selected: ReadonlySet<string>): VibeRead {
  const picked = cards.filter(c => selected.has(c.id)),
    pool = (picked.length ? picked : cards).filter(c => !c.hidden),
    mood = pool.filter(c => isMood(c.type));
  let prose = pool.filter(isProse);
  if (!picked.length) {
    const sections = cards.filter(c => c.type === 'section' && !c.hidden),
      homes = new Set(mood.flatMap(m => parentOf(m, sections) ?? [])),
      among = (c: Card) => {
        const home = parentOf(c, sections);
        return mood.some(m => near(c, m)) || (home !== undefined && homes.has(home));
      };
    prose = prose.filter(among);
  }
  const read = new Set([...mood, ...prose].map(c => c.id));
  if (!read.size) return { kind: 'empty' };

  const pieces = piecesOf(cards, read),
    first = pieces[0]?.[0];
  if (pieces.length === 1 && first) return { kind: 'thin', card: first };
  return { kind: 'read', cards: cards.filter(c => read.has(c.id)).map(c => c.id) };
}

/** The words of Myra's nudge toward /vibe: what she says on a board that has gathered a mood, what the Moodboard's checklist
 *  ends on and the empty chat's first suggestion. */
export const VIBE_NUDGE = 'Less drive, more vibe? Try /vibe';

/** How many mood pieces make a board one to nudge: the same count for her line and the empty chat. */
export const NUDGE_AT = 3;

/** How many mood pieces a board holds, whatever is selected: a photo, colour, font or song each, a sketch once however many
 *  strokes it has, and nothing hidden in Layers. Notes and docs never count, since a /vibe reads them only beside these. */
export const moodCount = (cards: readonly Card[]) =>
  piecesOf(cards, new Set(cards.filter(c => !c.hidden && isMood(c.type)).map(c => c.id))).length;

/** Whether a chat holds the offer of a new prototype board that a /vibe reading leaves on a board that isn't a prototype,
 *  so a reading has been made from the board's mood. */
export const hasVibeOffer = (chat: readonly ChatMsg[]) =>
  chat.some(m => m.acts?.some(a => a.kind === 'offer' && !!a.offer.vibe));

export const PALETTE_ROLES = ['background', 'surface', 'ink', 'muted', 'accent', 'other'] as const;
type PaletteRole = (typeof PALETTE_ROLES)[number];

/** Myra's reading of a board's mood, in the shape the chat shows, the build is sent and a design guide is written from.
 *  Every field but the palette is words, and '' says she had nothing to put there. */
export type VibeReading = {
  // mood, themes, emotion, energy, era and texture
  mood: string;
  // where the inputs pull apart and which way she leaned; '' when they agree
  tensions: string;
  // hex is '#rrggbb' in lower case; from names the card or picture it came from
  palette: { role: PaletteRole; hex: string; from: string }[];
  type: string;
  spacing: string;
  shape: string;
  imagery: string;
  motion: string;
  voice: string;
  // what each sketch seems to be (layout, icon, gesture, shape, motif), with a guess marked as one
  sketches: string;
  // what she couldn't use: a song she can't hear, more pictures than were sent
  missed: string;
};

// the swatches of a Palette line are told apart by this, and the line is split on it again to be read
const SWATCH_JOIN = ' · ';
const swatch = (p: VibeReading['palette'][number]) => `${p.role} ${p.hex}${p.from ? ` (from ${p.from})` : ''}`;

/** The lines of a reading's words, in the order the chat shows them: the key for each part and the label its line starts
 *  with. Writing a reading and reading it back both go by this list, so they can't drift apart. */
export const READING_LINES = [
  ['what', 'What to make'],
  ['read', 'Read'],
  ['mood', 'Mood'],
  ['tensions', 'Tensions'],
  ['palette', 'Palette'],
  ['type', 'Type'],
  ['spacing', 'Spacing and density'],
  ['shape', 'Shape and corners'],
  ['imagery', 'Imagery'],
  ['motion', 'Motion'],
  ['voice', 'Voice'],
  ['sketches', 'Sketches'],
  ['missed', "What I couldn't use"],
] as const;
type ReadingKey = (typeof READING_LINES)[number][0];

/** The words of a reading as the chat shows them and the builder is sent them: one line for each part she filled in.
 *  read: the names of the cards she read, which the app knows and she doesn't have to repeat. */
export function readingText(what: string, read: readonly string[], r: VibeReading): string {
  const words: Record<ReadingKey, string> = {
    what,
    read: read.join(', '),
    mood: r.mood,
    tensions: r.tensions,
    palette: r.palette.map(swatch).join(SWATCH_JOIN),
    type: r.type,
    spacing: r.spacing,
    shape: r.shape,
    imagery: r.imagery,
    motion: r.motion,
    voice: r.voice,
    sketches: r.sketches,
    missed: r.missed,
  };
  return READING_LINES.flatMap(([key, label]) => (words[key] ? [`${label}: ${words[key]}`] : [])).join('\n');
}

/** The words of each part of a reading's text: the other half of readingText, with '' for a part with no line. A line that
 *  starts with no label carries on the part before it, since her words may run over more than one line. A line before the
 *  first label is dropped, and a label that comes twice adds to the part as a line of its own. */
export function readingParts(text: string): Record<ReadingKey, string> {
  const parts: Record<ReadingKey, string> = {
    what: '',
    read: '',
    mood: '',
    tensions: '',
    palette: '',
    type: '',
    spacing: '',
    shape: '',
    imagery: '',
    motion: '',
    voice: '',
    sketches: '',
    missed: '',
  };
  let key: ReadingKey | undefined;
  for (const line of text.split('\n')) {
    const label = READING_LINES.find(([, l]) => line.startsWith(`${l}:`));
    if (label) key = label[0];
    const words = (label ? line.slice(label[1].length + 1) : line).trim();
    if (key && words) parts[key] = parts[key] ? `${parts[key]}\n${words}` : words;
  }
  return parts;
}

/** The swatches in the text of a Palette line, as readingText wrote them: the role, the colour and the card it came from.
 *  A part that isn't a swatch of a known role and a six-digit colour is left out. */
export function readingPalette(line: string): VibeReading['palette'] {
  return line.split(SWATCH_JOIN).flatMap(part => {
    const [, name, hex, from] = part.trim().match(/^(\S+) (#[0-9a-f]{6})(?: \(from (.*)\))?$/i) ?? [];
    const role = PALETTE_ROLES.find(r => r === name);
    return role && hex ? [{ role, hex: hex.toLowerCase(), from: from ?? '' }] : [];
  });
}

/** The line a vibe build shows where a normal build lists what it was given, and the card that offers one. */
export const VIBE_LINE = 'Vibe build · design set aside';

/** What a vibe build's builder is sent as its request: the short one, then her reading. The build's record and its block
 *  keep the short one. */
export const vibeRequest = (request: string, reading: string) =>
  `${request}\n\nMYRA'S READING OF THE BOARD'S MOOD:\n${reading}`;

/** A reading with every colour card in it exactly as the card has it: one she left out or got wrong is added as it is, so a
 *  colour the person chose never goes missing from the brief. */
export function keepColours(r: VibeReading, colours: readonly { hex: string; name: string }[]): VibeReading {
  const have = new Set(r.palette.map(p => p.hex.toLowerCase())),
    missing = colours.flatMap(c => {
      const hex = c.hex.toLowerCase();
      if (have.has(hex)) return [];
      have.add(hex);
      return [{ role: 'other' as const, hex, from: c.name }];
    });
  return { ...r, palette: [...r.palette, ...missing] };
}

// The builds a chat can still speak for: those that started, or are still waiting or running here (live), and weren't undone,
// oldest first. An undone build's files are gone.
const standing = (chat: readonly ChatMsg[], live: (build: string) => boolean = () => false) =>
  chat
    .flatMap(m => m.acts ?? [])
    .filter((x): x is BuildRecord => x.kind === 'build' && (!!x.start || live(x.build)) && !x.undone);

/** The reading a prototype's builds are on now, while they are vibe builds: that of the newest build in its chat that started,
 *  or is still waiting or running here (live), and wasn't undone. A follow-up asked while a vibe build runs is one too. An
 *  undone build leaves the one before it to say, since its files are gone. Null when that build was an ordinary one, or
 *  there is none. */
export const vibeNow = (chat: readonly ChatMsg[], live?: (build: string) => boolean) =>
  standing(chat, live).at(-1)?.vibe ?? null;

/** What a vibe's look is written from: the words after /vibe, her reading, and what the follow-ups asked since. It is
 *  the run of builds on the reading vibeNow gives, so the first of them asked for what and the rest changed it. Only builds
 *  that started and weren't undone count, so an undone follow-up is not among the changes. Null when the newest such build
 *  is an ordinary one, or there is none, since then no vibe is what the prototype's look came from. */
export function vibeChanges(chat: readonly ChatMsg[]) {
  const builds = standing(chat),
    reading = builds.at(-1)?.vibe?.reading;
  if (reading === undefined) return null;
  const [first, ...later] = builds.filter(a => a.vibe?.reading === reading);
  return first ? { what: first.request, reading, changes: later.map(a => a.request) } : null;
}

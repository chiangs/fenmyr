// Which cards a /vibe reads: those that carry a feeling (photos, colours, fonts, songs, sketches) and the prose that goes
// with them. It depends on the cards and the selection alone, so a test with no app can check every case.

import { MAX_CHAT_SKETCHES } from './askFiles.ts';
import type { BuildRecord } from './build.ts';
import { cardName, isMood, missedOf } from './cardTypes.ts';
import type { ChatMsg } from './chat.ts';
import { counted, joined, MAX_PICTURES } from './contextFit.ts';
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
export const VIBE_NUDGE = 'Less driving, more vibing? Try /vibe';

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

/** What she took from one song's lyrics: the song card's id and a sentence or two, in her own words, on its emotion,
 *  imagery and point of view. Only these words are kept, on the card. */
export type LyricTheme = { card: string; themes: string };
/** The most characters of one song's themes that are kept. */
export const MAX_THEME = 400;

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
  // what she couldn't use besides what the app says itself (see vibeMissed): the app's sentences come first when the reading
  // is held
  missed: string;
  // her reading of each song's lyrics, when she was sent them: not a line of the reading's text, but written on the song's card
  lyricThemes?: LyricTheme[];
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

/** The pictures of the cards a reading read that didn't go with the message, by why: past the most images one message takes,
 *  or too big to send. Card ids, as `ContextUse` has them. */
export type PictureLeft = { over: readonly string[]; tooBig: readonly string[] };

/** A few names, and the rest counted: "Beach, Harbour, Dusk and 4 more". */
export const listed = (names: readonly string[], few = 3) =>
  joined(names.length > few ? [...names.slice(0, few), `${names.length - few} more`] : names);

// What a Spotify card gave her besides its title, in the words she says it in: its page's artist, album and year, what a
// lookup found of it (its genres, mood tags and background), the themes she took from its lyrics, and the colours of its
// cover when the app measured them. A card that isn't a Spotify card has none.
function gaveOf(c: Card, measured: ReadonlySet<string>) {
  if (c.type !== 'spotify') return [];
  return [
    ...(c.by ? ['artist'] : []),
    ...(c.album ? ['album'] : []),
    ...(c.released ? ['year'] : []),
    ...(c.genres?.length ? ['genres'] : []),
    ...(c.moodTags?.length ? ['mood tags'] : []),
    ...(c.about ? ['background'] : []),
    ...(c.lyricThemes ? ['lyric themes'] : []),
    ...(measured.has(c.id) ? ['cover colours'] : []),
  ];
}

/** What the app knows a reading couldn't use of the cards it read, as sentences in her voice, the same every time: the songs
 *  it can't hear and what each gave (its title and whichever of its artist, album, year, genres, mood tags, background and
 *  lyric themes it has, and its cover's colours; its title, description and link when it has none of those), the images past the most a
 *  message takes or too big to send, and the sketches past the most that go as pictures. Songs that gave the same share a
 *  sentence, and the first one says she can't hear them. `read`: the ids she read; `left`: the pictures that didn't go;
 *  `measured`: the ids of the cards whose picture's colours the app measured, which is how a cover's colours are known to
 *  have come. [] when nothing was missed. Image cards and sketches each have a cap of their own. Sketches are counted, not
 *  named, because the cap keeps the newest and they all read as "a sketch". */
export function vibeMissed(
  board: readonly Card[],
  read: readonly string[],
  left: PictureLeft,
  measured: ReadonlySet<string> = new Set(),
): string[] {
  const reads = new Set(read),
    cards = board.filter(c => reads.has(c.id)),
    named = (ids: readonly string[]) => cards.filter(c => ids.includes(c.id)).map(cardName),
    songs = new Map<string, { names: string[]; gave: string[] }>(),
    over = named(left.over),
    big = named(left.tooBig),
    cut = sketchesOf(board).filter(s => s.strokes.some(id => reads.has(id))).length - MAX_CHAT_SKETCHES,
    out: string[] = [];
  for (const c of cards.filter(c => missedOf(c.type).includes('sound'))) {
    const gave = gaveOf(c, measured),
      key = gave.join(),
      same = songs.get(key) ?? { names: [], gave };
    same.names.push(cardName(c));
    songs.set(key, same);
  }
  out.push(
    ...[...songs.values()].map(({ names, gave }, i) => {
      const what = gave.length ? joined(['title', ...gave]) : 'title, description and link',
        lead = i === 0 ? "I can't hear songs, so " : '',
        only = gave.length ? '' : 'only ';
      return `${lead}${listed(names)} gave me ${only}${names.length === 1 ? 'its' : 'their'} ${what}.`;
    }),
  );
  if (over.length)
    out.push(`Only ${counted(MAX_PICTURES, 'image')} come with a reading, so I couldn't see ${listed(over)}.`);
  if (big.length)
    out.push(
      `${listed(big)} ${big.length === 1 ? 'was' : 'were'} too big to send as a picture, so I couldn't see ${big.length === 1 ? 'it' : 'them'}.`,
    );
  if (cut > 0)
    out.push(
      `Only ${counted(MAX_CHAT_SKETCHES, 'sketch', 'sketches')} come with a reading, so I couldn't see the other ${cut}.`,
    );
  return out;
}

/** A reading whose "What I couldn't use" starts with the app's own sentences and carries on with her words. A sentence of
 *  hers that repeats one of theirs word for word is dropped: a correction is sent the reading as it waits, which has them. */
export function withMissed(r: VibeReading, app: readonly string[]): VibeReading {
  if (!app.length) return r;
  const hers = app
    .reduce((words, sentence) => words.split(sentence).join(' '), r.missed)
    .replace(/\s+/g, ' ')
    .trim();
  return { ...r, missed: [...app, hers].filter(Boolean).join(' ') };
}

// The builds a chat can still speak for: those that started, or are still waiting or running here (live), and weren't undone,
// oldest first. An undone build's files are gone.
const standing = (chat: readonly ChatMsg[], live: (build: string) => boolean = () => false) =>
  chat
    .flatMap(m => m.acts ?? [])
    .filter((x): x is BuildRecord => x.kind === 'build' && (!!x.start || live(x.build)) && !x.undone);

/** The reading a prototype's builds are on now, while they are vibe builds: that of the newest build in its chat that started,
 *  or is still waiting or running here (live), and wasn't undone. A follow-up asked while a vibe build runs is one too. An
 *  undone build leaves the one before it to say, since its files are gone. Null when that build was an ordinary one, when
 *  its look was kept, or when there is none. */
export function vibeNow(chat: readonly ChatMsg[], live?: (build: string) => boolean) {
  const vibe = standing(chat, live).at(-1)?.vibe;
  return vibe && !vibe.kept ? { reading: vibe.reading } : null;
}

/** Ends the vibe once its look is kept on the board: the newest build that speaks for the chat is marked, so the builds after
 *  it follow the design. False when that build is not a vibe build. */
export function endVibe(chat: readonly ChatMsg[]) {
  const last = standing(chat).at(-1);
  if (!last?.vibe) return false;
  last.vibe = { reading: last.vibe.reading, kept: true };
  return true;
}

/** What a vibe's look is written from: the words after /vibe, her reading, and what the follow-ups asked since. It is
 *  the run of builds on the reading vibeNow gives, so the first of them asked for what and the rest changed it. Only builds
 *  that started and weren't undone count, so an undone follow-up is not among the changes. Null when the newest such build
 *  is an ordinary one, or there is none, since then no vibe is what the prototype's look came from. A kept look still has
 *  them, so it can be kept again. */
export function vibeChanges(chat: readonly ChatMsg[]) {
  const builds = standing(chat),
    reading = builds.at(-1)?.vibe?.reading;
  if (reading === undefined) return null;
  const [first, ...later] = builds.filter(a => a.vibe?.reading === reading);
  return first ? { what: first.request, reading, changes: later.map(a => a.request) } : null;
}

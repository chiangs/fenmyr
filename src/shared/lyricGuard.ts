// What keeps a song's lyrics out of everything the app keeps (#699 part 4). They go to Myra for one reading, to be read for
// their themes, and her reading must not give any of them back: it is shown in the chat, held for a build, sent to the
// builder and written into a design guide. The prompt tells her not to quote, and the app doesn't leave it at that, since
// models do quote: every sentence of her reply that holds a line of the lyrics or a long run of them is taken out here, and
// nothing tells her. Pure, with no screen and no files, so a test with no app can check every case.
import type { MyraReply } from './myraReply.ts';
import type { SongLyrics } from './ops.ts';
import type { LyricTheme, VibeReading } from './vibe.ts';

/** The most of one song's lyrics that goes to her, and of all the songs' together. */
export const MAX_SONG_LYRICS = 4000;
export const MAX_ALL_LYRICS = 16000;
const MAX_ID = 80;
const MAX_NAME = 120;

// A lyric line counts as a quote only from this many words, so "oh yeah" or "I know" can't wipe out her reading; a run of
// this many words in a row counts wherever the lyrics break their lines.
const MIN_LINE = 4;
const RUN = 6;

// the lyrics up to this many characters, ending at a line break when there is one
function cut(lyrics: string, most: number) {
  if (lyrics.length <= most) return lyrics;
  const head = lyrics.slice(0, most),
    line = head.lastIndexOf('\n');
  return (line > 0 ? head.slice(0, line) : head).trimEnd();
}

/** The lyrics as they go with an ask: a song's name on one line, each song's lyrics cut to a size and all of them together
 *  too, and a song with nothing left to send left out. The window and the host both cut them this way, so what is sent is
 *  what the guard below is given. */
export function capLyrics(songs: readonly SongLyrics[]): SongLyrics[] {
  let room = MAX_ALL_LYRICS;
  return songs.flatMap(s => {
    const lyrics = cut(s.lyrics.trim(), Math.min(MAX_SONG_LYRICS, room)),
      card = s.card.slice(0, MAX_ID);
    if (!card || !lyrics) return [];
    room -= lyrics.length;
    return [{ card, name: s.name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME), lyrics }];
  });
}

// A word, as it is told apart: in lower case, with no apostrophe in it, so "Don’t", "don't" and "dont" are one. Where it sits
// in the text is kept, to take the sentence it is in.
type Word = { word: string; from: number; to: number };
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’]*/gu;
const wordsOf = (text: string): Word[] =>
  [...text.matchAll(WORD)].map(m => ({
    word: m[0].toLowerCase().replace(/['’]/g, ''),
    from: m.index,
    to: m.index + m[0].length,
  }));

/** What a reply is checked against: each lyric line of at least four words, by its length, and each run of six words in a
 *  row, taken across line breaks. */
export type LyricIndex = { lines: Map<number, Set<string>>; runs: Set<string> };

export function lyricIndex(songs: readonly SongLyrics[]): LyricIndex {
  const lines = new Map<number, Set<string>>(),
    runs = new Set<string>();
  for (const { lyrics } of songs) {
    const all: string[] = [];
    for (const line of lyrics.split('\n')) {
      const words = wordsOf(line).map(w => w.word);
      all.push(...words);
      if (words.length < MIN_LINE) continue;
      const same = lines.get(words.length) ?? new Set<string>();
      same.add(words.join(' '));
      lines.set(words.length, same);
    }
    for (let i = 0; i + RUN <= all.length; i++) runs.add(all.slice(i, i + RUN).join(' '));
  }
  return { lines, runs };
}

// where each sentence of the text starts and ends: after a full stop that is followed by a space or the end, after a line
// break, and after a question mark, an exclamation mark or a closing quote unless a lowercase word follows it. That word goes on
// with the sentence, as in "“hold the lantern high!” she sings", so the end of the sentence isn't left behind. The space that
// follows a sentence belongs to the next.
const CLOSE = `["'”’)\\]]`;
const SENTENCE_END = new RegExp(
  `(?:[!?…]+|\\.+(?=${CLOSE}))${CLOSE}*(?=$|\\s+$|\\s+[^\\s\\p{Ll}])|\\.+(?=\\s|$)|\\n`,
  'gu',
);
function sentencesOf(text: string) {
  const out: { from: number; to: number }[] = [];
  let from = 0;
  for (const m of text.matchAll(SENTENCE_END)) {
    const to = m.index + m[0].length;
    out.push({ from, to });
    from = to;
  }
  if (from < text.length) out.push({ from, to: text.length });
  return out;
}

/** The text without any sentence that holds a lyric line word for word, or six words of the lyrics in a row, ignoring case,
 *  punctuation and spacing. A quote that runs over more than one sentence takes each of them. The text as it was when no
 *  sentence does. */
export function unquoted(text: string, index: LyricIndex): string {
  if (!index.lines.size && !index.runs.size) return text;
  const words = wordsOf(text),
    same = words.map(w => w.word),
    hits: { from: number; to: number }[] = [];
  const quoted = (i: number, n: number) => {
    const a = words[i],
      b = words[i + n - 1];
    if (a && b) hits.push({ from: a.from, to: b.to });
  };
  for (let i = 0; i < words.length; i++) {
    if (index.runs.has(same.slice(i, i + RUN).join(' '))) quoted(i, RUN);
    for (const [n, lines] of index.lines) if (lines.has(same.slice(i, i + n).join(' '))) quoted(i, n);
  }
  if (!hits.length) return text;
  return sentencesOf(text)
    .filter(s => !hits.some(h => h.from < s.to && h.to > s.from))
    .map(s => text.slice(s.from, s.to))
    .join('')
    .trim();
}

/** Her reading with the sentences that quote the lyrics out of every part of its words, the card each swatch came from
 *  included. Each song's themes are cleaned the same way, and only those for a song that was sent lyrics are kept: one for
 *  a card that wasn't was not written from the lyrics, whatever it says. */
export function unquotedReading(
  r: VibeReading,
  lyrics: readonly SongLyrics[],
): VibeReading & { lyricThemes: LyricTheme[] } {
  const index = lyricIndex(lyrics),
    sent = new Set(lyrics.map(s => s.card)),
    out = (text: string) => unquoted(text, index);
  return {
    mood: out(r.mood),
    tensions: out(r.tensions),
    palette: r.palette.map(p => ({ ...p, from: out(p.from) })),
    type: out(r.type),
    spacing: out(r.spacing),
    shape: out(r.shape),
    imagery: out(r.imagery),
    motion: out(r.motion),
    voice: out(r.voice),
    sketches: out(r.sketches),
    missed: out(r.missed),
    lyricThemes: (r.lyricThemes ?? []).flatMap(t => {
      const themes = out(t.themes);
      return sent.has(t.card) && themes ? [{ card: t.card, themes }] : [];
    }),
  };
}

/** Her reply with her line and her reading cleaned the same way: the whole reply when it has neither, and nothing is said
 *  to her about what was taken out. */
export function unquotedReply(r: MyraReply, lyrics: readonly SongLyrics[]): MyraReply {
  if (r.say === undefined && !r.vibe) return r;
  const index = lyricIndex(lyrics);
  return {
    ...r,
    ...(r.say === undefined ? {} : { say: unquoted(r.say, index) }),
    ...(r.vibe ? { vibe: unquotedReading(r.vibe, lyrics) } : {}),
  };
}

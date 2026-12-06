import { mapStrings, sentThemes, unquoter } from '../../shared/lyricGuard.ts';
import type { Card } from '../../shared/model.ts';
import { type MyraReply, parseReply } from '../../shared/myraReply.ts';
import type { SongLyrics } from '../../shared/ops.ts';
import { settings } from '../settings/settings.ts';

// emojis off means off: the prompt asks, and this makes sure (her own ✦ isn't an emoji, so it stays)
export const noEmoji = (t: string) =>
  settings.emoji
    ? t
    : String(t)
        .replace(/(\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}])(\uFE0F|\u200D|\u20E3|[\u{1F3FB}-\u{1F3FF}])*/gu, '')
        .replace(/ {2,}/g, ' ')
        .trim();

// clean: what each string of her reply goes through, which is none for a question that sent no lyrics
export const parse = (raw: unknown, clean: (text: string) => string = text => text): MyraReply => {
  const s = String(raw),
    a = s.indexOf('{'),
    b = s.lastIndexOf('}');
  if (a < 0) return { say: clean(s.trim()) };
  try {
    return parseReply(mapStrings(JSON.parse(s.slice(a, b + 1)), clean));
  } catch (_e) {
    return { say: clean(s.trim()) };
  }
};

/** What a question's answer holds, with every sentence that quotes the lyrics sent with the question taken out of every
 *  string of it, and each song's themes kept only for a song that was sent lyrics. The prompt tells her never to quote them,
 *  and models quote, so it is not left at that: nothing she says is shown, held, written on a card or sent to a build before
 *  this has been through it. No word of it goes back to her. */
export const parseAnswer = (raw: unknown, lyrics: readonly SongLyrics[]) =>
  sentThemes(parse(raw, lyrics.length ? unquoter(lyrics) : undefined), lyrics);

export function guessNext(r: MyraReply, added: readonly Card[]) {
  const has = (t: string) => added.some(c => c.type === t);
  if (r.screens?.length)
    return added.some(c => c.type === 'box' && c.img)
      ? ['Make the mobile version', 'Try a different colour style', 'Write the real copy']
      : ['Add the next screen', 'Make it a website too', 'Try a different style'];
  if (has('font')) return ['Pair these with colours', 'Show them on a landing page', 'Narrow it down to two'];
  if (has('colour')) return ['Pick fonts that match', 'Build a page in these colours'];
  if (has('checklist')) return ['Break it into smaller steps', 'Put dates on it'];
  if (added.length >= 3) return ['Group these by theme', 'What am I missing?', 'Turn this into a plan'];
  return [];
}

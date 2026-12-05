// The design guide Myra writes after a vibe build, in the sections #510 recommends for a prototype's Design: her reading's
// words for each, with the values the prototype's CSS holds. It is the light Markdown the doc card reads (headings, lists,
// **bold** and `code`), with no fence and no table.

import { type Token, type TokenGroup, tokenGroup } from './tokens.ts';
import { readingPalette, readingParts } from './vibe.ts';

type Look = {
  // the words after /vibe
  what: string;
  // the text of her reading, as a build's record keeps it
  reading: string;
  // read from the built CSS; none when the builder wrote no variables, and the guide is written from the words
  tokens: readonly Token[];
  // what later vibe builds were asked, in the person's words
  changes: readonly string[];
};

// One line, and never a heading, list item or quote by the way it starts: her words may run over lines or begin with a bullet
const tidy = (words: string) =>
  words
    .replace(/\s+/g, ' ')
    .replace(/^(?:[-*•>]\s+|#{1,3}\s+|\d+[.)]\s+)+/, '')
    .trim();

const hexKey = (hex: string) => {
  const h = hex.toLowerCase();
  return /^#[0-9a-f]{3}$/.test(h) ? `#${[...h.slice(1)].map(c => c + c).join('')}` : h;
};

const list = (lines: readonly string[]) => lines.map(l => `- ${l}`).join('\n');

// a title and what is under it, or nothing at all when nothing is
const section = (title: string, ...blocks: string[]) => {
  const body = blocks.filter(Boolean);
  return body.length ? `## ${title}\n\n${body.join('\n\n')}` : '';
};

/** The design guide for a prototype built from a vibe. A section with nothing to say is left out, and with no tokens the guide
 *  is the reading's words alone. A colour token is marked with the card its colour came from when the reading's palette has
 *  that colour from one. */
export function lookGuide({ what, reading, tokens, changes }: Look): string {
  const p = readingParts(reading);
  const from = new Map<string, string>();
  for (const s of readingPalette(p.palette)) if (s.from && !from.has(hexKey(s.hex))) from.set(hexKey(s.hex), s.from);

  const of = (...groups: TokenGroup[]) => groups.flatMap(g => tokens.filter(t => tokenGroup(t.name) === g));
  const line = (t: Token) => `\`--${t.name}\` ${t.value}`;
  const colour = (t: Token) => {
    const card = from.get(hexKey(t.value));
    return card ? `${line(t)} (from ${card})` : line(t);
  };
  const labelled = (pairs: [string, string][]) =>
    list(pairs.flatMap(([l, words]) => (tidy(words) ? [`${l}: ${tidy(words)}`] : [])));
  const since = changes.map(tidy).filter(Boolean).join('; ');

  const vibe = what.trim() ? `the vibe "${tidy(what)}"` : 'a vibe';
  const intro = tokens.length
    ? `The look the prototype took from ${vibe}. The values here are the ones it uses, and the Design tokens card has them as CSS and JSON.`
    : `The look the prototype took from ${vibe}.`;

  return [
    intro,
    section(
      'Feel and brand',
      labelled([
        ['Mood', p.mood],
        ['Tensions', p.tensions],
        ['Voice', p.voice],
        ['Since then', since],
      ]),
    ),
    section('Colours', list(of('color').map(colour))),
    section('Type', tidy(p.type), list(of('font', 'text', 'fontWeight', 'leading').map(line))),
    section('Spacing and layout', tidy(p.spacing), list(of('spacing').map(line))),
    section('Shape and depth', tidy(p.shape), list(of('radius', 'shadow').map(line))),
    section(
      'Imagery and icons',
      labelled([
        ['Imagery', p.imagery],
        ['Sketches', p.sketches],
      ]),
    ),
    section('Motion', tidy(p.motion), list(of('duration', 'ease').map(line))),
  ]
    .filter(Boolean)
    .join('\n\n');
}

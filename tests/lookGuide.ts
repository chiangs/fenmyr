// The design guide written from a vibe build, with no window: the intro, the sections in the order #510 recommends for a
// Design, each left out when it has nothing, the tokens in the sections they belong to, a colour marked with the card the
// reading says it came from, a guide with no tokens, and what later vibe builds asked. It is the light Markdown a doc card
// reads, so it holds no fence or table, and her words can't turn into a heading or a list by the way they start.
import assert from 'node:assert';
import { lookGuide } from '../src/shared/lookGuide.ts';
import { readTokens } from '../src/shared/tokens.ts';
import { readingText, type VibeReading } from '../src/shared/vibe.ts';
import { mdToHTML } from '../src/web/docs/docText.ts';

const reading: VibeReading = {
  mood: 'Quiet, wintry, a little hopeful',
  tensions: 'The song is dark and the photo bright; I leaned towards the photo',
  palette: [
    { role: 'background', hex: '#f4efe6', from: 'fjord photo' },
    { role: 'ink', hex: '#2b2420', from: '' },
    { role: 'accent', hex: '#c8553d', from: 'Rust card' },
  ],
  type: 'A soft serif for headings and a plain sans for the rest',
  spacing: 'Roomy, with long margins',
  shape: 'Large, gentle corners',
  imagery: 'Wide photos with no border',
  motion: 'Slow fades, nothing that bounces',
  voice: 'Short and warm',
  sketches: 'The wavy line looks like a divider (a guess)',
  missed: 'I cannot hear the song',
};
const words = readingText('landing page', ['fjord photo', 'Rust card'], reading);
const tokens = readTokens(`
  @theme {
    --color-background: #F4EFE6;
    --color-ink: #2b2420;
    --color-accent: #c8553d;
    --color-link: #36c;
    --font-heading: "Fraunces", serif;
    --font-body: Inter, sans-serif;
    --text-lg: 1.25rem;
    --font-weight-bold: 700;
    --leading-tight: 1.2;
    --spacing-4: 1rem;
    --radius-card: 12px;
    --shadow-card: 0 1px 2px rgb(0 0 0 / .1);
    --duration-slow: 400ms;
    --ease-out: cubic-bezier(0.4, 0, 0.2, 1);
  }`);
const guide = lookGuide({
  what: 'landing page',
  reading: words,
  tokens,
  changes: ['make it warmer', 'bigger headings'],
});
const lines = guide.split('\n');
const headings = lines.filter(l => l.startsWith('#'));

// the intro names the vibe, says the values are the prototype's and where the tokens are
assert(
  /^The look the prototype took from the vibe "landing page"\./.test(lines[0] ?? ''),
  'the first line names the vibe',
);
assert(lines[0]?.includes('the ones it uses'), 'it says the values are the ones the prototype uses');
assert(lines[0]?.includes('Design tokens card has them as CSS and JSON'), 'and where the tokens are');

// the sections, in the skeleton's order
assert.deepStrictEqual(
  headings,
  [
    '## Feel and brand',
    '## Colours',
    '## Type',
    '## Spacing and layout',
    '## Shape and depth',
    '## Imagery and icons',
    '## Motion',
  ],
  'every section, in the order #510 recommends',
);
const under = (heading: string) => {
  const from = lines.indexOf(heading) + 1,
    next = lines.findIndex((l, i) => i >= from && l.startsWith('#'));
  return lines
    .slice(from, next < 0 ? undefined : next)
    .filter(Boolean)
    .join('\n');
};
assert.equal(
  under('## Feel and brand'),
  [
    '- Mood: Quiet, wintry, a little hopeful',
    '- Tensions: The song is dark and the photo bright; I leaned towards the photo',
    '- Voice: Short and warm',
    '- Since then: make it warmer; bigger headings',
  ].join('\n'),
  'feel is the mood, tensions and voice, and what later builds asked, joined with ;',
);
assert.equal(
  under('## Colours'),
  [
    '- `--color-background` #F4EFE6 (from fjord photo)',
    '- `--color-ink` #2b2420',
    '- `--color-accent` #c8553d (from Rust card)',
    '- `--color-link` #36c',
  ].join('\n'),
  'a colour token is a line, marked with the card its colour came from whatever the case, and not when none did',
);
assert.equal(
  under('## Type'),
  [
    'A soft serif for headings and a plain sans for the rest',
    '- `--font-heading` "Fraunces", serif',
    '- `--font-body` Inter, sans-serif',
    '- `--text-lg` 1.25rem',
    '- `--font-weight-bold` 700',
    '- `--leading-tight` 1.2',
  ].join('\n'),
  'type is her words, then the font, text, weight and leading tokens',
);
assert.equal(under('## Spacing and layout'), 'Roomy, with long margins\n- `--spacing-4` 1rem');
assert.equal(
  under('## Shape and depth'),
  'Large, gentle corners\n- `--radius-card` 12px\n- `--shadow-card` 0 1px 2px rgb(0 0 0 / .1)',
);
assert.equal(
  under('## Imagery and icons'),
  '- Imagery: Wide photos with no border\n- Sketches: The wavy line looks like a divider (a guess)',
);
assert.equal(
  under('## Motion'),
  'Slow fades, nothing that bounces\n- `--duration-slow` 400ms\n- `--ease-out` cubic-bezier(0.4, 0, 0.2, 1)',
);
assert(!guide.includes('cannot hear'), 'what she could not use is not a design');

// a colour is marked only by a card that has that colour, and a 3-digit one counts for its 6-digit twin
const twin = lookGuide({
  what: 'x',
  reading:
    'Palette: accent #3366cc (from Fjord blue) · ink #111111 (from Jet) · muted #ffffff (from Snow) · other #123456',
  tokens: readTokens(
    ':root { --color-accent: #36c; --color-ink: #222222; --color-muted: #FFF; --color-edge: #123456 }',
  ),
  changes: [],
});
assert(twin.includes('- `--color-accent` #36c (from Fjord blue)'), 'a short hex is its long form');
assert(twin.includes('- `--color-ink` #222222\n'), 'another colour is not marked');
assert(twin.includes('- `--color-muted` #FFF (from Snow)'));
assert(twin.endsWith('- `--color-edge` #123456'), 'a swatch with no card marks nothing');

// no tokens: the guide is her words, with no value lines and no claim about a tokens card
const bare = lookGuide({ what: 'landing page', reading: words, tokens: [], changes: [] });
assert(!bare.includes('`--'), 'there are no value lines');
assert(!bare.includes('Design tokens'), 'and no claim that the tokens are on a card');
assert.deepStrictEqual(
  bare.split('\n').filter(l => l.startsWith('#')),
  ['## Feel and brand', '## Type', '## Spacing and layout', '## Shape and depth', '## Imagery and icons', '## Motion'],
  'Colours has nothing, so it is left out',
);
assert(bare.includes('A soft serif for headings'), 'the words are still there');
assert(!bare.includes('Since then'), 'and no changes means no line for them');

// a section with nothing in it is left out, and a guide with nothing but its intro is that
assert.deepStrictEqual(
  lookGuide({ what: 'menu', reading: 'Mood: calm', tokens: [], changes: [] })
    .split('\n')
    .filter(l => l.startsWith('#')),
  ['## Feel and brand'],
  'a reading with only a mood has only that section',
);
assert.equal(
  lookGuide({ what: '', reading: '', tokens: [], changes: ['', '  '] }),
  'The look the prototype took from a vibe.',
  'with nothing else, only the intro; and an empty what is a vibe',
);
const tokensOnly = lookGuide({
  what: 'menu',
  reading: '',
  tokens: readTokens(':root { --radius-card: 12px }'),
  changes: [],
});
assert.deepStrictEqual(
  tokensOnly.split('\n').filter(l => l.startsWith('#')),
  ['## Shape and depth'],
  'tokens with no words fill their sections alone',
);

// later builds
assert(
  lookGuide({ what: 'menu', reading: 'Mood: calm', tokens: [], changes: ['warmer'] }).includes('- Since then: warmer'),
  'one change is listed alone',
);

// the Markdown is the light kind the doc card reads: no fence, no table, one line to each of her fields
for (const text of [guide, twin, bare]) {
  assert(!text.includes('```'), 'no fence');
  assert(!text.includes('|'), 'no table');
}
const run = lookGuide({
  what: 'menu',
  reading: 'Mood: calm\nstill\n\nType: - a bullet\n# a heading\nMotion: 1. one',
  tokens: [],
  changes: ['> a quote', '## a heading'],
});
assert(run.includes('- Mood: calm still'), 'her words over more than one line are one line');
assert(run.includes('\na bullet # a heading\n'), 'and do not start a list or a heading');
assert(run.endsWith('## Motion\n\none'), 'nor a numbered list');
assert(run.includes('- Since then: a quote; a heading'), 'nor do the changes');
assert.deepStrictEqual(
  mdToHTML(guide).match(/<h[1-3]>/g),
  Array(7).fill('<h2>'),
  'the doc card reads it as seven headings and nothing more',
);
assert(
  mdToHTML(guide).includes('<li><p><code>--color-accent</code> #c8553d (from Rust card)</p></li>'),
  'and a code name in a list',
);

console.log('LOOK GUIDE OK');

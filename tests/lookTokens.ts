// What a prototype's CSS holds as design tokens, with no window: the custom properties in :root and @theme read by their
// role names and no others, a name that repeats kept at its last value, the :root block and the design tokens JSON written
// back from them, and that the sentence the builder is told names only what is read. A variable in another rule or in
// @media is not the prototype's token, and neither are the slider's and segmented control's.
import assert from 'node:assert';
import { readTokens, TOKEN_NAMES, tokensCss, tokensJson } from '../src/shared/tokens.ts';

const names = (css: string) => readTokens(css).map(t => t.name);

// :root, @theme and @theme inline all count, with comments and spacing cleaned out of the value
const fixture = `
/* the look */
@import "tailwindcss";
@theme {
  --color-background: #f4efe6; /* paper */
  --color-ink:   #2b2420;
  --font-heading: "Fraunces", Georgia, serif;
}
@theme inline {
  --color-accent: #c8553d !important;
  --shadow-card: 0 1px 2px rgb(0 0 0 / .1),
    0 4px 8px rgb(0 0 0 / .08);
}
:root {
  --spacing-4: 1rem;
  /* --color-ghost: #000; */
  --radius-card: 12px;
  --slider-active: #c8553d;
  --seg-track: #eee;
  --not-a-token: 3;
  --color-: red;
}
`;
assert.deepStrictEqual(
  readTokens(fixture),
  [
    { name: 'color-background', value: '#f4efe6' },
    { name: 'color-ink', value: '#2b2420' },
    { name: 'font-heading', value: '"Fraunces", Georgia, serif' },
    { name: 'color-accent', value: '#c8553d' },
    { name: 'shadow-card', value: '0 1px 2px rgb(0 0 0 / .1), 0 4px 8px rgb(0 0 0 / .08)' },
    { name: 'spacing-4', value: '1rem' },
    { name: 'radius-card', value: '12px' },
  ],
  'tokens in @theme, @theme inline and :root, in file order, with comments and spacing out and !important dropped',
);
assert.deepStrictEqual(readTokens(''), [], 'no CSS has no tokens');

// only the blocks that hold tokens
assert.deepStrictEqual(names('body { --color-x: red }'), [], 'a variable on body is not a token');
assert.deepStrictEqual(
  names('.dark { --color-ink: #fff } [data-theme=dark] { --color-ink: #fff }'),
  [],
  'nor on a class',
);
assert.deepStrictEqual(
  readTokens(
    `:root { --color-ink: #111; }
     @media (prefers-color-scheme: dark) { :root { --color-ink: #eee; --color-bg: #000 } }`,
  ),
  [{ name: 'color-ink', value: '#111' }],
  'a :root inside @media holds another mode’s values, which never replace the base ones',
);
assert.deepStrictEqual(
  readTokens(
    `:root { --color-ink: #111; @media (width < 600px) { --color-ink: #222; --spacing-1: 2px } --spacing-2: 4px }`,
  ),
  [
    { name: 'color-ink', value: '#111' },
    { name: 'spacing-2', value: '4px' },
  ],
  'a @media nested in :root is left out, and the declarations after it still count',
);
assert.deepStrictEqual(
  readTokens(`:root { --color-ink: #111; .card { --color-ink: red; --radius-card: 2px } }`),
  [{ name: 'color-ink', value: '#111' }],
  'a rule nested in :root is not :root',
);
assert.deepStrictEqual(
  names(`@layer base { :root { --color-ink: #111 } } @layer theme, base; @layer x { body { --color-y: red } }`),
  ['color-ink'],
  ':root inside @layer counts',
);
assert.deepStrictEqual(names(':root, :host { --color-ink: #111 }'), ['color-ink'], 'so does :root with :host');
assert.deepStrictEqual(names('html:root, .x { --color-ink: #111 }'), [], 'but not a list with another rule in it');
assert.deepStrictEqual(
  readTokens(':root { --font-body: "a;b{c}", serif; --color-ink: url(x;y) }'),
  [
    { name: 'font-body', value: '"a;b{c}", serif' },
    { name: 'color-ink', value: 'url(x;y)' },
  ],
  'a ; or a brace in a string or a url() does not end a declaration',
);
assert.deepStrictEqual(
  names(':root { --color-ink: #111; --spacing-2: 4px'),
  ['color-ink', 'spacing-2'],
  'a block left open still gives its last declaration, as a browser takes it',
);

// the last value wins, in the place the name first came
assert.deepStrictEqual(
  readTokens(':root { --color-a: red; --color-b: blue; } @theme { --color-a: green; }'),
  [
    { name: 'color-a', value: 'green' },
    { name: 'color-b', value: 'blue' },
  ],
  'a name that comes twice keeps its last value in its first place',
);

// each group by its name, the longest prefix first
const roles =
  ':root { --color-x: 1; --font-heading: 1; --font-weight-bold: 1; --text-lg: 1; --leading-tight: 1; --spacing-2: 1; --radius-md: 1; --shadow-sm: 1; --duration-fast: 1; --ease-out: 1; --weight-x: 1; --space-2: 1; --colour-x: 1 }';
assert.deepStrictEqual(
  names(roles),
  [
    'color-x',
    'font-heading',
    'font-weight-bold',
    'text-lg',
    'leading-tight',
    'spacing-2',
    'radius-md',
    'shadow-sm',
    'duration-fast',
    'ease-out',
  ],
  'every group’s names are read, and names no group takes are not',
);
const weights = JSON.parse(tokensJson(readTokens(':root { --font-weight-bold: 700; --font-body: Inter }')));
assert.deepStrictEqual(
  Object.keys(weights),
  ['font', 'fontWeight'],
  'font-weight- is its own group, not font- with a weight- key',
);
assert.deepStrictEqual(Object.keys(weights.fontWeight), ['bold']);
assert.deepStrictEqual(Object.keys(weights.font), ['body']);

// the CSS back
assert.equal(
  tokensCss([
    { name: 'color-ink', value: '#2b2420' },
    { name: 'radius-card', value: '12px' },
  ]),
  ':root {\n  --color-ink: #2b2420;\n  --radius-card: 12px;\n}\n',
  'one :root block, a line each',
);
assert.deepStrictEqual(
  readTokens(tokensCss(readTokens(fixture))),
  readTokens(fixture),
  'which reads back as the same tokens',
);

// the design tokens format
const json = JSON.parse(
  tokensJson(
    readTokens(`:root {
      --color-accent: #c8553d;
      --color-link: var(--color-accent);
      --color-soft: var(--color-missing);
      --color-mix: color-mix(in oklab, var(--color-accent) 40%, transparent);
      --color-ink: rgb(43 36 32);
      --color-wash: oklch(0.9 0.02 80);
      --color-edge: hsl(20 20% 20% / .4);
      --color-flag: red;
      --font-heading: "Fraunces", Georgia, serif;
      --font-body: Inter;
      --font-mixed: var(--font-body);
      --font-weight-bold: 700;
      --font-weight-word: bold;
      --font-weight-odd: lighter;
      --text-lg: 1.25rem;
      --text-calc: calc(1rem + 2px);
      --leading-tight: 1.2;
      --leading-loose: 150%;
      --spacing-4: 1rem;
      --spacing-accent-2: 8px;
      --spacing-zero: 0;
      --radius-card: 12px;
      --shadow-card: 0 1px 2px rgb(0 0 0 / .1);
      --duration-slow: 400ms;
      --duration-calm: .6s;
      --duration-bad: 400;
      --ease-out: ease-out;
      --ease-soft: cubic-bezier(0.4, 0, 0.2, 1);
      --ease-wide: cubic-bezier(1.5, 0, 0.2, 1);
      --ease-steps: steps(4);
      --ease-short: cubic-bezier(0.4, 0, 1);
    }`),
  ),
);
assert.deepStrictEqual(
  Object.keys(json),
  ['color', 'font', 'fontWeight', 'text', 'leading', 'spacing', 'radius', 'shadow', 'duration', 'ease'],
  'a group for each kind, in the table’s order, and none for a kind with no token',
);
assert.deepStrictEqual(json.color.accent, { $type: 'color', $value: '#c8553d' }, 'a colour has its $type and value');
assert.deepStrictEqual(
  json.color.link,
  { $type: 'color', $value: '{color.accent}' },
  'a var() of another token is an alias',
);
assert.deepStrictEqual(json.color.soft, { $value: 'var(--color-missing)' }, 'a var() of no token stays as written');
assert.deepStrictEqual(
  json.color.mix,
  { $value: 'color-mix(in oklab, var(--color-accent) 40%, transparent)' },
  'so does a mix',
);
assert.equal(json.color.ink.$type, 'color', 'rgb, oklch and hsl colours are typed');
assert.equal(json.color.wash.$type, 'color');
assert.equal(json.color.edge.$type, 'color');
assert.deepStrictEqual(
  json.color.flag,
  { $value: 'red' },
  'a colour in no simple form keeps its string and has no $type',
);
assert.deepStrictEqual(
  json.font.heading,
  { $type: 'fontFamily', $value: ['Fraunces', 'Georgia', 'serif'] },
  'a family list is its names',
);
assert.deepStrictEqual(json.font.body, { $type: 'fontFamily', $value: 'Inter' }, 'a single family is its name');
assert.deepStrictEqual(json.font.mixed, { $type: 'fontFamily', $value: '{font.body}' });
assert.deepStrictEqual(json.fontWeight.bold, { $type: 'fontWeight', $value: 700 }, 'a weight is a number');
assert.deepStrictEqual(json.fontWeight.word, { $type: 'fontWeight', $value: 'bold' }, 'or normal or bold');
assert.deepStrictEqual(json.fontWeight.odd, { $value: 'lighter' }, 'anything else stays as written');
assert.deepStrictEqual(json.text.lg, { $type: 'dimension', $value: '1.25rem' }, 'a size is a number and a unit');
assert.deepStrictEqual(json.text.calc, { $value: 'calc(1rem + 2px)' }, 'a calc() is not one');
assert.deepStrictEqual(json.leading.tight, { $type: 'number', $value: 1.2 }, 'a line height with no unit is a number');
assert.deepStrictEqual(json.leading.loose, { $value: '150%' }, 'one with a unit stays as written');
assert.deepStrictEqual(
  json.spacing['accent-2'],
  { $type: 'dimension', $value: '8px' },
  'the key is the rest of the name, whole',
);
assert.deepStrictEqual(json.spacing.zero, { $value: '0' }, 'a size with no unit is not a dimension');
assert.deepStrictEqual(json.radius.card, { $type: 'dimension', $value: '12px' });
assert.deepStrictEqual(
  json.shadow.card,
  { $value: '0 1px 2px rgb(0 0 0 / .1)' },
  'a shadow keeps its string and has no $type',
);
assert.deepStrictEqual(json.duration.slow, { $type: 'duration', $value: '400ms' });
assert.deepStrictEqual(json.duration.calm, { $type: 'duration', $value: '.6s' });
assert.deepStrictEqual(json.duration.bad, { $value: '400' }, 'a time with no unit is not a duration');
assert.deepStrictEqual(
  json.ease.out,
  { $type: 'cubicBezier', $value: [0, 0, 0.58, 1] },
  'an easing word is its four numbers',
);
assert.deepStrictEqual(
  json.ease.soft,
  { $type: 'cubicBezier', $value: [0.4, 0, 0.2, 1] },
  'and cubic-bezier() is its four',
);
assert.deepStrictEqual(
  json.ease.wide,
  { $value: 'cubic-bezier(1.5, 0, 0.2, 1)' },
  'a curve CSS refuses is left as written',
);
assert.deepStrictEqual(json.ease.steps, { $value: 'steps(4)' }, 'so is any other easing');
assert.deepStrictEqual(json.ease.short, { $value: 'cubic-bezier(0.4, 0, 1)' }, 'and a curve with three numbers');

// an alias across kinds has no $type of its own, and a token that points at itself is an ordinary value
const across = JSON.parse(
  tokensJson(readTokens(':root { --color-a: #fff; --radius-a: var(--color-a); --color-self: var(--color-self) }')),
);
assert.deepStrictEqual(across.radius.a, { $value: '{color.a}' }, 'an alias to another kind has no $type');
assert.deepStrictEqual(across.color.self, { $value: 'var(--color-self)' }, 'a var() of itself is no alias');

// the sentence the builder is told: every name in it is read, and each group is in it
const told = [...TOKEN_NAMES.matchAll(/--([a-z-]+?)(?:-<[a-z ]+>)?(?=[,;. )]|$)/g)].map(m =>
  m[0].includes('<') ? `${m[1]}-x` : (m[1] ?? ''),
);
assert(told.length >= 10, 'the sentence names the roles');
assert.deepStrictEqual(
  names(`:root { ${told.map(n => `--${n}: 1`).join('; ')} }`),
  told,
  'every name it gives is a token that is read',
);
assert.deepStrictEqual(
  Object.keys(JSON.parse(tokensJson(told.map(name => ({ name, value: '1' }))))),
  ['color', 'font', 'fontWeight', 'text', 'leading', 'spacing', 'radius', 'shadow', 'duration', 'ease'],
  'and it gives one for each group',
);
for (const role of ['background', 'surface', 'ink', 'muted', 'accent'])
  assert(TOKEN_NAMES.includes(`--color-${role}`), `--color-${role} is named for the builder`);

console.log('LOOK TOKENS OK');

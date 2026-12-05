// What tools/idle-check.ts finds and how it judges it: a repeating animation, a frame loop that schedules itself and a
// fast setInterval are each either in the table of what rests (src/web/ui/awayRests.ts), with a `body.away` rule that holds
// it still, or allowed with a reason in tools/idle-allowed.json. A list entry that matches nothing fails too. Plain Node:
// it reads text and a table and starts no window.
import assert from 'node:assert';
import type { Rest } from '../src/web/ui/awayRests.ts';
import { type Allowed, awayRested, cssLoops, FAST_MS, judge, scriptLoops, svgLoops } from '../tools/idle-sources.ts';

const names = (css: string) => cssLoops('a.css', css).map(s => s.key);

// CSS: the shorthand, its longhands, and what is not a repeat
assert.deepStrictEqual(names('.a { animation: spin 1.6s cubic-bezier(.5, 0, .5, 1) infinite; }'), ['spin']);
assert.deepStrictEqual(
  names('.a { animation: infinite alternate 1s ease-in-out dtBusy; }'),
  ['dtBusy'],
  'in any order',
);
assert.deepStrictEqual(names('.a { animation: pop .35s ease-out; }'), [], 'one cycle is not a repeat');
assert.deepStrictEqual(names('.a { animation: pop 1s 3; }'), [], 'nor is a count');
assert.deepStrictEqual(names('.a { animation: none; }'), []);
assert.deepStrictEqual(
  names('.a { animation: fade 1s, pulse 2s linear infinite, grow 3s infinite; }'),
  ['pulse', 'grow'],
  'only the animations in the list that repeat',
);
assert.deepStrictEqual(
  names('.a { animation-name: glow; animation-iteration-count: infinite; }'),
  ['glow'],
  'the longhands in one rule',
);
assert.deepStrictEqual(names('.a { animation-name: glow; animation-iteration-count: 2; }'), []);
assert.deepStrictEqual(
  names('@media (x) { .a { animation-name: hot; } }'),
  ['hot'],
  'a name set alone takes its count from another rule, so it counts, inside a media query too',
);
assert.deepStrictEqual(names('.a { animation-name: none; }'), []);
assert.deepStrictEqual(
  names('/* .a { animation: ghost 1s infinite; } */ .b { color: red; }'),
  [],
  'a comment is not a rule',
);
assert.deepStrictEqual(
  cssLoops('a.css', '.a { color: red; }\n\n.b {\n  width: 1px;\n  animation: spin 1s infinite;\n}').map(s => s.line),
  [5],
  'the line of the declaration',
);
const unreadable = cssLoops('a.css', '.a b { animation: var(--x) infinite; }');
assert.deepStrictEqual(
  unreadable.map(s => s.key),
  ['.a b'],
  'a name that is a variable can’t be read, so it is told by its selector and has to be written out',
);

// CSS: the rules that hold a repeating animation still while away
const held = awayRested(
  [
    'body.away .a { animation-iteration-count: 0; animation-fill-mode: forwards; }',
    'body.away :is(.b, .c) .d, body.away .e { animation-fill-mode: forwards; animation-iteration-count: 0; }',
    'body.away .half { animation-iteration-count: 0; }',
    'body.away .other { animation-iteration-count: 1; animation-fill-mode: forwards; }',
  ].join('\n'),
);
assert.deepStrictEqual(
  [...held].sort(),
  ['body.away .a', 'body.away .e', 'body.away :is(.b, .c) .d'].sort(),
  'both declarations, in any order, for each selector of a list; commas inside :is() stay in it',
);

// script: setInterval, by its period
const loops = (source: string) => scriptLoops('a.ts', source).map(s => `${s.kind}:${s.line}`);
assert.deepStrictEqual(loops('setInterval(tick, 250);'), ['interval:1']);
assert.deepStrictEqual(loops(`setInterval(tick, ${FAST_MS - 1});`), ['interval:1'], 'under the limit');
assert.deepStrictEqual(loops(`setInterval(tick, ${FAST_MS});`), [], 'a clock that ticks once a second is not counted');
assert.deepStrictEqual(loops('setInterval(tick, 60 * 60 * 1000);'), [], 'a product of numbers');
assert.deepStrictEqual(loops('setInterval(tick, 1_000 / 4);'), ['interval:1'], 'a quotient, and a separator');
assert.deepStrictEqual(loops('const HOUR = 60 * 60 * 1000;\nsetInterval(tick, HOUR);'), [], 'a const in the same file');
assert.deepStrictEqual(
  loops('const EVERY = 100;\nwindow.setInterval(tick, EVERY);'),
  ['interval:2'],
  'window.setInterval',
);
assert.deepStrictEqual(loops('setInterval(tick, period());'), ['interval:1'], 'a period that can’t be read');
assert.deepStrictEqual(
  loops("import { HOUR } from './x.ts';\nsetInterval(tick, HOUR);"),
  ['interval:2'],
  'nor an import',
);
assert.deepStrictEqual(loops('setInterval(tick);'), ['interval:1'], 'nor no period');
assert.deepStrictEqual(loops('setTimeout(tick, 50);'), [], 'a timeout runs once');

// script: animations that repeat forever, and frame loops
assert.deepStrictEqual(loops('el.animate(frames, { duration: 100, iterations: Infinity });'), ['animate:1']);
assert.deepStrictEqual(loops('el.animate(frames, { iterations: Number.POSITIVE_INFINITY });'), ['animate:1']);
assert.deepStrictEqual(loops('el.animate(frames, { duration: 100, iterations: 2 });'), [], 'two cycles');
assert.deepStrictEqual(loops('el.animate(frames, 120);'), [], 'a duration alone');
assert.deepStrictEqual(loops('el.animate(frames);'), []);
assert.deepStrictEqual(loops('el.animate(frames, opts);'), ['animate:1'], 'options that can’t be read');
assert.deepStrictEqual(loops('el.animate(frames, { ...base });'), ['animate:1']);
assert.deepStrictEqual(loops('new KeyframeEffect(el, frames, { iterations: Infinity });'), ['animate:1']);
assert.deepStrictEqual(
  loops('function step() {\n  move();\n  requestAnimationFrame(step);\n}'),
  ['frame:3'],
  'a frame loop that schedules itself',
);
assert.deepStrictEqual(loops('requestAnimationFrame(() => measure());'), [], 'a frame that only waits to measure');

// SVG
assert.deepStrictEqual(
  svgLoops(
    'a.ts',
    'const a = `<animate dur="5s" repeatCount="indefinite"/>`;\nconst b = `<animate repeatCount="2"/>`;',
  ).map(s => s.line),
  [1],
);
assert.deepStrictEqual(
  svgLoops('a.ts', "// repeatCount='indefinite' loops").length,
  0,
  'a comment is not an animation',
);
assert.deepStrictEqual(svgLoops('a.ts', "a.setAttribute('repeatCount', 'indefinite');").length, 1);

// judging: resting, allowed, left out, and what is stale
const css = [
  '.p { animation: wobble 8s infinite; }',
  '.q { animation: dots 1s infinite; }',
  '.r { animation: blink 1s infinite; }',
  'body.away .p { animation-iteration-count: 0; animation-fill-mode: forwards; }',
].join('\n');
const rests: Rest[] = [{ name: 'wobble', kind: 'name', rules: ['body.away .p'] }];
const found = cssLoops('web/style.css', css);
const dots: Allowed = { kind: 'css', file: 'web/style.css', match: 'dots', reason: 'the dots while Myra works' };

let v = judge(found, [dots], css, rests);
assert.deepStrictEqual(
  v.unlisted.map(s => s.key),
  ['blink'],
  'what neither rests nor is allowed is left out',
);
assert.deepStrictEqual([v.resting, v.allowed, v.staleAllowed.length, v.staleRests.length], [1, 1, 0, 0]);

v = judge(found, [dots, { ...dots, match: 'gone' }], css, rests);
assert.deepStrictEqual(
  v.staleAllowed.map(a => a.match),
  ['gone'],
  'an entry that matches nothing is stale, so the list can’t keep a reason for something that has gone',
);

v = judge(found, [dots, { ...dots, match: 'wobble' }], css, rests);
assert.deepStrictEqual(
  v.staleAllowed.map(a => a.match),
  ['wobble'],
  'an entry for something that already rests is stale: one place says what it does',
);

v = judge(found, [dots], css.replace('body.away .p', 'body.away .other'), rests);
assert.strictEqual(v.staleRests.length, 1, 'a table entry whose body.away rule has been deleted fails');
assert.match(v.staleRests[0]?.why ?? '', /body\.away \.p/);

v = judge(found, [dots], css.replace('animation-fill-mode: forwards', 'animation-fill-mode: none'), rests);
assert.strictEqual(v.staleRests.length, 1, 'and so does one whose rule no longer holds it still');

const renamed = css.replace('wobble', 'other');
v = judge(cssLoops('web/style.css', renamed), [dots], renamed, rests);
assert.strictEqual(v.staleRests.length, 1, 'a table entry that no repeating animation uses fails');

v = judge(
  [...found, ...scriptLoops('src/web/a.ts', 'setInterval(tick, 250);')],
  [dots, { kind: 'interval', file: 'src/web/a.ts', match: 'setInterval(tick, 250)', reason: 'ends with the tour' }],
  css,
  rests,
);
assert.deepStrictEqual(
  v.unlisted.map(s => s.key),
  ['blink'],
  'a script source is allowed by a piece of its line, in its file',
);
v = judge(
  scriptLoops('src/web/b.ts', 'setInterval(tick, 250);'),
  [{ kind: 'interval', file: 'src/web/a.ts', match: 'setInterval(tick, 250)', reason: 'ends with the tour' }],
  css,
  [],
);
assert.strictEqual(v.unlisted.length, 1, 'another file does not borrow the reason');

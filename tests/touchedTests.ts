// tools/touched-tests.ts on diffs and test sources written by hand, with no app: which class and id names a changed line
// carries from CSS, HTML and the script that builds markup (added and removed lines alike, comments and generated, test
// and tool files left out), which classes and ids share an element, and which tests name a touched name, through the
// helpers they import and never through a comment, a property read or a longer name.
import assert from 'node:assert';
import { namesIn, partners, testsNaming } from '../tools/touched-tests.ts';

// a unified diff of one file from its lines: ' ' for one that stayed, '-' for one that went, '+' for one that came
function diff(file: string, ...lines: string[]): string {
  const old = lines.filter(l => l[0] !== '+').length;
  const now = lines.filter(l => l[0] !== '-').length;
  const head = [`diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, `@@ -1,${old} +1,${now} @@`];
  return `${[...head, ...lines].join('\n')}\n`;
}

// biome-ignore lint/suspicious/noTemplateCurlyInString: a line of script that builds markup, with its substitution
const BUILDS_CARD = '+  el.innerHTML = `<div class="card ${type} pick" id="box-${n}"><i id="icon"></i></div>`;';
// biome-ignore lint/suspicious/noTemplateCurlyInString: a line of script that builds markup, with its substitution
const QUERIES_TAB = '+  all.querySelectorAll(`.tab-${n} .qa-fixed`);';
// biome-ignore lint/suspicious/noTemplateCurlyInString: a line of script that builds markup, with its substitution
const BUILDS_ROW = 'el.innerHTML = `<p class="row ${x}" id="r-${n}">`;';
// biome-ignore lint/suspicious/noTemplateCurlyInString: a line of script that builds markup, with its substitution
const DEEP_SOURCE = 'export const s = `#deep ${x}`;';

const names = (text: string) => [...namesIn(text)].sort();
const css = (...lines: string[]) => names(diff('web/style.css', ...lines));
const html = (...lines: string[]) => names(diff('web/index.html', ...lines));
const ts = (...lines: string[]) => names(diff('src/web/cards/x.ts', ...lines));

// CSS: the selectors, not the declarations
assert.deepStrictEqual(css('+.set-tabs-band, #settings .set-body { color: red; }'), [
  'set-body',
  'set-tabs-band',
  'settings',
]);
assert.deepStrictEqual(
  css('-.gone > #old-id {', '+.here:not(.there) {'),
  ['gone', 'here', 'old-id', 'there'],
  'removed lines count',
);
assert.deepStrictEqual(css('+.card:hover,', '+  transition: opacity .2s,', '+  color: #fff;', '+  --x: #abc;'), [
  'card',
]);
assert.deepStrictEqual(
  css('+.a { color: #fff; margin: 0.5em; background: url(x.png) }'),
  ['a'],
  'a colour or a number is no name',
);
assert.deepStrictEqual(
  css('+[data-tab="about"] .row[href$=".pdf"] {'),
  ['row'],
  'an attribute selector names no class',
);
assert.deepStrictEqual(css('+.a { x: y } .b { x: y }'), ['a', 'b'], 'two rules on a line');
assert.deepStrictEqual(css('+@media (max-width: 600px) { .narrow { x: y } }', '+@keyframes spin {'), ['narrow']);
assert.deepStrictEqual(css('+/* the .noted #nothing */ .shown { a: b }'), ['shown'], 'a comment names nothing');
assert.deepStrictEqual(
  css(' /* about .ctx-name', '+   and .inside-name', ' */', '+.after-name {'),
  ['after-name'],
  'a comment that began on a line that did not change',
);
assert.deepStrictEqual(
  css('-/* gone .noted */ .old-rule { a: b }'),
  ['old-rule'],
  'a comment on a removed line names nothing',
);
assert.deepStrictEqual(
  css('-- .fake-header {'),
  ['fake-header'],
  'a removed line that looks like a file header is a line',
);

// HTML: class and id attributes
assert.deepStrictEqual(html('+<div class="seg set-tabs" id="setTabs" data-x="y">'), ['seg', 'set-tabs', 'setTabs']);
assert.deepStrictEqual(html(`-<b class='single'>`, '+<!-- class="in-comment" --><i id="real">'), ['real', 'single']);

// script: the markup it builds and the elements it looks up
assert.deepStrictEqual(
  ts(BUILDS_CARD),
  ['card', 'icon', 'pick'],
  'a name next to an interpolation is only part of one',
);
assert.deepStrictEqual(
  ts(
    "+  el.classList.add('a-one', 'a-two');",
    "-  b.classList.toggle('b-on', ok);",
    '+  c.classList.contains(`c-on`);',
    "+  d.classList.remove('d-off');",
  ),
  ['a-one', 'a-two', 'b-on', 'c-on', 'd-off'],
);
assert.deepStrictEqual(
  ts(
    "+  $('openBtn').hidden = true;",
    "+  document.getElementById('byId');",
    "+  rh.id = 'handleId';",
    '+  card.id = id;',
    "+  page.$('nope');",
  ),
  ['byId', 'handleId', 'openBtn'],
);
assert.deepStrictEqual(
  ts(
    `+  host.querySelector<HTMLElement>('.q-one > #q-id[data-x="y"]');`,
    "+  t.closest('.cl-one');",
    "+  t.matches('#m-id.m-class');",
    QUERIES_TAB,
  ),
  ['cl-one', 'm-class', 'm-id', 'q-id', 'q-one', 'qa-fixed'],
);
assert.deepStrictEqual(
  ts(
    "+  d.className = 'tray-item hot';",
    "+  Object.assign(document.createElement('div'), { className: 'kb-heads' });",
  ),
  ['hot', 'kb-heads', 'tray-item'],
);
assert.deepStrictEqual(
  ts(
    '+  // the .commented-out #gone',
    '+  $("live"); // the .trailing note',
    ' /**',
    '+ * a .doc-comment name',
    ' */',
    " $('context')",
  ),
  ['live'],
  'comments and lines that did not change name nothing',
);
assert.deepStrictEqual(
  ts("+  page.on('click', () => { card.text = 'x'; });", '+  const v = foo.bar.baz;'),
  [],
  'a property read is no name',
);

// which files count, and several in one diff
const noisy = '+.carried { a: b }';
for (const file of [
  'web/themes.css',
  'tests/x.ts',
  'tools/y.ts',
  'web/dist/app.js',
  'src/host/main.ts',
  'web/vendor/lib.js',
  'src/web/x.css',
])
  assert.deepStrictEqual(names(diff(file, noisy)), [], `${file} is left out`);
assert.deepStrictEqual(
  names(diff('web/style.css', noisy) + diff('tests/z.ts', noisy) + diff('web/index.html', '+<i id="two">')),
  ['carried', 'two'],
);
assert.deepStrictEqual(
  names('--- a/web/old.css\n+++ /dev/null\n@@ -1,1 +0,0 @@\n-.deleted-rule { a: b }\n'),
  ['deleted-rule'],
  'a deleted file names what it had',
);
assert.deepStrictEqual(
  names('--- /dev/null\n+++ b/web/new.css\n@@ -0,0 +1,1 @@\n+.added-rule { a: b }\n'),
  ['added-rule'],
  'a new file names what it has',
);

// the classes and ids that share an element, in either order and across the markup in script
const together = partners([
  '<div class="seg set-tabs" id="setTabs" role="tablist">',
  '<i id="solo"></i> <b class="alone"></b>',
  '<a id="first" class="second third">',
  BUILDS_ROW,
]);
assert.deepStrictEqual([...(together.get('set-tabs') ?? [])], ['setTabs']);
assert.deepStrictEqual([...(together.get('setTabs') ?? [])].sort(), ['seg', 'set-tabs']);
assert.deepStrictEqual([...(together.get('first') ?? [])].sort(), ['second', 'third']);
for (const lone of ['solo', 'alone', 'row'])
  assert.strictEqual(together.has(lone), false, `${lone} shares an element with nothing`);

// which tests name them
const files = {
  'tests/a.ts': [
    "import { launch } from './support/launch.ts';",
    'await page.click(\'#setTabs [data-tab="about"]\');',
    "const n = await page.$$eval('.set-row', x => x.length);",
    "page.on('close', () => {});",
  ].join('\n'),
  'tests/b.ts': "import { kit } from './support/kit.ts';\nconsole.log('b');",
  'tests/c.ts': [
    "// the '.commented-class' is only in a comment",
    "const x = { type: 'note' };",
    'const el = document.getElementById("setAuto");',
    `const html = '<div class="card hot" id="frame">';`,
    "list.classList.contains('on');",
    'const t = page.text();',
    "const long = '.set-row-x';",
  ].join('\n'),
  'tests/d.ts': 'const m = await import("./support/deep.ts");',
  'tests/e.ts': "import './support/cycA.ts';",
  'tests/f.ts': "console.log('names nothing');",
  'tests/support/launch.ts': "export const grid = '#grid';",
  'tests/support/kit.ts': "import { inner } from './inner.ts';\nexport const sel = '.kit-class';",
  'tests/support/inner.ts': 'export const s = "inner-id";',
  'tests/support/deep.ts': DEEP_SOURCE,
  'tests/support/cycA.ts': "import './cycB.ts';",
  'tests/support/cycB.ts': "import './cycA.ts';\nexport const s = '.cyc-name';",
  'tests/support/unused.ts': "export const s = '.set-row';",
};
const touched = new Set([
  'setTabs',
  'set-row',
  'kit-class',
  'inner-id',
  'deep',
  'commented-class',
  'note',
  'setAuto',
  'card',
  'hot',
  'frame',
  'on',
  'grid',
  'text',
  'cyc-name',
]);
const hits = testsNaming(touched, files);
const shown = (test: string) => {
  const hit = hits.get(test);
  return hit && { names: hit.names, via: Object.fromEntries(hit.via) };
};
assert.deepStrictEqual([...hits.keys()], ['tests/a.ts', 'tests/b.ts', 'tests/c.ts', 'tests/d.ts', 'tests/e.ts']);
assert.deepStrictEqual(shown('tests/a.ts'), {
  names: ['set-row', 'setTabs'],
  via: { 'tests/support/launch.ts': ['grid'] },
});
assert.deepStrictEqual(
  shown('tests/b.ts'),
  { names: [], via: { 'tests/support/inner.ts': ['inner-id'], 'tests/support/kit.ts': ['kit-class'] } },
  'a helper through a helper counts',
);
assert.deepStrictEqual(
  shown('tests/c.ts'),
  { names: ['card', 'frame', 'hot', 'note', 'on', 'setAuto'], via: {} },
  'a string, a class or id attribute and a lookup count; a comment, a property read and a longer name do not',
);
assert.deepStrictEqual(
  shown('tests/d.ts'),
  { names: [], via: { 'tests/support/deep.ts': ['deep'] } },
  'a dynamic import counts',
);
assert.deepStrictEqual(
  shown('tests/e.ts'),
  { names: [], via: { 'tests/support/cycB.ts': ['cyc-name'] } },
  'helpers that import each other end',
);
assert.strictEqual(hits.has('tests/support/unused.ts'), false, 'a helper is no test');
assert.strictEqual(testsNaming(new Set(), files).size, 0, 'nothing touched lists nothing');

console.log('TOUCHED TESTS OK');

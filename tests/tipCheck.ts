// What tools/tip-check.ts finds, with no app: a title attribute, an SVG <title>, a title set through setAttribute and an
// element's title property, and what it leaves alone (an iframe's name, a record's title, the document's title).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { domTitleHits, svgTitles, textHits, titleAttributeCalls, titleAttributes } from '../tools/tipScan.ts';
import { checks } from './support/checks.ts';

const c = checks();

await c.check('a title attribute on a button is a hit, on its line', () => {
  const hits = titleAttributes('a.ts', 'const x = 1;\nconst m = `<button class="b"\n  title="Save">x</button>`;');
  assert.deepEqual(hits, [{ line: 3, what: 'title= on <button>' }]);
});

await c.check('an iframe title is its name, not a tooltip', () => {
  assert.deepEqual(titleAttributes('a.ts', '`<iframe src="x" title="Preview"></iframe>`'), []);
  assert.deepEqual(titleAttributes('a.html', '<IFRAME title="Preview"></IFRAME>'), []);
});

await c.check('a title built into a string and spliced into a tag is a hit', () => {
  const hits = titleAttributes('a.ts', 'const title = tip ? ` title="${tip}"` : \'\';');
  assert.equal(hits.length, 1);
});

await c.check('lookalikes are not hits', () => {
  const text = '`<button data-title="x" aria-title="y" data-tip="z">${title}</button>`';
  assert.deepEqual(titleAttributes('a.ts', text), []);
  assert.deepEqual(textHits('a.ts', 'const o = { title: 1 };\nconst t = card.title;'), []);
});

await c.check('a comment that quotes a tag is not a hit, and keeps the line count', () => {
  const text = '// <button title="x">\n/* <b title="y"> */\n * <i title="z">\n`<b title="w">`';
  assert.deepEqual(titleAttributes('a.ts', text), [{ line: 4, what: 'title= on <b>' }]);
  assert.equal(titleAttributes('a.html', '<!-- <b title="x"> -->\n<i title="y">')[0]?.line, 2);
});

await c.check('an SVG title is a hit, the document title in the head is not', () => {
  assert.deepEqual(svgTitles('a.ts', '`<svg><title>Close</title></svg>`'), [{ line: 1, what: 'SVG <title>' }]);
  assert.deepEqual(svgTitles('index.html', '<head>\n<title>Fenmyr</title>\n</head>\n<body></body>'), []);
  assert.equal(svgTitles('index.html', '<head><title>F</title></head>\n<svg><title>x</title></svg>')[0]?.line, 2);
});

await c.check('setAttribute and toggleAttribute of title are hits, removeAttribute is not', () => {
  assert.equal(titleAttributeCalls('a.ts', "el.setAttribute('title', t);").length, 1);
  assert.equal(titleAttributeCalls('a.ts', 'el.toggleAttribute( "title", on);').length, 1);
  assert.deepEqual(titleAttributeCalls('a.ts', "el.removeAttribute('title');\nel.setAttribute('data-tip', t);"), []);
});

const SOURCE = [
  'declare const el: HTMLButtonElement;',
  'declare const maybe: HTMLElement | null;',
  'declare const frame: HTMLIFrameElement;',
  'declare const card: { title: string };',
  "el.title = 'x';", // 5
  'const read = el.title;', // 6
  'const viaMaybe = maybe?.title;', // 7
  "frame.title = 'x';",
  "card.title = 'x';",
  "document.title = 'x';",
  'const named = { title: read, viaMaybe };',
  "el['title'] = 'x';", // 12
  'export { named };',
].join('\n');

await c.check('an element .title is a hit, a record, a document and an iframe are not', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tipcheck-'));
  try {
    const file = path.join(dir, 'probe.ts');
    fs.writeFileSync(file, SOURCE);
    const { options } = ts.convertCompilerOptionsFromJson({ lib: ['dom', 'es2022'], types: [], noEmit: true }, dir);
    const program = ts.createProgram({ rootNames: [file], options });
    const lines = domTitleHits(program, [file]).map(h => h.line);
    assert.deepEqual(lines, [5, 6, 7, 12]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

c.done();

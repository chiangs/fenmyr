// A fenced block in a doc's Markdown becomes the editor's code block: its lines as they are (spaces, blank lines, characters
// HTML would read as tags), the language kept as a class, a block the text ends inside running to the end, and the text
// around it as it was. The Design tokens card Myra writes holds its CSS and JSON this way.
import assert from 'node:assert';
import { mdToHTML } from '../src/web/docs/docText.ts';

assert.strictEqual(
  mdToHTML('Before\n\n```css\n:root {\n  --a: 1;\n\n  --b: "<x>";\n}\n```\n\nAfter'),
  '<p>Before</p><pre><code class="language-css">:root {\n  --a: 1;\n\n  --b: &quot;&lt;x&gt;&quot;;\n}</code></pre><p>After</p>',
  'a block keeps its lines, and the text before and after is read as before',
);
assert.strictEqual(mdToHTML('```\nplain\n```'), '<pre><code>plain</code></pre>', 'no language, no class');
assert.strictEqual(
  mdToHTML('```json {"a": 1}\n{}\n```'),
  '<pre><code class="language-json">{}</code></pre>',
  'the language is the first word after the fence',
);
assert.strictEqual(
  mdToHTML('```c++"><script>\nx\n```'),
  '<pre><code>x</code></pre>',
  'a language is only word characters and dashes, so it can’t break out of the class',
);
assert.strictEqual(
  mdToHTML('- one\n```\n# not a heading\n- not a list\n**not bold**\n```\n- two'),
  '<ul><li><p>one</p></li></ul><pre><code># not a heading\n- not a list\n**not bold**</code></pre><ul><li><p>two</p></li></ul>',
  'a list ends at a block and starts again after it, and nothing inside is read as Markdown',
);
assert.strictEqual(
  mdToHTML('```css\n:root {}'),
  '<pre><code class="language-css">:root {}</code></pre>',
  'a block the text ends inside runs to the end',
);
assert.strictEqual(mdToHTML('```\n```'), '<pre><code></code></pre>', 'an empty block');
assert.strictEqual(mdToHTML('use `code` here'), '<p>use <code>code</code> here</p>', 'inline code is as it was');
console.log('docFence: ok');

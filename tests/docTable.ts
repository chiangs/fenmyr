// A pipe table in a doc's Markdown becomes the editor's table: a head row and the rows after it, each cell holding its own
// words read as the rest of the doc is (bold, italic, code), and nothing in a cell read as markup. A process's spec, which
// a doc card holds when it is put on the board, is mostly tables, written with a backslash before any \, | or < in a name.
// No app runs.
import assert from 'node:assert';
import { mdToHTML } from '../src/web/docs/docText.ts';

assert.strictEqual(
  mdToHTML('Before\n\n| Name | Role |\n| --- | --- |\n| Sam | Employee |\n| Priya | **Manager** |\n\nAfter'),
  '<p>Before</p><table><tbody><tr><th><p>Name</p></th><th><p>Role</p></th></tr><tr><td><p>Sam</p></td><td><p>Employee</p></td></tr><tr><td><p>Priya</p></td><td><p><strong>Manager</strong></p></td></tr></tbody></table><p>After</p>',
  'a head, its rows, and the text around the table as it was',
);
assert.strictEqual(
  mdToHTML('| a | b\n| :-: | --:\n| 1 | 2'),
  '<table><tbody><tr><th><p>a</p></th><th><p>b</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></tbody></table>',
  'a pipe at the end of a row is optional, and the separator may be aligned',
);
assert.strictEqual(
  mdToHTML('| Who |\n| --- |\n| Sam |'),
  '<table><tbody><tr><th><p>Who</p></th></tr><tr><td><p>Sam</p></td></tr></tbody></table>',
  'one column',
);
assert.strictEqual(
  mdToHTML('| A | B | C |\n| --- | --- | --- |\n| 1 |  |'),
  '<table><tbody><tr><th><p>A</p></th><th><p>B</p></th><th><p>C</p></th></tr><tr><td><p>1</p></td><td><p></p></td><td><p></p></td></tr></tbody></table>',
  'an empty cell is an empty cell, and a short row is made up to the head’s width',
);
assert.strictEqual(
  mdToHTML('| Name | Note |\n| --- | --- |\n| A \\| B | 1 \\< 2 \\\\ <b>x</b> |'),
  '<table><tbody><tr><th><p>Name</p></th><th><p>Note</p></th></tr><tr><td><p>A | B</p></td><td><p>1 &lt; 2 \\ &lt;b&gt;x&lt;/b&gt;</p></td></tr></tbody></table>',
  'an escaped pipe stays in its cell, the escapes the spec writes come off, and a tag is text',
);
assert.strictEqual(
  mdToHTML('| not a table |\n\nnor this | one'),
  '<p>| not a table |</p><p>nor this | one</p>',
  'a line with pipes and no separator row after it is a paragraph, as it was',
);
assert.strictEqual(
  mdToHTML('---\n| a |\n| - |\n| b |\n- list'),
  '<hr><table><tbody><tr><th><p>a</p></th></tr><tr><td><p>b</p></td></tr></tbody></table><ul><li><p>list</p></li></ul>',
  'a divider is not a separator row, and a table ends where its lines stop starting with a pipe',
);
console.log('docTable: ok');

// Reads the markdown that specOf writes, and only that: `#` and `##` headings, paragraphs, `-` lists whose items may carry
// indented lines of their own, and tables of `|` rows with a `---` line under the head. A backslash makes the character
// after it plain text (`\|`, `\\`, `\<`), which is how specOf keeps a name from ending a cell or opening a tag. Nothing is
// ever read as HTML: the blocks hold plain strings for React to draw as text.

export type Block =
  | { kind: 'heading'; level: 1 | 2; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: { text: string; more: string[] }[] }
  | { kind: 'table'; head: string[]; rows: string[][] };

const plain = (s: string): string => s.replace(/\\(.)/g, '$1');

// the cells of one `| a | b |` row, split at each pipe that no backslash is in front of
function cells(line: string): string[] {
  const out: string[] = [];
  let cell = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i);
    if (ch === '\\' && i + 1 < line.length) cell += line.charAt(++i);
    else if (ch === '|') {
      out.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  // what came before the first pipe is nothing, and what came after the last, nothing
  return out.slice(1);
}

const isRule = (row: string[]): boolean => row.length > 0 && row.every(c => /^-+$/.test(c));

const startsBlock = (line: string): boolean =>
  line.trim() === '' || line.startsWith('|') || line.startsWith('- ') || /^#{1,2} /.test(line);

export function readMarkdown(text: string): Block[] {
  const lines = text.split('\n');
  const blocks: Block[] = [];
  let at = 0;
  // the lines from `at` on that `keep` holds of, up to the first that it doesn't
  const run = (keep: (line: string) => boolean): string[] => {
    const rest = lines.slice(at);
    const end = rest.findIndex(l => !keep(l));
    return end === -1 ? rest : rest.slice(0, end);
  };
  while (at < lines.length) {
    const line = lines[at] ?? '';
    const heading = /^(#{1,2}) (.*)$/.exec(line);
    if (line.trim() === '') {
      at++;
    } else if (heading) {
      blocks.push({ kind: 'heading', level: heading[1] === '#' ? 1 : 2, text: plain(heading[2] ?? '') });
      at++;
    } else if (line.startsWith('|')) {
      const rows = run(l => l.startsWith('|')).map(cells);
      const [head = [], ...body] = rows;
      blocks.push({ kind: 'table', head, rows: body.filter(r => !isRule(r)) });
      at += rows.length;
    } else if (line.startsWith('- ')) {
      const taken = run(l => l.startsWith('- ') || l.startsWith('  '));
      const items: { text: string; more: string[] }[] = [];
      for (const l of taken) {
        if (l.startsWith('- ')) items.push({ text: plain(l.slice(2)), more: [] });
        else items.at(-1)?.more.push(plain(l.trim()));
      }
      blocks.push({ kind: 'list', items });
      at += taken.length;
    } else {
      const taken = run(l => !startsBlock(l));
      blocks.push({ kind: 'paragraph', text: taken.map(l => plain(l.trim())).join(' ') });
      at += taken.length;
    }
  }
  return blocks;
}

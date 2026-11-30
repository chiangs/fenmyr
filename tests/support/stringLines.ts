import ts from 'typescript';

// What a line's quotes hold, with the escapes read as they are written: "\n" is a space and "\'" is "'"
const unescaped = (raw: string) => raw.replace(/\\[nrt]/g, ' ').replace(/\\(.)/g, '$1');

/** The lines of a TypeScript file with everything blanked but the words inside its quotes and templates, so a test can read
 *  what a person or a model is told without the code and comments around it. A line keeps its number, so a test can name
 *  `prompts.ts:12`; a template that runs over several lines gives each of them its own words, and what a `${}` holds is left
 *  out. */
export function stringLines(source: string): string[] {
  const file = ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true),
    lines: string[] = source.split('\n').map(() => '');
  // the quote, backtick, "}" or "${" that opens or closes each kind of piece is not part of its words
  const trim = (node: ts.Node): [open: number, close: number] | undefined => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [1, 1];
    if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node)) return [1, 2];
    if (ts.isTemplateTail(node)) return [1, 1];
    return undefined;
  };
  const visit = (node: ts.Node) => {
    const cut = trim(node);
    if (cut) {
      const from = node.getStart(file) + cut[0],
        first = file.getLineAndCharacterOfPosition(from).line;
      unescaped(source.slice(from, node.end - cut[1]))
        .split('\n')
        .forEach((text, i) => {
          lines[first + i] = (lines[first + i] ?? '') + text;
        });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return lines;
}

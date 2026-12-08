// Finds the lines in a source file over 120 characters, for the budget, so a file is kept under the 400-line cap
// by splitting it rather than by joining its lines. 120 is Biome's lineWidth (biome.json): the formatter breaks any
// code it can at that width, so a long line it leaves is one it could not break, and the count never fights it.
// What makes a line long and is not counted: a comment, a regular expression, and the words of a string or template
// that is not markup (a message, a prompt for a model, a URL), since breaking those changes the words or helps nobody.
// Markup is counted with the code around it: several elements written on one line is the squeeze this count is for,
// and a template can be broken between elements. Markup here is a closing tag or a tag with an attribute, so words
// that name a placeholder (<why>, <file>, <body>) stay words. A line counts when what is left of it after taking those
// out is over 120, measured in characters (code points), as Biome measures.
import ts from 'typescript';

export const LINE_WIDTH = 120;
const ELEMENT = /<\/[a-zA-Z][\w-]*\s*>|<[a-zA-Z][\w-]*\s[^<>]*=|<!doctype/i;

const width = (s: string) => [...s].length;

/** The 1-based numbers of the lines that count. `prose`: every literal in the file is words, even one that looks like
 *  markup, as in a prompt for a model. */
export function findLongLines(sf: ts.SourceFile, prose = false): number[] {
  const text = sf.text;
  const isMarkup = (words: string) => !prose && ELEMENT.test(words);
  const free: [number, number][] = [];
  const seen = new Set<number>();
  const comments = (ranges: ts.CommentRange[] | undefined) => {
    for (const r of ranges ?? []) {
      if (seen.has(r.pos)) continue;
      seen.add(r.pos);
      free.push([r.pos, r.end]);
    }
  };
  const visit = (node: ts.Node) => {
    comments(ts.getLeadingCommentRanges(text, node.getFullStart()));
    comments(ts.getTrailingCommentRanges(text, node.getEnd()));
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (!isMarkup(node.text)) free.push([node.getStart(sf), node.getEnd()]);
      return;
    }
    if (ts.isRegularExpressionLiteral(node)) {
      free.push([node.getStart(sf), node.getEnd()]);
      return;
    }
    if (ts.isTemplateExpression(node)) {
      const words = [node.head.text, ...node.templateSpans.map(s => s.literal.text)].join('');
      if (!isMarkup(words))
        for (const part of [node.head, ...node.templateSpans.map(s => s.literal)])
          free.push([part.getStart(sf), part.getEnd()]);
    }
    for (const child of node.getChildren(sf)) visit(child);
  };
  visit(sf);

  const long: number[] = [];
  let start = 0;
  text.split('\n').forEach((line, i) => {
    const end = start + line.length;
    if (width(line) > LINE_WIDTH) {
      let freeWidth = 0;
      for (const [a, b] of free) {
        const lo = Math.max(a, start),
          hi = Math.min(b, end);
        if (lo < hi) freeWidth += width(text.slice(lo, hi));
      }
      if (width(line) - freeWidth > LINE_WIDTH) long.push(i + 1);
    }
    start = end + 1;
  });
  return long;
}

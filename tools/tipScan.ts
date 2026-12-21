// The scanners behind tools/tip-check.ts. A tooltip is `data-tip`, so these find the ones that draw the browser's own:
// a `title` attribute in markup, an SVG `<title>`, `setAttribute('title', …)` and an element's `title` property. The
// first three read text; the property needs types, since `card.title` and `el.title` read the same in the source.
import ts from 'typescript';

export type Hit = { line: number; what: string };
export type FileHit = Hit & { file: string };

// an iframe's title is its accessible name, not a tooltip
const NAME_ONLY_TAGS = new Set(['iframe']);

const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

// Comments may quote a tag, so they are blanked with their line ends kept, which keeps every line number.
function withoutComments(fileName: string, text: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, ' ');
  if (fileName.endsWith('.html')) return text.replace(/<!--[\s\S]*?-->/g, blank);
  return text.replace(/^[ \t]*(\/\/.*|\/?\*.*)$/gm, blank);
}

const TAG_WITH_TITLE = /<([a-zA-Z][\w-]*)\b[^<>]*?\stitle=/g;
const SVG_TITLE = /<title[\s>]/g;
const TITLE_ATTRIBUTE_CALL = /\b(setAttribute|toggleAttribute)\(\s*(['"])title\2/g;

// A `title=` that no tag around it owns, such as ` title="${tip}"` built into a string and spliced into a tag later
const LOOSE_TITLE = /(?<=[\s`'"])title=(?=["'`$])/g;

export function titleAttributes(fileName: string, text: string): Hit[] {
  const code = withoutComments(fileName, text);
  const owned = new Set<number>();
  const hits: Hit[] = [];
  for (const m of code.matchAll(TAG_WITH_TITLE)) {
    const at = m.index + m[0].length - 'title='.length;
    owned.add(at);
    if (!NAME_ONLY_TAGS.has((m[1] ?? '').toLowerCase()))
      hits.push({ line: lineAt(code, at), what: `title= on <${m[1]}>` });
  }
  for (const m of code.matchAll(LOOSE_TITLE))
    if (!owned.has(m.index)) hits.push({ line: lineAt(code, m.index), what: 'title= in a built attribute' });
  return hits.sort((x, y) => x.line - y.line);
}

// The page's own `<title>` sits in the head, which is not an SVG one.
export function svgTitles(fileName: string, text: string): Hit[] {
  const code = withoutComments(fileName, text);
  const head = fileName.endsWith('.html') ? /<head[\s>][\s\S]*?<\/head>/i.exec(code) : null;
  const inHead = (i: number) => head !== null && i >= head.index && i < head.index + head[0].length;
  return [...code.matchAll(SVG_TITLE)]
    .filter(m => !inHead(m.index))
    .map(m => ({ line: lineAt(code, m.index), what: 'SVG <title>' }));
}

export function titleAttributeCalls(fileName: string, text: string): Hit[] {
  const code = withoutComments(fileName, text);
  return [...code.matchAll(TITLE_ATTRIBUTE_CALL)].map(m => ({
    line: lineAt(code, m.index),
    what: `${m[1]}('title')`,
  }));
}

export function textHits(fileName: string, text: string): Hit[] {
  const markup = [...titleAttributes(fileName, text), ...svgTitles(fileName, text)];
  return fileName.endsWith('.html') ? markup : [...markup, ...titleAttributeCalls(fileName, text)];
}

// `title` declared on lib.dom's HTMLElement, and so read by every element that is not a document or a record of ours
function isElementTitle(program: ts.Program, symbol: ts.Symbol): boolean {
  return (symbol.declarations ?? []).some(
    d =>
      program.isSourceFileDefaultLibrary(d.getSourceFile()) &&
      ts.isPropertySignature(d) &&
      ts.isInterfaceDeclaration(d.parent) &&
      d.parent.name.text === 'HTMLElement',
  );
}

function isFrame(checker: ts.TypeChecker, receiver: ts.Expression): boolean {
  const type = checker.getTypeAtLocation(receiver);
  const parts = type.isUnion() ? type.types : [type];
  const named = parts.filter(t => !(t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)));
  return named.length > 0 && named.every(t => t.symbol?.name === 'HTMLIFrameElement');
}

export function domTitleHits(program: ts.Program, files: string[]): FileHit[] {
  const checker = program.getTypeChecker();
  const hits: FileHit[] = [];
  for (const file of files) {
    const sf = program.getSourceFile(file);
    if (!sf) continue;
    const visit = (n: ts.Node) => {
      const access = ts.isPropertyAccessExpression(n)
        ? { receiver: n.expression, name: n.name }
        : ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression)
          ? { receiver: n.expression, name: n.argumentExpression }
          : undefined;
      if (access && access.name.text === 'title' && !isFrame(checker, access.receiver)) {
        const symbol = checker.getSymbolAtLocation(access.name);
        if (symbol && isElementTitle(program, symbol)) {
          const line = sf.getLineAndCharacterOfPosition(access.name.getStart(sf)).line + 1;
          hits.push({ file, line, what: 'element .title' });
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return hits;
}

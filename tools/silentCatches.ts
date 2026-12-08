// Finds the errors that src/ swallows without saying why, for the budget. A catch that does nothing, or a promise handler
// that does nothing, hides a failure from the person and from the log, so each one is a choice somebody wrote down. The
// reason sits on the line directly above the `catch` (the last line of the try's body) or above the handler, with the
// reason after the colon. A reason too long for a line continues on the comment lines below the marker:
//   try {
//     localStorage.setItem(KEY, value);
//     // ignores on purpose: storage can be full or blocked; the setting stays in memory for this session
//   } catch {}
//
// Counted: a `catch` block with no statement (empty, or only comments), and a handler given to `.catch(f)` or as the
// second argument of `.then(g, f)` whose body is an empty block, `undefined` or `void 0`. Not counted: a catch that
// returns a fallback, logs or says something, since it handles the error. A comment with nothing after the colon
// excuses nothing.
import ts from 'typescript';

export const MARKER = 'ignores on purpose';
const MARKER_LINE = new RegExp(`^\\s*//\\s*${MARKER}\\b:?\\s*(.*?)\\s*$`);
const COMMENT_LINE = /^\s*\/\//;

export type Found = { silent: number[]; bareMarkers: number[] };

const doesNothing = (handler: ts.Node | undefined): boolean => {
  if (!handler || !(ts.isArrowFunction(handler) || ts.isFunctionExpression(handler))) return false;
  const { body } = handler;
  if (ts.isBlock(body)) return body.statements.length === 0;
  return (ts.isIdentifier(body) && body.text === 'undefined') || ts.isVoidExpression(body);
};

export function findSilentCatches(sf: ts.SourceFile): Found {
  const lines = sf.text.split('\n');
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  // the comment lines in a row directly above a line, any of which may hold the reason
  const reasonAbove = (line: number) => {
    for (let i = line - 2; i >= 0 && COMMENT_LINE.test(lines[i] ?? ''); i--)
      if (MARKER_LINE.exec(lines[i] ?? '')?.[1]) return true;
    return false;
  };
  const silent: number[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCatchClause(n) && n.block.statements.length === 0) {
      if (!reasonAbove(lineOf(n))) silent.push(lineOf(n));
    } else if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const name = n.expression.name.text;
      const handler = name === 'catch' ? n.arguments[0] : name === 'then' ? n.arguments[1] : undefined;
      if (handler && doesNothing(handler) && !reasonAbove(lineOf(handler))) silent.push(lineOf(handler));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  const bareMarkers = lines.flatMap((text, i) => (MARKER_LINE.exec(text)?.[1] === '' ? [i + 1] : []));
  return { silent, bareMarkers };
}

// Finds the JavaScript motion in a renderer file that has no written reason, for the budget. CSS is the default for
// motion (DESIGN.md); a loop in script is for physics that keeps its velocity, values that follow the pointer and
// drawing on a canvas, and says so on the line above it, with the reason after the colon:
//   // animates in JS: the spring keeps its velocity when a second click interrupts it
// A comment with nothing after the colon excuses nothing.
//
// Counted: a call to `.animate(`, and a `requestAnimationFrame(f)` that schedules itself every frame, which is told
// by what `f` is. It is a loop when `f` is the function the call sits in, or a function that calls back into one of
// the functions the call sits in (an arrow `() => step()` inside `step`). Not counted: a one-off frame, such as
// `requestAnimationFrame(() => measure())` or `new Promise(requestAnimationFrame)`, which waits a frame to read the
// layout, and the call that only starts a loop (the loop's own call is the one counted, so it needs one reason).
import ts from 'typescript';

export const MARKER = 'animates in JS';
const MARKER_LINE = new RegExp(`^\\s*//\\s*${MARKER}\\b:?\\s*(.*?)\\s*$`);

type Fn = ts.FunctionLikeDeclaration;

const isFn = (n: ts.Node): n is Fn =>
  ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n);

// what a function is called: its own name, or the name it is assigned to
function nameOf(fn: Fn): string | undefined {
  if (fn.name && ts.isIdentifier(fn.name)) return fn.name.text;
  const p = fn.parent;
  if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text;
  if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name)) return p.name.text;
  return undefined;
}

function enclosingNames(n: ts.Node): Set<string> {
  const names = new Set<string>();
  for (let p = n.parent; p; p = p.parent) {
    const name = isFn(p) ? nameOf(p) : undefined;
    if (name) names.add(name);
  }
  return names;
}

const mentions = (root: ts.Node, names: Set<string>): boolean => {
  let found = false;
  const look = (n: ts.Node) => {
    if (found) return;
    if (ts.isIdentifier(n) && names.has(n.text) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n))
      found = true;
    else ts.forEachChild(n, look);
  };
  look(root);
  return found;
};

// the function a callback names, when it was declared in this file
function resolve(sf: ts.SourceFile, cb: ts.Expression): Fn | undefined {
  if (isFn(cb)) return cb;
  if (!ts.isIdentifier(cb)) return undefined;
  let hit: Fn | undefined;
  const look = (n: ts.Node) => {
    if (hit) return;
    if (isFn(n) && nameOf(n) === cb.text) hit = n;
    else ts.forEachChild(n, look);
  };
  look(sf);
  return hit;
}

function schedulesItself(sf: ts.SourceFile, call: ts.CallExpression): boolean {
  const cb = call.arguments[0];
  if (!cb) return false;
  const inside = enclosingNames(call);
  if (ts.isIdentifier(cb) && inside.has(cb.text)) return true;
  const fn = resolve(sf, cb);
  return !!fn?.body && mentions(fn.body, inside);
}

const isRaf = (e: ts.Expression): boolean =>
  (ts.isIdentifier(e) && e.text === 'requestAnimationFrame') ||
  (ts.isPropertyAccessExpression(e) && e.name.text === 'requestAnimationFrame');

export type MotionCall = { line: number; kind: 'animate' | 'frame'; reasoned: boolean };

// Every `.animate(` call and every frame loop, each with whether a reason sits above it. The budget counts the ones
// without a reason (findJsMotion); tools/idle-check.ts lists the frame loops, since a loop that nobody stops keeps
// the page drawing while nobody is looking.
export function findMotionCalls(source: string): MotionCall[] {
  const sf = ts.createSourceFile('motion.ts', source, ts.ScriptTarget.Latest, true);
  const lines = source.split('\n');
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const reasonAbove = (line: number) => (lines[line - 2] ?? '').match(MARKER_LINE)?.[1] ?? '';
  const found: MotionCall[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      const isAnimate = ts.isPropertyAccessExpression(callee) && callee.name.text === 'animate';
      if (isAnimate || (isRaf(callee) && schedulesItself(sf, n))) {
        // a call in the middle of a chain has its comment above its own line or above the statement's first
        const line = ts.isPropertyAccessExpression(callee) ? lineOf(callee.name) : lineOf(n);
        const reasoned = !!reasonAbove(line) || !!reasonAbove(lineOf(n));
        found.push({ line, kind: isAnimate ? 'animate' : 'frame', reasoned });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

export const findJsMotion = (source: string): number[] =>
  findMotionCalls(source)
    .filter(c => !c.reasoned)
    .map(c => c.line);

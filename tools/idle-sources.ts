// Finds everything in the renderer that keeps going by itself, for tools/idle-check.ts: an animation that repeats forever
// (CSS `infinite`, an `.animate()` or KeyframeEffect with `iterations: Infinity`, an SVG `repeatCount="indefinite"`), a
// frame loop that schedules itself (the call tools/jsMotion.ts finds), and a `setInterval` under FAST_MS or one whose period
// can't be read as a number. Each is a place where a window nobody is looking at can keep drawing or waking the machine,
// so each has to say what it does then: rest (src/web/ui/awayRests.ts) or be allowed with a reason
// (tools/idle-allowed.json). CSS written from script, and a `setTimeout` that calls itself again, are not looked for.
import ts from 'typescript';
import { REST_WHILE_AWAY, type Rest, restFor } from '../src/web/ui/awayRests.ts';
import { findMotionCalls } from './jsMotion.ts';

// the wake-up rate of a clock that ticks about once a second is not counted; anything faster is
export const FAST_MS = 1000;

export const KINDS = ['css', 'animate', 'svg', 'interval', 'frame'] as const;
export type Kind = (typeof KINDS)[number];
/** `key` is the keyframe name for CSS, and the source line for the rest, which tools/idle-allowed.json matches by a piece of it */
export type Source = { kind: Kind; file: string; line: number; key: string; what: string };
export type Allowed = { kind: Kind; file: string; match: string; reason: string };

const NOT_A_NAME = new Set([
  ...['none', 'infinite', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear', 'step-start', 'step-end'],
  ...['normal', 'reverse', 'alternate', 'alternate-reverse', 'forwards', 'backwards', 'both', 'running', 'paused'],
  ...['initial', 'inherit', 'unset', 'revert', 'revert-layer'],
]);

// "a, b(c, d), e" in three parts: the commas inside brackets belong to what they are in
function splitTop(value: string): string[] {
  const parts: string[] = [];
  let depth = 0,
    from = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(value.slice(from, i).trim());
      from = i + 1;
    }
  }
  parts.push(value.slice(from).trim());
  return parts.filter(Boolean);
}

// the name in one animation of the `animation` shorthand: the word that isn't a time, a number, a keyword or a function
function nameIn(part: string): string | undefined {
  const words = part.match(/(?:[^\s(]|\([^)]*\))+/g) ?? [];
  return words.find(w => !NOT_A_NAME.has(w) && !/^[-+.\d]/.test(w) && !w.includes('('));
}

const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

type Block = { selector: string; decls: { prop: string; value: string; line: number }[] };

// each rule's selector and declarations, innermost braces only (a rule inside @media is its own block), comments blanked
function blocksOf(css: string): Block[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' '));
  return [...clean.matchAll(/([^{}]*)\{([^{}]*)\}/g)].map(block => {
    const opens = (block.index ?? 0) + (block[1] ?? '').length + 1;
    const decls = [...(block[2] ?? '').matchAll(/(?:^|;)(\s*)([\w-]+)\s*:\s*([^;]*)/g)].map(d => ({
      prop: d[2] ?? '',
      value: (d[3] ?? '').trim(),
      line: lineAt(clean, opens + (d.index ?? 0) + (d[1] ?? '').length + (d[0].startsWith(';') ? 1 : 0)),
    }));
    return { selector: (block[1] ?? '').trim().replace(/\s+/g, ' '), decls };
  });
}

/** The animations in a stylesheet that repeat forever, by keyframe name. */
export function cssLoops(file: string, css: string): Source[] {
  const found: Source[] = [];
  for (const { selector, decls } of blocksOf(css)) {
    const of = (prop: string) => decls.find(d => d.prop === prop);
    const add = (line: number, name: string | undefined) => {
      const what = name
        ? `@keyframes ${name} repeats forever (${selector.slice(0, 70)})`
        : `a repeating animation whose name can't be read (${selector.slice(0, 70)}): write the name and "infinite" in one rule`;
      found.push({ kind: 'css', file, line, key: name ?? selector, what });
    };
    const shorthand = of('animation'),
      names = of('animation-name'),
      count = of('animation-iteration-count');
    if (shorthand) {
      for (const part of splitTop(shorthand.value)) if (/\binfinite\b/.test(part)) add(shorthand.line, nameIn(part));
    } else if (names && (!count || /\binfinite\b/.test(count.value))) {
      // a name set alone takes its count from another rule, so it is counted as repeating
      const counts = count ? splitTop(count.value) : [];
      splitTop(names.value).forEach((name, i) => {
        const mine = counts.length ? counts[i % counts.length] : 'infinite';
        if (name !== 'none' && mine === 'infinite') add(names.line, /^[\w-]+$/.test(name) ? name : undefined);
      });
    } else if (count && /\binfinite\b/.test(count.value)) add(count.line, undefined);
  }
  return found;
}

// The selectors that a `body.away` rule holds still: a rule whose declarations set the iteration count to 0 and fill
// forwards, which is what draws an animation that starts while away already at rest. A selector is matched as written
// (whitespace aside), not by which elements it reaches, so tests/idleScenes.ts is what shows that it reaches them.
export function awayRested(css: string): Set<string> {
  const held = new Set<string>();
  for (const { selector, decls } of blocksOf(css)) {
    const value = (prop: string) => decls.find(d => d.prop === prop)?.value;
    if (value('animation-iteration-count') === '0' && value('animation-fill-mode') === 'forwards')
      for (const one of splitTop(selector)) held.add(one);
  }
  return held;
}

/** The SMIL animations that repeat forever, in script or markup. */
export const svgLoops = (file: string, text: string): Source[] =>
  text.split('\n').flatMap((l, i) =>
    /repeatCount\W{1,8}indefinite/.test(l) && !/^\s*(\/\/|\*|\/\*|<!--)/.test(l)
      ? [
          {
            kind: 'svg' as const,
            file,
            line: i + 1,
            key: l.trim(),
            what: 'an SVG animation with repeatCount "indefinite"',
          },
        ]
      : [],
  );

const isNamed = (e: ts.Expression, name: string) => ts.isIdentifier(e) && e.text === name;

// a number written as a sum, product, difference or quotient of numbers and of consts in the same file
function numberOf(sf: ts.SourceFile, e: ts.Expression, depth = 0): number | undefined {
  if (depth > 6) return undefined;
  if (ts.isNumericLiteral(e)) return Number(e.text);
  if (ts.isParenthesizedExpression(e)) return numberOf(sf, e.expression, depth + 1);
  if (ts.isBinaryExpression(e)) {
    const a = numberOf(sf, e.left, depth + 1),
      b = numberOf(sf, e.right, depth + 1);
    if (a === undefined || b === undefined) return undefined;
    const op = e.operatorToken.kind;
    if (op === ts.SyntaxKind.AsteriskToken) return a * b;
    if (op === ts.SyntaxKind.SlashToken) return a / b;
    if (op === ts.SyntaxKind.PlusToken) return a + b;
    if (op === ts.SyntaxKind.MinusToken) return a - b;
    return undefined;
  }
  if (!ts.isIdentifier(e)) return undefined;
  let value: number | undefined;
  const look = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === e.text && n.initializer)
      value ??= numberOf(sf, n.initializer, depth + 1);
    ts.forEachChild(n, look);
  };
  look(sf);
  return value;
}

// whether the options of an animation make it repeat forever: yes, no, or not something to read here
function endless(options: ts.Expression | undefined): 'yes' | 'no' | 'unreadable' {
  if (!options || ts.isNumericLiteral(options)) return 'no';
  if (!ts.isObjectLiteralExpression(options)) return 'unreadable';
  for (const p of options.properties) {
    if (ts.isSpreadAssignment(p)) return 'unreadable';
    const name = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : '';
    if (name !== 'iterations') continue;
    if (!ts.isPropertyAssignment(p)) return 'unreadable';
    const v = p.initializer;
    if (isNamed(v, 'Infinity') || (ts.isPropertyAccessExpression(v) && v.name.text === 'POSITIVE_INFINITY'))
      return 'yes';
    return ts.isNumericLiteral(v) ? 'no' : 'unreadable';
  }
  return 'no';
}

/** The loops and timers in one script: forever animations, frame loops that schedule themselves, and fast intervals. */
export function scriptLoops(file: string, source: string): Source[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const lines = source.split('\n');
  const found: Source[] = [];
  const add = (kind: Kind, line: number, what: string) =>
    found.push({ kind, file, line, key: (lines[line - 1] ?? '').trim(), what });
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const animation = (n: ts.Node, options: ts.Expression | undefined) => {
    const verdict = endless(options);
    if (verdict === 'yes') add('animate', lineOf(n), 'an animation with iterations: Infinity');
    if (verdict === 'unreadable') add('animate', lineOf(n), "an animation whose iterations can't be read here");
  };
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      if (
        isNamed(callee, 'setInterval') ||
        (ts.isPropertyAccessExpression(callee) && callee.name.text === 'setInterval')
      ) {
        const arg = n.arguments[1];
        const ms = arg && numberOf(sf, arg);
        if (ms === undefined) add('interval', lineOf(n), "a setInterval whose period can't be read as a number");
        else if (ms < FAST_MS) add('interval', lineOf(n), `a setInterval every ${ms} ms`);
      }
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'animate')
        animation(callee.name, n.arguments[1]);
    }
    if (ts.isNewExpression(n) && isNamed(n.expression, 'KeyframeEffect')) animation(n, n.arguments?.[2]);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  for (const call of findMotionCalls(source))
    if (call.kind === 'frame') add('frame', call.line, 'a frame loop that schedules itself');
  return found.sort((a, b) => a.line - b.line);
}

const sameSource = (a: Allowed, s: Source) =>
  a.kind === s.kind && a.file === s.file && (s.kind === 'css' ? s.key === a.match : s.key.includes(a.match));

export type Verdict = {
  /** repeats, and nothing says what it does while away */
  unlisted: Source[];
  /** allowed, but nothing it matches is left, or it is something that already rests */
  staleAllowed: Allowed[];
  /** in the rest table, but no animation by that name repeats, or a body.away rule it needs is not in the stylesheet */
  staleRests: { rest: Rest; why: string }[];
  /** how many sources rest while away, and how many are allowed */
  resting: number;
  allowed: number;
};

/** Sorts what was found: resting, allowed or unlisted, and what in the two lists no longer matches anything. */
export function judge(
  sources: Source[],
  allowed: Allowed[],
  stylesheet: string,
  rests: readonly Rest[] = REST_WHILE_AWAY,
): Verdict {
  const used = new Set<Allowed>(),
    unlisted: Source[] = [];
  let resting = 0,
    allowedCount = 0;
  const staleAllowed: Allowed[] = [];
  for (const s of sources) {
    if (s.kind === 'css' && restFor(s.key, rests)) {
      resting++;
      for (const a of allowed) if (sameSource(a, s)) staleAllowed.push(a);
      continue;
    }
    const hits = allowed.filter(a => sameSource(a, s));
    for (const a of hits) used.add(a);
    if (hits.length) allowedCount++;
    else unlisted.push(s);
  }
  for (const a of allowed) if (!used.has(a) && !staleAllowed.includes(a)) staleAllowed.push(a);
  const held = awayRested(stylesheet);
  const staleRests = rests.flatMap(rest => {
    const names = sources.filter(s => s.kind === 'css' && restFor(s.key, [rest]));
    if (!names.length) return [{ rest, why: `no animation in the stylesheet repeats under the name "${rest.name}"` }];
    const missing = rest.rules.filter(r => !held.has(r));
    return missing.length
      ? [
          {
            rest,
            why: `web/style.css has no \`body.away\` rule for ${missing.map(m => `"${m}"`).join(', ')} that sets animation-iteration-count: 0 and animation-fill-mode: forwards`,
          },
        ]
      : [];
  });
  return { unlisted, staleAllowed, staleRests, resting, allowed: allowedCount };
}

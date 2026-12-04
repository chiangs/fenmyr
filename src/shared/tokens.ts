// The design tokens a prototype's CSS holds, read back so the Design tokens card has exactly the values the prototype uses.
// Tokens are named for their role in Tailwind v4's theme namespaces (--color-accent, --font-heading, --spacing-4), so in the
// React stack Tailwind makes classes such as bg-accent from them. The table below is the only place the prefixes live.

import { PALETTE_ROLES } from './vibe.ts';

/** A token as the CSS names it, without the leading dashes: name 'color-accent' is --color-accent. */
export type Token = { name: string; value: string };

// type: the design tokens format's $type for a value that has the simple form of it; none for a group that never has one
const GROUPS = [
  { prefix: 'color-', key: 'color', type: 'color' },
  { prefix: 'font-', key: 'font', type: 'fontFamily' },
  { prefix: 'font-weight-', key: 'fontWeight', type: 'fontWeight' },
  { prefix: 'text-', key: 'text', type: 'dimension' },
  { prefix: 'leading-', key: 'leading', type: 'number' },
  { prefix: 'spacing-', key: 'spacing', type: 'dimension' },
  { prefix: 'radius-', key: 'radius', type: 'dimension' },
  { prefix: 'shadow-', key: 'shadow', type: undefined },
  { prefix: 'duration-', key: 'duration', type: 'duration' },
  { prefix: 'ease-', key: 'ease', type: 'cubicBezier' },
] as const;
type Group = (typeof GROUPS)[number];
export type TokenGroup = Group['key'];

// longest prefix first, so font-weight- is checked before font-
const BY_LENGTH = [...GROUPS].sort((a, b) => b.prefix.length - a.prefix.length);
const groupOf = (name: string): Group | undefined =>
  BY_LENGTH.find(g => name.startsWith(g.prefix) && name.length > g.prefix.length);

/** Which group a token belongs to, or nothing for a name no group takes. */
export const tokenGroup = (name: string): TokenGroup | undefined => groupOf(name)?.key;

const roles = PALETTE_ROLES.filter(r => r !== 'other').map(r => `--color-${r}`),
  last = roles.at(-1),
  first = roles.slice(0, -1).join(', ');

/** What the builder is told to call its values, in a sentence to follow "put every value in a CSS variable". */
export const TOKEN_NAMES = `Name them for their role, as Tailwind v4's theme does: colours ${first} and ${last}, and any more as --color-<what it is for>; type --font-heading and --font-body (the families), --text-<size>, --font-weight-<name> and --leading-<name>; space and shape --spacing-<step>, --radius-<name> and --shadow-<name>; motion --duration-<name> and --ease-<name>.`;

// What an at-rule's prelude says about the block after it. Only a token block's own declarations count, and only when it
// sits at the top of the file or in @layer: inside @media a rule holds the same names for another mode (dark, say), and
// reading it would swap the light values for those.
type Kind = 'token' | 'layer' | 'other';
const kindOf = (prelude: string, outside: readonly Kind[]): Kind => {
  if (outside.some(k => k !== 'layer')) return 'other';
  const p = prelude.trim().replace(/\s+/g, ' ');
  if (/^@layer(?: [\w.-]+)?$/.test(p)) return 'layer';
  const isRoot = p.split(/\s*,\s*/).every(s => s === ':root' || s === ':host');
  return isRoot || /^@theme(?: (?:inline|static))?$/.test(p) ? 'token' : 'other';
};

/** The tokens a stylesheet declares: the custom properties in :root and in @theme (also inline or static) at the top of the
 *  file or inside @layer, with a name some group takes. A name that comes twice keeps its last value where it first came.
 *  A value has its comments and extra spacing taken out, and !important dropped. */
export function readTokens(css: string): Token[] {
  const found = new Map<string, string>();
  const declare = (text: string) => {
    const [, name, raw] = text.match(/^\s*--([\w-]+)\s*:([\s\S]*)$/) ?? [];
    const value = raw
      ?.replace(/!\s*important\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (name && value && groupOf(name)) found.set(name, value);
  };

  const stack: Kind[] = [];
  let text = '',
    quote = '',
    parens = 0;
  const end = () => {
    if (stack.at(-1) === 'token') declare(text);
    text = '';
  };
  for (const ch of css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ')) {
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') parens++;
    else if (ch === ')') parens = Math.max(0, parens - 1);
    else if (!parens && ch === '{') {
      stack.push(kindOf(text, stack));
      text = '';
      continue;
    } else if (!parens && ch === ';') {
      end();
      continue;
    } else if (!parens && ch === '}') {
      end();
      stack.pop();
      continue;
    }
    text += ch;
  }
  end();
  return [...found].map(([name, value]) => ({ name, value }));
}

/** The tokens as one :root block, a line each. */
export const tokensCss = (tokens: readonly Token[]) =>
  `:root {\n${tokens.map(t => `  --${t.name}: ${t.value};\n`).join('')}}\n`;

type Value = string | number | readonly (string | number)[];

const NUMBER = String.raw`(?:\d+\.?\d*|\.\d+)`;
const isNumber = (s: string) => new RegExp(`^-?${NUMBER}$`).test(s);
// what CSS means by each easing word, as the four numbers of its curve
const EASES = new Map<string, readonly number[]>([
  ['linear', [0, 0, 1, 1]],
  ['ease', [0.25, 0.1, 0.25, 1]],
  ['ease-in', [0.42, 0, 1, 1]],
  ['ease-out', [0, 0, 0.58, 1]],
  ['ease-in-out', [0.42, 0, 0.58, 1]],
]);

// The value in the form its $type holds, or nothing when the CSS is anything but the simple form of it: a colour with a
// var() in it, a size that is a calc(), a curve that is steps(). Those keep the CSS as written, with no $type.
function typed(type: NonNullable<Group['type']>, value: string): Value | undefined {
  switch (type) {
    case 'color': {
      const hex = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value);
      return hex || /^(?:rgba?|hsla?|oklch)\([^()]*\)$/i.test(value) ? value : undefined;
    }
    case 'fontFamily': {
      const names = value.split(',').map(s => s.trim().replace(/^(["'])(.*)\1$/, '$2'));
      return names.every(n => /^[\w -]+$/.test(n)) ? (names.length === 1 ? names[0] : names) : undefined;
    }
    case 'fontWeight': {
      if (value === 'normal' || value === 'bold') return value;
      return isNumber(value) && Number(value) >= 1 && Number(value) <= 1000 ? Number(value) : undefined;
    }
    case 'dimension':
      return new RegExp(`^-?${NUMBER}(?:[a-z]+|%)$`, 'i').test(value) ? value : undefined;
    case 'number':
      return isNumber(value) ? Number(value) : undefined;
    case 'duration':
      return new RegExp(`^${NUMBER}(?:ms|s)$`).test(value) ? value : undefined;
    case 'cubicBezier': {
      const known = EASES.get(value.toLowerCase());
      if (known) return [...known];
      const curve = (value.match(/^cubic-bezier\(([^()]*)\)$/i)?.[1] ?? '').split(',').map(s => s.trim());
      if (curve.length !== 4 || !curve.every(isNumber)) return undefined;
      const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = curve.map(Number);
      // the curve's x runs from 0 to 1, so CSS refuses a point outside it
      return x1 >= 0 && x1 <= 1 && x2 >= 0 && x2 <= 1 ? [x1, y1, x2, y2] : undefined;
    }
    default: {
      const never: never = type;
      return never;
    }
  }
}

/** The tokens in the design tokens format: a group for each kind (color, font, fontWeight, text, leading, spacing, radius,
 *  shadow, duration, ease), and in it the rest of each name after the group's prefix. A value that is exactly var() of another
 *  token is an alias, "{color.accent}". The $type is there only for a value in the simple form of it. */
export function tokensJson(tokens: readonly Token[]): string {
  const names = new Set(tokens.map(t => t.name));
  const keyOf = (name: string, g: Group) => name.slice(g.prefix.length);
  const entry = (t: Token, g: Group) => {
    const ref = t.value.match(/^var\(\s*--([\w-]+)\s*\)$/)?.[1];
    const to = ref && ref !== t.name && names.has(ref) ? groupOf(ref) : undefined;
    if (ref && to) {
      const same = g.type !== undefined && g.type === to.type;
      return { ...(same ? { $type: g.type } : {}), $value: `{${to.key}.${keyOf(ref, to)}}` };
    }
    const value = g.type ? typed(g.type, t.value) : undefined;
    return value === undefined ? { $value: t.value } : { $type: g.type, $value: value };
  };
  const groups = GROUPS.flatMap((g): [string, object][] => {
    const mine = tokens.filter(t => groupOf(t.name) === g);
    return mine.length ? [[g.key, Object.fromEntries(mine.map(t => [keyOf(t.name, g), entry(t, g)]))]] : [];
  });
  return JSON.stringify(Object.fromEntries(groups), null, 2);
}

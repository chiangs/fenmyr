// The bad calls tests/bridgeFuzz.ts posts. For each operation: no arguments, each argument made a value it isn't, and the
// whole call made something that isn't a set of arguments. The other arguments of a call hold a value that would do, so
// the check on the one that doesn't is what answers.
import type { Arg, ArgKind, OpInfo } from './opsContract.ts';

/** A value the page swaps for this many characters before it posts, so a very long string isn't sent a thousand times. */
export const LONG = '\u0000very long';
export const LONG_LENGTH = 30_000;

const WRONG: [label: string, value: unknown][] = [
  ['a number', 7],
  ['an object', { a: 1 }],
  ['a list', [1, 'x']],
  ['null', null],
  ['a very long string', LONG],
  ['"../x"', '../x'],
];
const NOT_ARGS: [label: string, value: unknown][] = [
  ['a string', 'oops'],
  ['a number', 7],
  ['null', null],
  ['a list', [1, 2]],
];

/** What a call can hold that would do, by argument name, or by `operation.name` where the operation wants something of its
 *  own. Where it has nothing, a string is "fuzz", a number 10, a flag false, a list or an object empty. */
export type Valid = Record<string, unknown>;

export type Case = {
  op: string;
  /** What was done to the call, for a failure to say. */
  label: string;
  args: unknown;
  /** The host must refuse it with `bad-args`: it names a board, a vault, a build, a place or a list of names, and it
   *  isn't one. */
  mustRefuse: boolean;
  /** An argument was given a value of another type, and it is one the host reads for what it is. */
  wrongType: boolean;
};

// What the host refuses, by an argument's name (src/host/util.ts `need` and the checks of the modules). A name, a place or
// a thing of a fixed shape is never meant blank, so what isn't one is refused, not run as a blank call.
//   any    none of the bad values has the shape: a full path, a prototype's folder, a commit, a snapshot, a branch of
//          Fenmyr's, a list of text
//   place  a value of another type, and "../x": a name is one name (an id) or inside its folder (a file), never a place
//   wrong  a value of another type; text, which may be empty, and a place inside a folder, which the module checks further
type Refuses = 'any' | 'place' | 'wrong';
const NAMED: Record<string, Refuses> = {
  id: 'place',
  file: 'place',
  path: 'any',
  root: 'any',
  fromRoot: 'any',
  toRoot: 'any',
  dir: 'any',
  scope: 'any',
  commit: 'any',
  snapshot: 'any',
  branch: 'any',
  allow: 'any',
  files: 'any',
  packages: 'any',
  rel: 'wrong',
  account: 'wrong',
  address: 'wrong',
};
// an argument that is an id in the ops it is in, though another op's `name` is only a name
const IDS: Record<string, string[]> = { mediaChunk: ['name'], mediaEnd: ['name'], pictureGone: ['name'] };
// the optional ones the host still checks when they are given (a null is the same as leaving them out)
const OPTIONAL_PATHS = new Set(['reveal.path', 'zipImport.path']);
// The ones that fall back to a default for what they don't know, as a flag is read as true or false whatever it is:
// the update channel is the one the person never chose (src/host/update.ts channelOf).
const FALLS_BACK = new Set(['updateCheck.channel', 'updateNow.channel']);

const namedAs = (op: string, a: Arg): Refuses | undefined =>
  IDS[op]?.includes(a.name)
    ? 'place'
    : a.optional && !OPTIONAL_PATHS.has(`${op}.${a.name}`)
      ? undefined
      : NAMED[a.name];

const isObject = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Whether a value is what an argument of this kind is. */
const isKind = (kind: ArgKind, v: unknown) => {
  switch (kind) {
    case 'string':
      return typeof v === 'string';
    case 'number':
      return typeof v === 'number';
    case 'boolean':
      return typeof v === 'boolean';
    case 'list':
      return Array.isArray(v);
    case 'object':
      return isObject(v);
    case 'any':
      return true;
    default: {
      const unhandled: never = kind;
      return unhandled;
    }
  }
};

function mustRefuse(named: Refuses | undefined, a: Arg, value: unknown, wrong: boolean) {
  if (!named || (a.optional && value === null)) return false;
  switch (named) {
    case 'any':
      return true;
    case 'place':
      return wrong || value === '../x';
    case 'wrong':
      return wrong;
    default: {
      const unhandled: never = named;
      return unhandled;
    }
  }
}

// A value that would do for an argument, for the arguments of a call that aren't the one being broken.
function valid(op: string, a: Arg, values: Valid): unknown {
  for (const key of [`${op}.${a.name}`, a.name]) if (key in values) return values[key];
  switch (a.kind) {
    case 'string':
      return a.word ?? 'fuzz';
    case 'number':
      return 10;
    case 'boolean':
      return false;
    case 'list':
      return [];
    case 'object':
    case 'any':
      return {};
    default: {
      const unhandled: never = a.kind;
      return unhandled;
    }
  }
}

/** Every bad call of an operation. */
export function casesFor(op: string, info: OpInfo, values: Valid): Case[] {
  const good = Object.fromEntries(info.args.filter(a => !a.optional).map(a => [a.name, valid(op, a, values)]));
  // an operation that takes no name answers a call with no arguments like any other; one that does must refuse it
  const needsName = info.args.some(a => !a.optional && namedAs(op, a));
  const cases: Case[] = [
    { op, label: 'no arguments', args: {}, mustRefuse: needsName, wrongType: false },
    ...NOT_ARGS.map(([what, value]) => ({
      op,
      label: `the arguments as ${what}`,
      args: value,
      mustRefuse: needsName,
      wrongType: false,
    })),
  ];
  for (const a of info.args)
    for (const [what, value] of WRONG) {
      const other = !isKind(a.kind, value);
      cases.push({
        op,
        label: `${a.name} as ${what}`,
        args: { ...good, [a.name]: value },
        mustRefuse: mustRefuse(namedAs(op, a), a, value, other),
        wrongType: other && a.kind !== 'boolean' && !FALLS_BACK.has(`${op}.${a.name}`),
      });
    }
  return cases;
}

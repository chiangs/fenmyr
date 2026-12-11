// What a process build changed that no changed card asked for, and what Fenmyr did about it. The host finds it
// (src/host/processUnasked.ts), the event carries it, the record keeps it, and the build's block and Myra's line say it
// in the words here.

/** One thing put back, named as the person would: part is the flow's part (`moves` for an order, `controls`), words is
 *  "the message New expense to approve". */
type UnaskedPart = { part: string; id: string; words: string };

// a text file's lines gained and lost, as a build's files are counted (FileDiff in build.ts, which imports this)
type Counted = { kind: 'text'; path: string; added: number; removed: number };

/** back: the parts went back, and `commit` holds the build's own files as it wrote them, so Keep the build's version can
 *  bring them back, with `files` as they were counted before. kept: it did. unread: putting them back would have left a
 *  flow that doesn't read, so nothing was put back. */
export type UnaskedNote =
  | { kind: 'back'; parts: UnaskedPart[]; commit: string; files: Counted[]; kept?: true }
  | { kind: 'unread'; parts: UnaskedPart[] };

// not model.ts's, which sits in the cycle build.ts is in; this module is read by build.ts
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const MAX_PARTS = 100;
const MAX_WORDS = 200;
const LISTED = 10;
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
const isInside = (p: unknown): p is string =>
  typeof p === 'string' && p !== '' && p.length < 300 && !p.startsWith('/') && !p.split('/').includes('..');

const partOf = (x: unknown): UnaskedPart[] =>
  isRecord(x) && typeof x.part === 'string' && typeof x.id === 'string' && typeof x.words === 'string'
    ? [{ part: x.part.slice(0, 40), id: x.id.slice(0, 200), words: x.words.slice(0, MAX_WORDS) }]
    : [];
const countOf = (x: unknown): Counted[] =>
  isRecord(x) && isInside(x.path) && isCount(x.added) && isCount(x.removed)
    ? [{ kind: 'text', path: x.path, added: x.added, removed: x.removed }]
    : [];

/** A note from an event or a board file, a bad entry dropping alone. Null when it isn't one, or lists no part. */
export function readUnasked(x: unknown): UnaskedNote | null {
  if (!isRecord(x) || !Array.isArray(x.parts)) return null;
  const parts = x.parts.slice(0, MAX_PARTS).flatMap(partOf);
  if (!parts.length) return null;
  if (x.kind === 'unread') return { kind: 'unread', parts };
  if (x.kind !== 'back' || typeof x.commit !== 'string' || !/^[0-9a-f]{40,64}$/.test(x.commit)) return null;
  const files = Array.isArray(x.files) ? x.files.flatMap(countOf) : [];
  return { kind: 'back', parts, commit: x.commit, files, ...(x.kept === true ? { kept: true } : {}) };
}

// the first few, then how many more, since it goes into every prompt the chat is in
const listed = (words: readonly string[]) => {
  const more = words.length - LISTED;
  return (more > 0 ? [...words.slice(0, LISTED), `and ${more} more`] : [...words]).join(', ');
};

/** What the build says of them: "I put back 2 parts no changed card asked for: the message New expense to approve, the
 *  case Team lunch", and the same after the person kept the build's version, or why nothing was put back. */
export function unaskedWords(n: UnaskedNote): string {
  const count = `${n.parts.length} ${n.parts.length === 1 ? 'part' : 'parts'}`,
    list = listed(n.parts.map(p => p.words));
  if (n.kind === 'unread')
    return `I found ${count} no changed card asked for, but putting ${n.parts.length === 1 ? 'it' : 'them'} back would leave a flow that doesn’t read, so I left the build as it is: ${list}`;
  return n.kept
    ? `I kept the build’s version of ${count} no changed card asked for: ${list}`
    : `I put back ${count} no changed card asked for: ${list}`;
}

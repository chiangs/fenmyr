import { isTagged, nounOf } from './cardTypes.ts';
import type { Card } from './model.ts';

/** The tag that keeps a note or a Doc out of a build. A person reads it as #ignore, and Ignore or IGNORE is the same tag. */
export const IGNORE_TAG = 'ignore';

// what the block calls a kind of card, from the card table, in lower case in the middle of a sentence
const kind = (n: number, type: 'doc' | 'note') => `${n} ${nounOf({ type }, n)}`;

/** What a build's block says of the cards it left out for the tag, for a count above 0. `skipped` is how many were left
 *  out, and `docs` how many of those were Docs, since a build that predates Docs taking tags kept only the first number
 *  and left out notes alone: "Skipped 2 notes tagged #ignore", "Skipped 1 doc tagged #ignore" or "Skipped 1 doc and 2
 *  notes tagged #ignore". */
export function skippedWords(skipped: number, docs = 0) {
  const d = Math.min(Math.max(docs, 0), skipped),
    n = skipped - d,
    kinds = [d ? kind(d, 'doc') : '', n ? kind(n, 'note') : ''].filter(Boolean);
  return `Skipped ${kinds.join(' and ')} tagged #${IGNORE_TAG}`;
}

const count = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x > 0 ? x : 0);

/** The two counts a build's record keeps of the cards it left out, as a board file holds them: each only as a whole
 *  number above 0, and the Docs never more than all of them. */
export function readSkipped(x: Record<string, unknown>) {
  const skipped = count(x.skipped),
    docs = Math.min(count(x.skippedDocs), skipped);
  return { ...(skipped ? { skipped } : {}), ...(docs ? { skippedDocs: docs } : {}) };
}

/** A note or a Doc tagged #ignore, which a build is not sent. The tag means the same on every card a person can give tags
 *  to, and a Rules or Design Doc with it is left out of the guides too (src/shared/guides.ts). */
export const isIgnored = (c: Card) => isTagged(c.type) && (c.tags ?? []).some(t => t.toLowerCase() === IGNORE_TAG);

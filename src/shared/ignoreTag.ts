import type { Card } from './model.ts';

/** The tag that keeps a note out of a build. A person reads it as #ignore, and Ignore or IGNORE is the same tag. */
export const IGNORE_TAG = 'ignore';

/** What a build's block says of the notes it left out for the tag, for a count above 0. */
export const skippedWords = (n: number) => `Skipped ${n} ${n === 1 ? 'note' : 'notes'} tagged #${IGNORE_TAG}`;

/** A note tagged #ignore, which a build is not sent. Only notes have tags. */
export const isIgnored = (c: Card) => c.type === 'note' && (c.tags ?? []).some(t => t.toLowerCase() === IGNORE_TAG);

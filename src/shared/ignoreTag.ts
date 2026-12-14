import type { Card } from './model.ts';

/** The tag that keeps a note out of a build. A person reads it as #ignore, and Ignore or IGNORE is the same tag. */
export const IGNORE_TAG = 'ignore';

/** A note tagged #ignore, which a build is not sent. Only notes have tags. */
export const isIgnored = (c: Card) => c.type === 'note' && (c.tags ?? []).some(t => t.toLowerCase() === IGNORE_TAG);

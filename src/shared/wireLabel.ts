import type { Link } from './model.ts';

// The words on a wire. A link stores them as `label`, trimmed, and a wire with none has no key at all, so a board saved
// before wires had words reads the same and an emptied label leaves nothing behind. Whatever reads or sets them goes
// through here: the person typing, Myra's `connect`, and a board read from a file.
export const cleanLabel = (x: unknown) => (typeof x === 'string' ? x.trim() : '');

export function setLabel(l: Link, text: string) {
  const label = cleanLabel(text);
  if (label) l.label = label;
  else delete l.label;
}

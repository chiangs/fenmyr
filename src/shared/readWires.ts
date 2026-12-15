import { isRecord, type Wire } from './model.ts';
import { setAside } from './newer.ts';
import { cleanLabel } from './wireLabel.ts';

// The wires of a board, a copy or a template as read from a file: a wire with no id or no ends can't be kept, and a field
// that isn't what it should be is left off, so the rest of the wire still opens. A field this build doesn't know stays, and
// so does a kind of arrow it doesn't know, set aside (newer.ts). Any kind of wire is kept as it is.
const KNOWN = { arrow: { ok: (v: unknown) => typeof v === 'boolean' || v === 'both' } };
export function readWires(x: unknown): Wire[] {
  if (!Array.isArray(x)) return [];
  return x
    .filter(isRecord)
    .map(w => setAside(w, KNOWN))
    .flatMap(({ arrow, label, angled, turn, kind, ...l }) =>
      typeof l.id === 'string' && typeof l.a === 'string' && typeof l.b === 'string'
        ? [
            {
              ...l,
              id: l.id,
              a: l.a,
              b: l.b,
              ...(typeof arrow === 'boolean' || arrow === 'both' ? { arrow } : {}),
              ...(cleanLabel(label) ? { label: cleanLabel(label) } : {}),
              ...(angled === true ? { angled } : {}),
              ...(typeof turn === 'number' && turn >= 0 && turn <= 1 ? { turn } : {}),
              ...(typeof kind === 'string' && kind ? { kind } : {}),
            },
          ]
        : [],
    );
}

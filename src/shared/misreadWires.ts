// The wires a process build read wrongly: a dashed wire built as a path every case takes, a flow wire that made no path, a
// hierarchy wire built as one. The host finds them (src/host/processWires.ts, from the kit's engine/wireReading.ts), the
// event carries them, the record keeps them, and the build's block and Myra's line say each in the words here.

/** What a wire was read wrongly as: dashed is a path every case takes, flow is no path, hierarchy is a path. */
type MisreadKind = 'dashed' | 'flow' | 'hierarchy';

/** One wire read wrongly: the names of the card it starts at and of the card it leads to. */
export type Misread = { wire: MisreadKind; from: string; to: string };

/** The most a build lists. */
export const MAX_MISREAD = 10;
const MAX_NAME = 80;

const isKind = (x: unknown): x is MisreadKind => x === 'dashed' || x === 'flow' || x === 'hierarchy';

/** The wires an event or a board file lists, a bad entry dropping alone. */
export const readMisread = (x: unknown): Misread[] =>
  (Array.isArray(x) ? x : []).slice(0, MAX_MISREAD).flatMap((m): Misread[] => {
    const named = typeof m === 'object' && m !== null && 'wire' in m && 'from' in m && 'to' in m ? m : null;
    return named && isKind(named.wire) && typeof named.from === 'string' && typeof named.to === 'string'
      ? [{ wire: named.wire, from: named.from.slice(0, MAX_NAME), to: named.to.slice(0, MAX_NAME) }]
      : [];
  });

/** What the build says of one: "The dashed wire from Draft to Legal review was built as a path every case takes." */
export function misreadWords(m: Misread): string {
  switch (m.wire) {
    case 'dashed':
      return `The dashed wire from ${m.from} to ${m.to} was built as a path every case takes.`;
    case 'flow':
      return `The flow wire from ${m.from} to ${m.to} was built with no path from one to the other.`;
    case 'hierarchy':
      return `The hierarchy wire from ${m.from} to ${m.to} was built as a path, but it makes the second part of the first.`;
    default: {
      const unhandled: never = m.wire;
      return unhandled;
    }
  }
}

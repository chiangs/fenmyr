// A newer Fenmyr can give a field this build knows a value this build doesn't, such as a new kind of arrow. Reading it as
// it is would let code here act on a value it can't handle, and dropping it would wipe it from every computer once this
// one saves. So it is set aside under `newer` while the card, wire, prototype or folder is in use, where nothing reads
// it, and written back as it was unless this build has given the field a value of its own meanwhile.
// `stand`: what the field holds here in its place, for a field that must hold something.
type Aside = { was: unknown; stand?: string | number | boolean };
export type Newer = { newer?: Record<string, Aside> };

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
// ok: a value this build reads. Every field here is words, so a newer build's value is words this build doesn't know, and
// anything else is not a value at all and is dropped.
type Known = Record<string, { ok: (v: unknown) => boolean; stand?: string | number | boolean }>;

/** `x` with each field whose words `known` refuses set aside under `newer`, its stand-in, if it has one, in its place, and
 *  a value that isn't words dropped. */
export function setAside(x: Record<string, unknown>, known: Known): Record<string, unknown> {
  const out: Record<string, unknown> = { ...x },
    aside: Record<string, unknown> = isRecord(x.newer) ? { ...x.newer } : {};
  for (const [k, { ok, stand }] of Object.entries(known)) {
    const v = out[k];
    if (v === undefined || ok(v)) continue;
    if (typeof v === 'string') aside[k] = stand === undefined ? { was: v } : { was: v, stand };
    if (typeof v === 'string' && stand !== undefined) out[k] = stand;
    else delete out[k];
  }
  if (Object.keys(aside).length) out.newer = aside;
  return out;
}

/** `x` as it is written: what was set aside goes back where this build has left the field unset or as its stand-in. */
export function writtenBack(x: object): object {
  if (!('newer' in x)) return x;
  const { newer, ...out }: Record<string, unknown> = { ...x };
  if (isRecord(newer))
    for (const [k, a] of Object.entries(newer))
      if (isRecord(a) && 'was' in a && (out[k] === undefined || ('stand' in a && out[k] === a.stand))) out[k] = a.was;
  return out;
}

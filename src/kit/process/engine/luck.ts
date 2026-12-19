// The luck a simulation's made cases have, which stays the same: a number from 0 up to but not including 1 that is a pure
// function of the run, the case and what is drawn (the gap before it comes in, the example it is picked from, a field, or a
// step and the visit), so the same question always has the same answer. Nothing is kept between draws, and changing what one
// draw reads moves only the draws that read it. A new kind of draw takes a new name, so those there were keep their values,
// and a case already in progress when a run begins is numbered from -1 down, so its draws are new and leave the rest as they
// were.

/** The two 32-bit halves of a 53-bit hash once `text` is mixed into `a` and `b`, the halves of whatever came before it, a
 *  character at a time; so the halves of a text's start can be kept and only what follows it mixed in. */
function mixed(text: string, a = 0xdeadbeef, b = 0x41c6ce57): [number, number] {
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    a = Math.imul(a ^ ch, 2654435761);
    b = Math.imul(b ^ ch, 1597334677);
  }
  return [a, b];
}

/** The hash, with the two halves folded into each other so that one changed character changes about half of every bit of
 *  the result. */
function folded([a, b]: [number, number]): number {
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (b & 2097151) + (a >>> 0);
}

const TWO_53 = 2 ** 53;

/** The luck of `what` for case number `kase` of run number `run`, from 0 up to but not including 1. A `what` is made of
 *  letters, digits, - and _ with `:` between its parts, so no two questions are one text. */
export const draw = (run: number, kase: number, what: string): number =>
  folded(mixed(`${run}|${kase}|${what}`)) / TWO_53;

/** The luck of each question that starts `what` for the case, by what follows: `draws(run, kase, 'choice:a:')('2')` is
 *  `draw(run, kase, 'choice:a:2')`, with the start mixed in once for all of them. */
export function draws(run: number, kase: number, what: string): (more: string) => number {
  const [a, b] = mixed(`${run}|${kase}|${what}`);
  return more => folded(mixed(more, a, b)) / TWO_53;
}

/** The hash the draws use, of `text` alone, as letters and digits, for a key that changes whenever the text does. */
export const textKey = (text: string): string => folded(mixed(text)).toString(36);

/** Whose luck a made case has: the run it is in and its number in that run. A case with none, such as one the flow gives, is
 *  run as it is written. */
export type Luck = { run: number; n: number };

import type { Board } from '../../shared/model.ts';

// How the board was read, as a process prototype's Simulate puts it to the person before it first runs (the kit's
// views/readBack.ts and checked.ts). The readings they said are right go to the frame when it loads, from the prototype's own
// file of them, and each yes the frame sends back is kept there. A build in the repo would put that file back, so a yes sent
// while one runs is held and written when the frame next loads, as it does once the build ends. Not right goes to Myra's
// chat. What the board does with a reading that is not right, with a yes once it is kept and with a failure is
// readBackPut.ts's, set from its init function, so the preview, which imports this, imports none of the board's code.
type Prototype = Extract<Board, { kind: 'prototype' }>;
type Hooks = { wrong: (words: string) => void; kept: (root: string) => void; failed: (e: unknown) => void };

let hooks: Hooks = { wrong: () => {}, kept: () => {}, failed: () => {} };
/** Sets what happens with a reading that is not right, a yes once it is kept, and a yes that couldn't be. */
export function whenReadBack(set: Hooks) {
  hooks = set;
}

const KEY = /^[0-9a-z]{1,16}$/;
const MOST = 2000;

// what a frame said while a build held its repo, by repo and folder
const held = new Map<string, string[]>();
const placeOf = (root: string, dir: string) => `${root}\n${dir}`;
// the repo of the board whose frame loaded last, for what that frame sends
let shown: { board: string; root: string } | null = null;

async function keep(root: string, dir: string, yes: string[]) {
  const place = placeOf(root, dir);
  held.set(place, yes);
  const r = await Fenmyr.protoWriteReadBack({ root, dir, yes });
  if (r.kind === 'busy' || held.get(place) !== yes) return;
  held.delete(place);
  hooks.kept(root);
}

/** A process prototype's frame that has just loaded is told which readings of its board were said to be right. */
export async function sendReadBack(b: Prototype, root: string, frame: HTMLIFrameElement) {
  if (b.proto.kind !== 'process') return;
  shown = { board: b.id, root };
  const { dir } = b.proto,
    waiting = held.get(placeOf(root, dir));
  if (waiting) await keep(root, dir, waiting).catch(hooks.failed);
  // one that can't be read asks again, which costs a press
  const yes = waiting ?? (await Fenmyr.protoReadBack({ root, dir }).catch((): string[] => []));
  frame.contentWindow?.postMessage({ fenmyrReadBack: { yes } }, '*');
}

// the keys a frame sent, or none when any of them is not one
function keysOf(x: unknown): string[] | null {
  if (!Array.isArray(x) || x.length > MOST) return null;
  const keys = x.filter((k): k is string => typeof k === 'string' && KEY.test(k));
  return keys.length === x.length ? keys : null;
}

/** What a process's frame sent of its read-back, for `b`'s board, which is open: a yes to keep, or a reading that is not
 *  right. The line to log when it was refused, and none when it was taken or is neither. */
export function readBackFromFrame(b: Prototype, d: Record<string, unknown>): string | undefined {
  if (d.type === 'readBack') {
    const yes = keysOf(d.yes);
    if (!yes) return 'The preview sent readings of the board that don’t read.';
    if (shown?.board === b.id) void keep(shown.root, b.proto.dir, yes).catch(hooks.failed);
  }
  if (d.type === 'notRight') {
    if (typeof d.text !== 'string' || d.text.trim() === '' || d.text.length > 2000)
      return 'The preview sent a reading of the board that doesn’t read.';
    hooks.wrong(d.text.trim());
  }
  return undefined;
}

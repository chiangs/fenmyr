import type { Board } from '../../shared/model.ts';

// What the person checks a process prototype against, kept in its checks/ folder where no build writes: the readings of the
// board they said are right, as its Simulate puts them before it first runs (the kit's views/readBack.ts and checked.ts), and
// the cases they wrote with the ends they expect (the kit's views/OwnCases.tsx and ownCasesStore.ts). Both go to the frame
// when it loads, and each list the frame sends back is kept. A build in the repo would put the files back, so a list sent
// while one runs is held and written when the frame next loads, as it does once the build ends. A reading said not to be
// right, and a case that didn't go as expected, go to Myra's chat. What the board does with those, with a list once it is
// kept and with a failure is checksPut.ts's, set from its init function, so the preview, which imports this, imports none of
// the board's code.
type Prototype = Extract<Board, { kind: 'prototype' }>;
type Hooks = {
  wrong: (words: string) => void;
  caseWrong: (note: string) => void;
  kept: (root: string) => void;
  failed: (e: unknown) => void;
};

let hooks: Hooks = { wrong: () => {}, caseWrong: () => {}, kept: () => {}, failed: () => {} };
/** Sets what happens with a reading that is not right, a case that didn't go as expected, a list once it is kept, and one
 *  that couldn't be. */
export function whenChecks(set: Hooks) {
  hooks = set;
}

const KEY = /^[0-9a-z]{1,16}$/;
const MOST = 2000;
// the kit's engine/ownCases.ts keeps at most 200, and the host reads each in full
const MOST_CASES = 200;
const MOST_WORDS = 4000;

// what is kept of one prototype: the yes keys, or the cases as the frame sent them
type Kept = { kind: 'readBack'; yes: string[] } | { kind: 'cases'; cases: unknown[] };

// what a frame said while a build held its repo, by repo, folder and file
const held = new Map<string, Kept>();
// the files being written now: a list sent meanwhile waits in `held` for that write to end, so an older list never lands
// after a newer one, and a name typed a letter at a time costs a write per answer, not one per letter
const writing = new Set<string>();
const placeOf = (root: string, dir: string, kind: Kept['kind']) => `${root}\n${dir}\n${kind}`;
// the repo of the board whose frame loaded last, for what that frame sends
let shown: { board: string; root: string } | null = null;

const written = (root: string, dir: string, k: Kept) =>
  k.kind === 'readBack'
    ? Fenmyr.protoWriteReadBack({ root, dir, yes: k.yes })
    : Fenmyr.protoWriteOwnCases({ root, dir, json: JSON.stringify(k.cases) });

async function keep(root: string, dir: string, k: Kept) {
  const place = placeOf(root, dir, k.kind);
  held.set(place, k);
  if (writing.has(place)) return;
  writing.add(place);
  try {
    for (let next = held.get(place); next !== undefined; next = held.get(place)) {
      const r = await written(root, dir, next);
      if (r.kind === 'busy') return;
      if (held.get(place) === next) held.delete(place);
    }
    hooks.kept(root);
  } finally {
    writing.delete(place);
  }
}

// what a build held of one file, written now, and what it was
async function flush(root: string, dir: string, kind: Kept['kind']) {
  const waiting = held.get(placeOf(root, dir, kind));
  if (waiting) await keep(root, dir, waiting).catch(hooks.failed);
  return waiting;
}

/** A process prototype's frame that has just loaded is told which readings of its board were said to be right, and the
 *  person's own cases. Cases that can't be read are not told, so the frame never sends a list without them. */
export async function sendChecks(b: Prototype, root: string, frame: HTMLIFrameElement) {
  if (b.proto.kind !== 'process') return;
  shown = { board: b.id, root };
  const { dir } = b.proto;
  const yesHeld = await flush(root, dir, 'readBack'),
    casesHeld = await flush(root, dir, 'cases');
  // one that can't be read asks again, which costs a press
  const yes =
    yesHeld?.kind === 'readBack' ? yesHeld.yes : await Fenmyr.protoReadBack({ root, dir }).catch((): string[] => []);
  frame.contentWindow?.postMessage({ fenmyrReadBack: { yes } }, '*');
  const cases =
    casesHeld?.kind === 'cases' ? casesHeld.cases : await Fenmyr.protoOwnCases({ root, dir }).catch(hooks.failed);
  if (cases) frame.contentWindow?.postMessage({ fenmyrOwnCases: { cases } }, '*');
}

// the keys a frame sent, or none when any of them is not one
function keysOf(x: unknown): string[] | null {
  if (!Array.isArray(x) || x.length > MOST) return null;
  const keys = x.filter((k): k is string => typeof k === 'string' && KEY.test(k));
  return keys.length === x.length ? keys : null;
}

// words a frame sent for Myra's chat, or none when they are not
const wordsOf = (x: unknown): string | null =>
  typeof x === 'string' && x.trim() !== '' && x.length <= MOST_WORDS ? x.trim() : null;

/** What a process's frame sent of what the person checks it against, for `b`'s board, which is open: a list of yes keys or
 *  of cases to keep, a reading that is not right, or a case that didn't go as expected. The line to log when it was refused,
 *  and none when it was taken or is none of these. The host reads each case in full before it keeps the list. */
export function checksFromFrame(b: Prototype, d: Record<string, unknown>): string | undefined {
  const here = shown?.board === b.id ? shown.root : undefined;
  switch (d.type) {
    case 'readBack': {
      const yes = keysOf(d.yes);
      if (!yes) return 'The preview sent readings of the board that don’t read.';
      if (here) void keep(here, b.proto.dir, { kind: 'readBack', yes }).catch(hooks.failed);
      return undefined;
    }
    case 'ownCases': {
      if (!Array.isArray(d.cases) || d.cases.length > MOST_CASES) return 'The preview sent cases that don’t read.';
      if (here) void keep(here, b.proto.dir, { kind: 'cases', cases: d.cases }).catch(hooks.failed);
      return undefined;
    }
    case 'notRight': {
      const words = wordsOf(d.text);
      if (words === null || words.length > 2000) return 'The preview sent a reading of the board that doesn’t read.';
      hooks.wrong(words);
      return undefined;
    }
    case 'ownCaseWrong': {
      const note = wordsOf(d.text);
      if (note === null) return 'The preview sent a case that doesn’t read.';
      hooks.caseWrong(note);
      return undefined;
    }
    default:
      return undefined;
  }
}

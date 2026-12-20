// Myra's chat as a board stores it: each message, and the buttons of the kinds that outlast the window, as data.
import { MAX_FILES } from './askFiles.ts';
import { type BuildRecord, readBuildRecord } from './build.ts';
import type { ChangeSet } from './changes.ts';
import { type ContextUse, readContextUse } from './contextFit.ts';
import { DEVICES, type Proto } from './repos.ts';

// A button that is saved with its message, so it comes back when the chat or the board opens again. Buttons that only
// make sense once (Install, Link a repo) stay closures and are not stored.
export type ChatAction =
  // sends `text` as the person's question
  | { kind: 'next'; text: string }
  // What a reply changed and its id: Show on board, and Undo while its before-states are still in memory. lines: the
  // summary as worded when the reply landed, which replies from before it was kept don't have.
  | { kind: 'changes'; reply: string; set: StoredChangeSet; lines?: string[] }
  // a card a build came from
  | { kind: 'source'; card: string }
  // A build's buttons, shown only while `board`, the prototype it built, is open. Undo puts the folder back as it was
  // before the build, so only the newest build's Undo shows: an older one would undo the builds after it too. `build`
  // names the build, which boards from before it was kept don't have.
  | { kind: 'buildUndo'; board: string; snapshot: string; build?: string }
  // a commit takes the whole folder, so it too shows only under the newest build, which `build` names
  | { kind: 'commit'; board: string; message: string; build?: string }
  // Explain the code, under the newest build until it is pressed once. files: the build's, at most 40, so the run never
  // looks up a record the chat may have trimmed
  | { kind: 'explain'; board: string; build: string; files: string[] }
  // a build's block: what was asked, how far it got and how it ended
  | BuildRecord
  // what she read for this reply: notes from a vault, and pages on the web
  | { kind: 'read'; notes: ReadNote[]; pages: WebPage[] }
  // A plan she showed before changing the board, with its steps as worded then. Its buttons show only while it waits,
  // in memory. ended: how it stopped waiting; one with none that no longer waits was dropped unanswered. left: Do it
  // found every card it would change changed since, so nothing landed. superseded: replaced by an answer that landed at
  // once, under Skip plans.
  | { kind: 'plan'; plan: string; steps: string[]; ended?: PlanEnd }
  // Her offer of a prototype board for a request that needs code, kept so it still works when the chat or the app opens
  // again. Its buttons show while `board`, where the cards it is made from are, is open.
  | { kind: 'offer'; board: string; offer: ProtoOffer }
  // what a reply's board was trimmed of to fit the model's window, kept so its box and its Select these cards come back
  // with the chat. Only a reply whose board was trimmed has one.
  | { kind: 'context'; use: ContextUse }
  // Show me under her line about sketches with no names, which steps through the board's unnamed sketches as they are
  // when it is drawn and pressed, so it needs nothing kept but its place
  | { kind: 'sketches' }
  // Her guesses at names for sketches that have none, kept with her line so they come back with the chat: each is the pen
  // strokes it goes round and the name. Whether the strokes are still there and still unnamed is looked at when it is used,
  // on `board`, where they are.
  | { kind: 'nameSketches'; board: string; guesses: SketchGuess[] };

export type PlanEnd = 'done' | 'left' | 'cancelled' | 'replaced' | 'superseded';
const ENDS: readonly PlanEnd[] = ['done', 'left', 'cancelled', 'replaced', 'superseded'];

/** What she offers to make. project and folder: by name, else the open board's project and its first prototyping
 *  folder. from: ids of the cards on her offer's board it is made from, maybe none. build: the first build request.
 *  vibe: her reading of the cards' mood, when the offer comes from a /vibe, so Start and build makes a vibe build. kind:
 *  a process, which is always React and has no device of her choosing. */
export type ProtoOffer = {
  name: string;
  stack: Proto['stack'];
  kind?: Proto['kind'];
  device?: NonNullable<Proto['device']>;
  purpose?: string;
  project?: string;
  folder?: string;
  from: string[];
  build: string;
  vibe?: string;
};

/** A name she suggests for a sketch: the ids of its pen strokes, as she gave them, and what to call it. */
export type SketchGuess = { strokes: string[]; name: string };

// vault: the vault's id; rel: the note's path in it
export type ReadNote = { vault: string; rel: string; title: string };
export type WebPage = { url: string; title: string };

// Only http and https open in the browser. A page comes from model output and from the board file, so both read it
// here. Control and bidi characters go from the title, since an override can make "gpj.exe" read as "exe.jpg".
const MAX_URL = 2048,
  MAX_TITLE = 300,
  UNSAFE = /[\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;
export function webPage(url: string, title: string): WebPage | null {
  if (url.length > MAX_URL) return null;
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== 'http:' && protocol !== 'https:') return null;
    const clean = clip(title.replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim(), MAX_TITLE);
    return { url, title: clean || hostname };
  } catch {
    return null;
  }
}

// What she names a board, folder or project: one line of at most `n` characters, with what an override could hide in
// it gone. Nothing for a value that is not text.
export const nameLine = (x: unknown, n: number) =>
  typeof x === 'string' ? clip(x.replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim(), n) : '';

/** The most characters she gives a board, folder, project or sketch for a name. */
export const NAME_MAX = 60;

// at most `n` characters, the last an ellipsis when it was cut
export function clip(s: string, n: number) {
  const chars = Array.from(s);
  if (chars.length <= n) return s;
  const kept = chars.slice(0, n - 1).join('');
  return `${kept.trimEnd()}…`;
}

// A ChangeSet as her line keeps it: a list with nothing in it is left out.
export type StoredChangeSet = {
  added?: string[];
  moved?: string[];
  edited?: string[];
  removed?: string[];
  relaid?: Record<string, string[]>;
  wires?: { added?: string[]; removed?: string[] };
  skipped?: string[];
};

// who: 'me' or 'myra'; t: when it was said; stopped: the person stopped her before this question was answered
export type ChatMsg = { who: string; text: string; t: number; acts?: ChatAction[]; stopped?: true };
/** The builds in a chat that started, oldest first. One still waiting its turn has no start and isn't one yet. */
export const startedBuilds = (chat: readonly ChatMsg[]): BuildRecord[] =>
  chat.flatMap(m => m.acts ?? []).filter((x): x is BuildRecord => x.kind === 'build' && !!x.start);

// an earlier chat, put away by New chat
export type SavedChat = { id: string; title: string; t: number; msgs: ChatMsg[] };

/** A long paste held as a chip until the message goes. */
type PastedText = { id: string; text: string };

/** What the person was writing to Myra on a board and hadn't sent: the words in her input and the long pastes that
 *  became chips. `pasted` is left out when there are none, so a file from before it is read as it is. */
export type ChatDraft = { text: string; pasted?: PastedText[] };

/** The most characters a board file keeps of one draft, typed words and pasted texts together. Every card edit rewrites
 *  the file, so it is not unbounded. */
export const DRAFT_MAX = 100_000;

/** The host refuses a text file with a NUL in it, so a paste loses its NULs before it can become a chip. */
export const withoutNul = (text: string) => text.replaceAll('\0', '');

/** A stored draft, or undefined when it is missing, empty, too long or malformed. A bad pasted entry drops alone. */
export function readDraft(x: unknown): ChatDraft | undefined {
  if (!isRecord(x) || typeof x.text !== 'string') return undefined;
  const ids = new Set<string>(),
    pasted = (Array.isArray(x.pasted) ? x.pasted : [])
      .flatMap((p: unknown) => {
        const text = isRecord(p) && typeof p.text === 'string' ? withoutNul(p.text) : '';
        if (!isRecord(p) || typeof p.id !== 'string' || !text || ids.has(p.id)) return [];
        ids.add(p.id);
        return [{ id: p.id, text }];
      })
      .slice(0, MAX_FILES);
  const size = pasted.reduce((n, p) => n + p.text.length, x.text.length);
  if ((!x.text && !pasted.length) || size > DRAFT_MAX) return undefined;
  return pasted.length ? { text: x.text, pasted } : { text: x.text };
}

type Fields = Record<string, unknown>;
const isRecord = (x: unknown): x is Fields => typeof x === 'object' && x !== null;
const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every(s => typeof s === 'string');

const LISTS: readonly ('added' | 'moved' | 'edited' | 'removed' | 'skipped')[] = [
  'added',
  'moved',
  'edited',
  'removed',
  'skipped',
];

export function storedSet(set: ChangeSet): StoredChangeSet {
  const out: StoredChangeSet = {},
    wires: NonNullable<StoredChangeSet['wires']> = {};
  for (const k of LISTS) if (set[k].length) out[k] = set[k];
  if (Object.keys(set.relaid).length) out.relaid = set.relaid;
  if (set.wires.added.length) wires.added = set.wires.added;
  if (set.wires.removed.length) wires.removed = set.wires.removed;
  if (wires.added || wires.removed) out.wires = wires;
  return out;
}

// a list that is left out reads as empty
const ids = (x: unknown): string[] | null => (x === undefined ? [] : strings(x) ? x : null);

function readChangeSet(x: unknown): StoredChangeSet | null {
  if (!isRecord(x)) return null;
  const { wires = {}, relaid = {} } = x;
  if (!isRecord(wires) || !isRecord(relaid)) return null;
  const [added, moved, edited, removed, skipped, wiresAdded, wiresRemoved] = [
    x.added,
    x.moved,
    x.edited,
    x.removed,
    x.skipped,
    wires.added,
    wires.removed,
  ].map(ids);
  const laid: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(relaid)) {
    if (!strings(v)) return null;
    laid[k] = v;
  }
  if (!added || !moved || !edited || !removed || !skipped || !wiresAdded || !wiresRemoved) return null;
  return storedSet({
    added,
    moved,
    edited,
    removed,
    relaid: laid,
    wires: { added: wiresAdded, removed: wiresRemoved },
    skipped,
  });
}

const readNote = (x: unknown): ReadNote | null =>
  isRecord(x) && typeof x.vault === 'string' && typeof x.rel === 'string' && typeof x.title === 'string'
    ? { vault: x.vault, rel: x.rel, title: x.title }
    : null;
const readPage = (x: unknown): WebPage | null =>
  isRecord(x) && typeof x.url === 'string' && typeof x.title === 'string' ? webPage(x.url, x.title) : null;
// a bad entry drops alone; a list that is left out reads as empty
const entries = <T>(x: unknown, read: (x: unknown) => T | null): T[] =>
  (Array.isArray(x) ? x : []).map(read).filter(e => e !== null);

const MAX_BUILD = 8000,
  MAX_VIBE = 12000,
  MAX_FROM = 80;
const oneLine = (x: unknown, n: number) => (typeof x === 'string' ? clip(x.replace(/\s+/g, ' ').trim(), n) : '');

/** An offer as the app keeps it, from her reply or from the board file: null without a name or a build request. */
export function readOffer(x: unknown): ProtoOffer | null {
  if (!isRecord(x)) return null;
  const name = oneLine(x.name, 60),
    build = typeof x.build === 'string' ? clip(x.build.trim(), MAX_BUILD) : '';
  if (!name || !build) return null;
  const process = x.kind === 'process',
    device = process ? undefined : DEVICES.find(d => d === x.device),
    purpose = oneLine(x.purpose, 300),
    project = oneLine(x.project, 200),
    folder = oneLine(x.folder, 200),
    vibe = typeof x.vibe === 'string' ? clip(x.vibe.trim(), MAX_VIBE) : '';
  return {
    name,
    stack: x.stack === 'html' && !process ? 'html' : 'react',
    ...(process ? { kind: 'process' as const } : {}),
    ...(device ? { device } : {}),
    ...(purpose ? { purpose } : {}),
    ...(project ? { project } : {}),
    ...(folder ? { folder } : {}),
    from: strings(x.from) ? [...new Set(x.from)].slice(0, MAX_FROM) : [],
    build,
    ...(vibe ? { vibe } : {}),
  };
}

/** At most this many sketches are named from one reply, so one line from her stays a few suggestions. */
export const MAX_GUESSES = 3;

// a guess with no strokes, a name that says nothing, or either of the wrong kind is no guess
function readGuess(x: unknown): SketchGuess | null {
  if (!isRecord(x) || !strings(x.strokes)) return null;
  const name = nameLine(x.name, NAME_MAX);
  return x.strokes.length && name ? { strokes: x.strokes, name } : null;
}

/** Her guesses from her reply or from the board file: a bad entry drops alone, and only the first MAX_GUESSES stay. */
export const readGuesses = (x: unknown): SketchGuess[] => entries(x, readGuess).slice(0, MAX_GUESSES);

/** How many of a build's files Explain the code names to Claude Code. */
export const MAX_EXPLAINED = 40;

// One reader per kind. The mapped type makes a kind without a reader fail the type check.
const READ: { [K in ChatAction['kind']]: (x: Fields) => Extract<ChatAction, { kind: K }> | null } = {
  next: x => (typeof x.text === 'string' ? { kind: 'next', text: x.text } : null),
  changes: x => {
    const set = readChangeSet(x.set);
    if (typeof x.reply !== 'string' || !set) return null;
    return { kind: 'changes', reply: x.reply, set, ...(strings(x.lines) ? { lines: x.lines } : {}) };
  },
  source: x => (typeof x.card === 'string' ? { kind: 'source', card: x.card } : null),
  buildUndo: x =>
    typeof x.board === 'string' && typeof x.snapshot === 'string'
      ? {
          kind: 'buildUndo',
          board: x.board,
          snapshot: x.snapshot,
          ...(typeof x.build === 'string' ? { build: x.build } : {}),
        }
      : null,
  commit: x =>
    typeof x.board === 'string' && typeof x.message === 'string'
      ? {
          kind: 'commit',
          board: x.board,
          message: x.message,
          ...(typeof x.build === 'string' ? { build: x.build } : {}),
        }
      : null,
  explain: x =>
    typeof x.board === 'string' && typeof x.build === 'string'
      ? {
          kind: 'explain',
          board: x.board,
          build: x.build,
          files: strings(x.files) ? x.files.slice(0, MAX_EXPLAINED) : [],
        }
      : null,
  build: readBuildRecord,
  read: x => {
    const notes = entries(x.notes, readNote),
      pages = entries(x.pages, readPage);
    return notes.length || pages.length ? { kind: 'read', notes, pages } : null;
  },
  plan: x => {
    const ended = ENDS.find(e => e === x.ended);
    if (typeof x.plan !== 'string' || !strings(x.steps)) return null;
    return { kind: 'plan', plan: x.plan, steps: x.steps, ...(ended ? { ended } : {}) };
  },
  offer: x => {
    const offer = readOffer(x.offer);
    return typeof x.board === 'string' && offer ? { kind: 'offer', board: x.board, offer } : null;
  },
  context: x => {
    const use = readContextUse(x.use);
    return use ? { kind: 'context', use } : null;
  },
  sketches: () => ({ kind: 'sketches' }),
  nameSketches: x => {
    const guesses = readGuesses(x.guesses);
    return typeof x.board === 'string' && guesses.length ? { kind: 'nameSketches', board: x.board, guesses } : null;
  },
};

const isKind = (k: unknown): k is ChatAction['kind'] => typeof k === 'string' && Object.hasOwn(READ, k);

// A kind this version doesn't know, from a newer one, is dropped like a bad entry; the message stays either way.
function readAction(x: unknown): ChatAction | null {
  if (!isRecord(x) || !isKind(x.kind)) return null;
  return READ[x.kind](x);
}

export function readMsgs(x: unknown): ChatMsg[] {
  return (Array.isArray(x) ? x : []).filter(isRecord).map(m => {
    const msg: ChatMsg = {
        who: typeof m.who === 'string' ? m.who : 'myra',
        text: typeof m.text === 'string' ? m.text : '',
        t: typeof m.t === 'number' ? m.t : 0,
      },
      acts = Array.isArray(m.acts) ? m.acts.map(readAction).filter(a => a !== null) : [];
    // no key at all when none are left, so a board from before stored buttons saves back as it was
    if (acts.length) msg.acts = acts;
    if (m.stopped === true) msg.stopped = true;
    return msg;
  });
}

export const readChats = (x: unknown): SavedChat[] =>
  (Array.isArray(x) ? x : []).filter(isRecord).map(c => ({
    id: typeof c.id === 'string' ? c.id : '',
    title: typeof c.title === 'string' ? c.title : 'Chat',
    t: typeof c.t === 'number' ? c.t : 0,
    msgs: readMsgs(c.msgs),
  }));

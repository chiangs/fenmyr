import { BOARD_FORMAT, formatOf, upgradeBoard, upgradeCard } from './boardFormat.ts';
import { repair } from './boardInvariants.ts';
import { type CardType, fieldsRead, type GuideRole, isCardType, sizeOf } from './cardTypes.ts';
import { type ChatDraft, type ChatMsg, readChats, readDraft, readMsgs, type SavedChat } from './chat.ts';
import { type KeptClash, readClashes } from './clashes.ts';
import { mintId } from './mintId.ts';
import { type Newer, setAside } from './newer.ts';
import type { SongDetails } from './ops.ts';
import { readWires } from './readWires.ts';
import { type Capture, type Proto, readProto, readRepoLink } from './repos.ts';
import type { SpotifyDetails } from './spotifyPage.ts';

// What each kind of card adds. Cards also hold per-type options these fields don't list yet; typing the renderer modules adds them.
// a point on a pen path: r rounds a sharp corner; ix, iy and ox, oy are its curve handles in and out
export type InkPoint = [x: number, y: number, t?: number];
export type PathPoint = { x: number; y: number; r?: number; ix?: number; iy?: number; ox?: number; oy?: number };

type RecordingFields = {
  src?: string;
  dur?: number;
  rec?: boolean;
  count?: number | string;
  starting?: boolean;
  paused?: boolean;
  transcript?: string; // the words the recording was written out as
  // why the words couldn't be written out, shown in place of them
  txNote?: string;
};

type CardFields = {
  // rich: body is in the note dialect (src/web/richtext/dialect.ts)
  note: { title?: string; body?: string; myra?: boolean; myraMv?: string; myraImg?: string; rich?: true };
  // an item's id and order key (orderOnBoard.ts)
  checklist: { title?: string; items?: { t: string; done?: boolean; id?: string; ord?: string }[] };
  bigTitle: { text?: string };
  image: {
    src?: string;
    crop?: { x: number; y: number; w: number; h: number };
    cropEdit?: boolean;
    // set when it's a capture of a prototype's preview
    capture?: Capture;
  };
  link: { url?: string; title?: string; description?: string; image?: string; loading?: boolean; draft?: string };
  // autoName: the name follows the colour until someone names it
  colour: { hex: string; name?: string; hideName?: boolean; hideHex?: boolean; autoName?: boolean };
  collection: {
    name?: string;
    kids: string[];
    cols?: number;
    kanban?: boolean;
    head?: boolean;
    // a count of the cards inside, shown in the header
    count?: boolean;
    // which column each card sits in, by card id, and each column's name and card limit (0: none)
    colOf?: Record<string, number>;
    colNames?: string[];
    colLimit?: number[];
    // each card's order key inside, by card id; each column's id, beside its name; and each column's order key, by its id
    // (orderOnBoard.ts)
    kidOrd?: Record<string, string>;
    colIds?: string[];
    colOrd?: Record<string, string>;
  };
  doc: { title?: string; doc?: unknown; body?: string; role?: GuideRole; ignoreRepo?: true };
  canvas: { title?: string; board?: string };
  // squig: a line's style (straight, wavy, zigzag, loopy); waves, round and wobble shape it; lw: its width
  shape: {
    text?: string;
    shape?: string;
    fill?: string;
    squig?: string;
    waves?: number;
    round?: number;
    wobble?: number;
    lw?: number;
  };
  stamp: { src?: string; emoji?: string; mv?: string };
  voiceMemo: RecordingFields & { title?: string; ready?: boolean; wave?: number[] };
  video: RecordingFields & {
    title?: string;
    muted?: boolean;
    txShown?: boolean;
    saving?: boolean;
    pct?: number;
    camErr?: string;
    camRest?: boolean;
    vert?: boolean;
    ready?: boolean;
    poster?: string;
    // recorded wide with flip on, so it plays back mirrored
    mirror?: boolean;
    // the video was left out of the zip this came from
    notIncluded?: true;
    vw?: number;
    vh?: number;
  };
  // kind: track, album, playlist, episode, show or artist; sid: Spotify's id for it; the rest is what its page says and a lookup found
  spotify: SpotifyDetails &
    SongDetails & {
      url?: string;
      title?: string;
      description?: string;
      image?: string;
      kind?: string;
      sid?: string;
      loading?: boolean;
      draft?: string;
    };
  // pts: x, y and when it was drawn (ms); size: a number, or s / m / l in older drawings
  drawing: { pts: InkPoint[]; pen?: string; size?: number | string; ink?: string; ow: number; oh: number };
  // device: the screen it's sized for (iPhone, Desktop…)
  screen: { name?: string; device?: string; fill?: string };
  // look: a sketch's section, a dashed outline round its strokes instead of the frosted glass
  section: { name?: string; look?: 'sketch' };
  box: { img?: string; src?: string; fill?: string; opacity?: number };
  text: { text?: string; size?: number; weight?: number };
  // icon: the id of the glyph it draws
  icon: { icon?: string; fill?: string };
  font: { font?: string; sample?: string };
  vaultNote: {
    title?: string;
    vault?: string;
    path?: string;
    excerpt?: string;
    side?: string;
    blocked?: boolean;
    missing?: boolean;
    props?: [string, string][];
    // the note's text was left out of the zip this came from
    notIncluded?: true;
    // the zip this came from never carries the vault link, so there is nothing to read the note from again
    unlinked?: true;
  };
  penShape: { pts: PathPoint[]; closed?: boolean; fill?: string; ow: number; oh: number };
  // a card this build can't read, as it was in the file: written back as it was, with this card's id and place and size
  unknown: { original: Record<string, unknown> };
};

// Fields Myra and the selection bar can set on any kind of card, so they live here.
type CardBase = Newer & {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  rot?: number;
  color?: string;
  onFrame?: string;
  // cards grouped together share this id and move as one
  group?: string;
  hex?: string;
  font?: string;
  // a named text size (s, l, xl) or the exact scale left by Shift-resizing
  fs?: string | number;
  due?: string;
  tags?: string[];
  // the little handwritten label above a card, for the types that offer one (not `noLabel` in cardTypes.ts)
  label?: string;
  // the height someone gave a note or checklist themselves; fitting the words never shrinks it below this
  userH?: number;
  bold?: boolean;
  italic?: boolean;
  under?: boolean;
  strike?: boolean;
  hidden?: boolean;
  asks?: true; // questions to ask the people who do a process's steps, so no step itself, and nor is a copy
  fixedW?: boolean;
  tilted?: boolean;
  align?: string;
  tcase?: string;
  lh?: number;
  ls?: number;
  stroke?: string;
  sw?: number;
  sdash?: boolean | string;
  dl?: number;
  dg?: number;
  cap?: string;
  radius?: number;
  // the corners it was made with, which Reset in the selection bar's Corners goes back to
  startRadius?: number;
  tc?: string;
  locked?: boolean;
  txNote?: string;
  paused?: boolean;
  // a name given in the Layers panel, and a group's name (kept on each card in the group)
  ln?: string;
  gn?: string;
  tie?: string; // shared by cards that went into Unsorted joined by wires, so they come back out together
  // where it stands among the board's cards, back to front, or among Unsorted's (orderOnBoard.ts)
  ord?: string;
};

export type Card = { [T in CardType]: CardBase & { type: T } & CardFields[T] }[CardType];
export type CardOf<T extends CardType> = Extract<Card, { type: T }>;

export type View = { x: number; y: number; z: number };
export type Wire = Newer & {
  id: string;
  a: string;
  b: string;
  arrow?: boolean | 'both'; // true: an arrowhead at b; 'both': at a and b (src/shared/wireArrow.ts)
  pa?: { u: number; v: number }; // pa, pb: an end pinned to a spot on its card's edge (fractions of its width and height)
  pb?: { u: number; v: number };
  bend?: number; // how far it curves
  angled?: true; // drawn with square corners; its bend is kept, so Curved brings the curve back
  turn?: number; // where an angled wire's middle segment sits, from 0 at end a to 1 at end b; halfway when unset
  w?: number; // its weight (2, 4 or 6)
  color?: string;
  dash?: boolean;
  label?: string; // its words (src/shared/wireLabel.ts)
  kind?: string; // what sort of connection it is: 'flow' or 'hierarchy', none for plain (src/shared/wireKind.ts)
};

// What a board or project may read from one vault: '' in folders is the whole vault; ai lets Myra send matching notes to Claude.
export type VaultGrant = { vault: string; folders: string[]; ai: boolean; write: boolean; writeTo: string };

type BoardBase = {
  id: string;
  v?: number; // the format it was written in (src/shared/boardFormat.ts)
  name: string;
  color?: string;
  cards: Card[];
  wires: Wire[];
  tray: Card[];
  trayWires?: Wire[];
  palette?: { hex: string; name?: string }[];
  view?: View;
  folder?: string | null;
  parent?: string | null;
  tags?: string[];
  bg?: unknown;
  chat?: ChatMsg[];
  chats?: SavedChat[];
  // the unsent words in Myra's input, kept only while chats are kept with the board
  chatDraft?: ChatDraft;
  // its own vault access; without it the board follows its project
  vaultAccess?: VaultGrant[];
  // what another computer changed here too, waiting for the person to look (clashes.ts)
  clashes?: KeptClash[];
};
type BoardKind = { kind?: undefined; proto?: undefined } | { kind: 'prototype'; proto: Proto };
export type Board = BoardBase & BoardKind;

// A board as read from disk: older or hand-written files can lack any list, and opening one fills them in.
export type StoredBoard = Partial<BoardBase> & { id: string } & BoardKind;

export type Project = {
  id: string;
  name: string;
  color?: string;
  open?: boolean;
  cover?: string;
  vaults?: VaultGrant[];
  // the git repo its prototypes are written to, by absolute path on this computer, and its copy on GitHub with the gh
  // account that reaches it. made: Fenmyr made the folder (Use this folder, or Get it from GitHub), so it may go to the
  // trash with the project when nothing else is left in it
  repo?: { path: string; made?: true; github?: { owner: string; name: string; account: string } };
};
export type Folder = Newer & {
  id: string;
  name: string;
  project?: string | null;
  parent?: string | null;
  open?: boolean;
  cover?: string;
  // a prototyping folder holds only prototype boards; a linked project's one Not synced folder holds what stays on this
  // computer (boardHome.ts)
  kind?: 'prototyping' | 'notSynced';
};
export type BoardOrder = Record<string, string[]>;
type Library = { projects: Project[]; folders: Folder[]; order: BoardOrder };

export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isNamed = <T extends { id: string; name: string }>(x: unknown): x is T =>
  isRecord(x) && typeof x.id === 'string' && typeof x.name === 'string';

const isNum = (x: unknown) => typeof x === 'number' && Number.isFinite(x);

// Checks what every card needs plus the fields a type can't do without; the optional per-type fields are read where they're used.
export function isCard(x: unknown): x is Card {
  if (!isRecord(x) || typeof x.id !== 'string' || !isCardType(x.type)) return false;
  if (![x.x, x.y, x.w, x.h].every(isNum)) return false;
  if (x.type === 'unknown') return isRecord(x.original);
  if (x.type === 'colour') return typeof x.hex === 'string';
  if (x.type === 'collection') return Array.isArray(x.kids) && x.kids.every(k => typeof k === 'string');
  return true;
}

export const isCardOf = <T extends CardType>(x: unknown, type: T): x is CardOf<T> => isCard(x) && x.type === type;

// cards kept somewhere other than a board (a template, a copy), read the same way; format is the one it was written in
export const readCards = (x: unknown, format: number): Card[] =>
  Array.isArray(x) ? x.map(c => readCard(upgradeCard(c, format))).filter(c => c !== null) : [];

// Anything saved back after opening a board is all it keeps, so a card missing a number gets a default instead of being
// dropped, and a card this build can't read (a type it doesn't know, or a shape that fails the check) is kept as a
// placeholder that holds it as it was: storedCard writes it back. Only a card with no id can't be kept, since nothing could
// address it.
function readCard(x: unknown): Card | null {
  if (!isRecord(x) || typeof x.id !== 'string') return null;
  const type = isCardType(x.type) ? x.type : undefined,
    [width, height] = sizeOf(type ?? 'unknown'),
    num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback),
    place = { x: num(x.x, 0), y: num(x.y, 0), w: num(x.w, width), h: num(x.h, height) },
    filled = {
      ...fieldsRead(x),
      ...place,
      ...(x.type === 'colour' && typeof x.hex !== 'string' ? { hex: '#ffffff' } : {}),
      ...(x.type === 'collection' && !Array.isArray(x.kids) ? { kids: [] } : {}),
    };
  // a placeholder that went through a copy or a move comes back as it was
  if (type && isCard(filled)) return filled;
  return { id: x.id, type: 'unknown', ...place, original: x };
}

// A board file read from disk.
export function parseBoard(file: unknown): StoredBoard | null {
  if (!isRecord(file) || typeof file.id !== 'string') return null;
  const raw = upgradeBoard(file);
  const cards = (x: unknown) => (Array.isArray(x) ? x.map(readCard).filter(c => c !== null) : undefined);
  const proto = raw.kind === 'prototype' ? readProto(raw.proto) : null;
  const board: StoredBoard = {
    ...raw,
    id: file.id,
    ...(proto ? { kind: 'prototype', proto } : { kind: undefined, proto: undefined }),
  };
  // a missing list is left out, not set to undefined: openBoard spreads the board over its empty lists, and an undefined key would replace them
  const set = <K extends keyof StoredBoard>(key: K, value: StoredBoard[K]) =>
    value ? Reflect.set(board, key, value) : Reflect.deleteProperty(board, key);
  for (const k of ['cards', 'tray'] as const) set(k, cards(raw[k]));
  set('vaultAccess', readGrants(raw.vaultAccess));
  set('chat', Array.isArray(raw.chat) ? readMsgs(raw.chat) : undefined);
  set('chats', Array.isArray(raw.chats) ? readChats(raw.chats) : undefined);
  set('chatDraft', readDraft(raw.chatDraft));
  set('clashes', readClashes(raw.clashes));
  // a newer build's wires stay as written, as what an end may name is its to say; otherwise clashing ids and loose ends are mended here
  if (formatOf(raw) <= BOARD_FORMAT) {
    for (const k of ['wires', 'trayWires'] as const) set(k, Array.isArray(raw[k]) ? readWires(raw[k]) : undefined);
    repair(board, mintId);
  }
  return board;
}

function readGrants(x: unknown): VaultGrant[] | undefined {
  if (!Array.isArray(x)) return undefined;
  return x.filter(isRecord).flatMap(g =>
    typeof g.vault === 'string'
      ? [
          {
            vault: g.vault,
            folders: Array.isArray(g.folders) ? g.folders.filter(f => typeof f === 'string') : [],
            ai: g.ai === true,
            write: g.write === true,
            writeTo: typeof g.writeTo === 'string' ? g.writeTo : 'Myra',
          },
        ]
      : [],
  );
}

function readProject(x: unknown): Project[] {
  if (!isNamed<Project>(x)) return [];
  const p: Project = { ...x };
  const vaults = readGrants(Reflect.get(x, 'vaults'));
  if (vaults) p.vaults = vaults;
  else delete p.vaults;
  const repo = readRepoLink(Reflect.get(x, 'repo'));
  if (repo) p.repo = repo;
  else delete p.repo;
  return [p];
}

function readFolder(x: unknown): Folder[] {
  if (!isNamed<Folder>(x)) return [];
  // a folder's tick for the repo came and went before any release, so a library written between holds one
  const known = { kind: { ok: (k: unknown) => k === 'prototyping' || k === 'notSynced' } },
    { repo: _tick, notSynced: stays, ...rest } = setAside(x, known);
  // beta.4 and earlier keep a folder's fields but drop a kind they don't know, so storedLibrary writes the mark twice
  if (x.kind === undefined && stays === true) rest.kind = 'notSynced';
  return [{ ...rest, id: x.id, name: x.name }];
}

// Whatever this returns gets saved back, so it keeps every readable row: one bad row must not empty the library.
export function parseLibrary(raw: unknown): Library {
  if (Array.isArray(raw)) return { projects: [], folders: raw.flatMap(readFolder), order: {} };
  if (!isRecord(raw)) return { projects: [], folders: [], order: {} };
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  const order: BoardOrder = {};
  if (isRecord(raw.order))
    for (const [k, v] of Object.entries(raw.order)) order[k] = list(v).filter(id => typeof id === 'string');
  return {
    projects: list(raw.projects).flatMap(readProject),
    folders: list(raw.folders).flatMap(readFolder),
    order,
  };
}

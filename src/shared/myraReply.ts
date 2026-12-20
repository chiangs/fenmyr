import { z } from 'zod/mini';
import { NAME_MAX, nameLine, type ProtoOffer, readGuesses, readOffer, type WebPage, webPage } from './chat.ts';
import { type LyricTheme, MAX_THEME, PALETTE_ROLES, type VibeReading } from './vibe.ts';
import { KINDS } from './wireKind.ts';

// Myra's reply is model output. A field of the wrong kind is dropped, so the rest of her answer still applies.
const opt = <T extends z.core.$ZodType>(schema: T) => z.catch(z.optional(schema), undefined);
const list = <T extends z.core.$ZodType>(schema: T) => opt(z.array(schema));

const words = z.string();
const num = opt(z.number());
const txt = opt(z.string());
const renamed = z.looseObject({ from: txt, to: txt });

const cardFields = {
  type: txt,
  x: num,
  y: num,
  title: txt,
  text: txt,
  color: txt,
  font: txt,
  body: txt,
  sample: txt,
  transcript: txt,
  hex: txt,
  name: txt,
  label: z.catch(z.optional(z.nullable(z.string())), undefined),
  tags: opt(z.array(z.string())),
  due: z.catch(z.optional(z.nullable(z.string())), undefined),
  in: z.catch(z.optional(z.nullable(z.string())), undefined),
  column: z.catch(z.optional(z.union([z.string(), z.number()])), undefined),
  items: opt(z.array(z.union([z.string(), z.looseObject({ t: z.string(), done: opt(z.boolean()) })]))),
};

const MAX_VIBE_TEXT = 1200;
const MAX_SWATCHES = 12;
const HEX = /^#[0-9a-f]{6}$/;

// a reading's words: a field that is missing or not a string is left empty, and a long one is cut
const clip = z.catch(
  z.pipe(
    z.string(),
    z.transform(s => s.slice(0, MAX_VIBE_TEXT)),
  ),
  '',
);
const swatch = z.looseObject({ role: z.catch(z.enum(PALETTE_ROLES), 'other'), hex: z.string(), from: clip });

// a bad entry drops alone, so one odd colour doesn't cost her the others
const palette = z.catch(
  z.pipe(
    z.array(z.unknown()),
    z.transform((entries): VibeReading['palette'] =>
      entries
        .flatMap(e => {
          const s = z.safeParse(swatch, e),
            hex = s.success ? s.data.hex.toLowerCase() : '';
          return s.success && HEX.test(hex) ? [{ role: s.data.role, hex, from: s.data.from }] : [];
        })
        .slice(0, MAX_SWATCHES),
    ),
  ),
  [],
);

const MAX_THEMES = 12;
const theme = z.looseObject({ card: z.string(), themes: z.string() });

// each song's themes, cut to a few sentences; an entry with no card or no words, or of the wrong kind, drops alone, and a
// reading with none has no such key
const lyricThemes = z.catch(
  z.optional(
    z.pipe(
      z.array(z.unknown()),
      z.transform((entries): LyricTheme[] =>
        entries
          .flatMap(e => {
            const t = z.safeParse(theme, e),
              themes = t.success ? t.data.themes.trim().slice(0, MAX_THEME) : '';
            return t.success && t.data.card && themes ? [{ card: t.data.card, themes }] : [];
          })
          .slice(0, MAX_THEMES),
      ),
    ),
  ),
  undefined,
);

const vibe = z.object({
  mood: clip,
  tensions: clip,
  palette,
  type: clip,
  spacing: clip,
  shape: clip,
  imagery: clip,
  motion: clip,
  voice: clip,
  sketches: clip,
  missed: clip,
  lyricThemes,
});

// How a chart's cards are laid out. A chart is a union on its shape, so a shape with more to say, such as lanes, is one
// more member here and one more case where charts are drawn. A bad entry drops alone, so one odd chart doesn't cost her
// the others.
const laidOut = z.looseObject({ shape: z.enum(['flow', 'tree']), name: txt, cards: z.array(z.string()) });
// swim lanes: one lane for each person or team, with the cards that are their steps. A lane with no name, or whose cards
// are no list, drops alone and leaves the others.
const lane = z.object({ name: z.string(), cards: z.array(z.string()) });
const lanes = z.pipe(
  z.array(z.unknown()),
  z.transform(entries =>
    entries.flatMap(e => {
      const l = z.safeParse(lane, e);
      return l.success && l.data.name.trim() ? [l.data] : [];
    }),
  ),
);
const laneChart = z.looseObject({ shape: z.literal('lanes'), name: txt, lanes });
const chart = z.discriminatedUnion('shape', [laidOut, laneChart]);
const charts = z.catch(
  z.optional(
    z.pipe(
      z.array(z.unknown()),
      z.transform(entries =>
        entries.flatMap(e => {
          const c = z.safeParse(chart, e);
          return c.success ? [c.data] : [];
        }),
      ),
    ),
  ),
  undefined,
);

// her guesses at names for sketches with none: a bad entry drops alone, one with no strokes or no name is no guess, and
// only the first few stay; the rest of the reply is not lost to one odd entry
const nameSketches = z.catch(
  z.optional(
    z.pipe(
      z.array(z.unknown()),
      z.transform(entries => readGuesses(entries)),
    ),
  ),
  undefined,
);

const reply = z.looseObject({
  say: txt,
  confirm: txt,
  animate: txt,
  offerVault: opt(z.boolean()),
  openRepo: txt,
  gitSetup: opt(z.boolean()),
  // followDesign: true ends a vibe build's follow-ups; anything but a boolean leaves it out
  build: opt(z.looseObject({ request: txt, followDesign: opt(z.boolean()) })),
  vibe: opt(vibe),
  // true: they are happy with a vibe build's look, so the app offers to keep it; anything but a boolean leaves it out
  keepLook: opt(z.boolean()),
  // project: whose repo, when it is not the one of the board she was asked on
  git: opt(z.looseObject({ action: txt, message: txt, project: txt })),
  install: opt(z.looseObject({ packages: opt(z.array(z.string())) })),
  // kind: "process" makes a process; anything else, or none, is screens
  newPrototype: opt(
    z.looseObject({ name: txt, kind: txt, stack: txt, purpose: txt, device: txt, project: txt, folder: txt }),
  ),
  offerPrototype: opt(
    z.looseObject({
      name: txt,
      kind: txt,
      stack: txt,
      device: txt,
      purpose: txt,
      project: txt,
      folder: txt,
      from: opt(z.array(z.string())),
      build: txt,
    }),
  ),
  stopTimer: opt(z.boolean()),
  dropPlan: opt(z.boolean()),
  doPlan: opt(z.boolean()),
  timer: opt(z.looseObject({ minutes: num, seconds: num, purpose: txt })),
  useTemplate: opt(z.looseObject({ name: txt, mode: txt })),
  saveTemplate: opt(
    z.looseObject({ name: txt, ids: opt(z.array(z.string())), fromNew: opt(z.boolean()), description: txt, mode: txt }),
  ),
  editTemplate: opt(z.looseObject({ name: txt, newName: txt, description: txt, mode: txt })),
  projects: opt(z.looseObject({ create: list(opt(words)), rename: list(renamed) })),
  boards: opt(z.looseObject({ create: list(opt(words)) })),
  folders: opt(
    z.looseObject({
      // a bad entry drops alone, so one odd name doesn't cost her the others
      create: list(opt(z.union([words, z.looseObject({ name: z.string(), project: txt })]))),
      rename: list(renamed),
      file: list(z.looseObject({ folder: z.string(), project: txt })),
      move: list(z.looseObject({ board: z.string(), folder: txt, project: txt })),
    }),
  ),
  collections: list(
    z.looseObject({
      x: num,
      y: num,
      name: txt,
      color: txt,
      cols: num,
      kanban: opt(z.boolean()),
      columns: opt(z.array(z.string())),
    }),
  ),
  // key: her name for a card she adds in this reply, so connect can join it before it has an id. Only an add has one; a
  // key that is not a string drops alone and the card is still added
  add: list(z.looseObject({ ...cardFields, key: txt })),
  titles: list(z.looseObject({ x: num, y: num, text: txt })),
  place: list(z.looseObject({ id: z.string(), x: num, y: num })),
  move: list(z.looseObject({ id: z.string(), x: num, y: num, color: txt })),
  edit: list(
    z.looseObject({
      ...cardFields,
      id: z.string(),
      description: txt,
      size: txt,
      bold: opt(z.boolean()),
      italic: opt(z.boolean()),
      under: opt(z.boolean()),
      strike: opt(z.boolean()),
    }),
  ),
  remove: list(words),
  // arrow: "end" for an arrowhead at b, "both" for one at each end; any other value leaves the wire without one. label:
  // the words on it. dash: true for a dashed wire, an optional path; anything but a boolean leaves it solid. angled: true
  // for square corners; anything but a boolean leaves it curved. kind: "flow", "hierarchy" or "plain", with the look the
  // bar gives each; any other value leaves the wire plain. a and b: a card's id, or the key of a card she adds in this reply
  connect: list(
    z.union([
      z.tuple([z.string(), z.string()]),
      z.looseObject({
        a: z.string(),
        b: z.string(),
        arrow: opt(z.enum(['end', 'both'])),
        label: txt,
        dash: opt(z.boolean()),
        angled: opt(z.boolean()),
        kind: opt(z.enum(KINDS)),
      }),
    ]),
  ),
  // charts: the cards, by id or by key, that the app lays out evenly, a flow left to right or a tree top down, framed with
  // a name when she gives one, or as swim lanes, each a person with their steps. She gives such cards no x and y, and the
  // wires among them are those she connects
  charts,
  // a wire taken off, found by the two cards it joins, the one from the first to the second before one the other way; both cards stay
  disconnect: list(z.tuple([z.string(), z.string()])),
  // the words on a wire that is already there, found by the two cards it joins, in either order; none takes them off
  wires: list(z.looseObject({ a: z.string(), b: z.string(), label: txt })),
  screens: list(z.unknown()),
  images: list(z.looseObject({ url: z.string(), x: num, y: num, caption: txt })),
  vaultNotes: list(z.looseObject({ vault: txt, path: txt })),
  // a bad entry drops alone, so one odd page doesn't cost her the others
  pages: list(opt(z.looseObject({ url: z.string(), title: txt }))),
  next: list(z.unknown()),
  // nameSketches: names she suggests for sketches that have none, each the ids of the pen strokes it goes round; the app
  // offers them as one button and checks the strokes are still there when it is pressed
  nameSketches,
});

export type MyraReply = z.infer<typeof reply>;
export type Chart = NonNullable<MyraReply['charts']>[number];

/** The cards a chart names, by id or key, in her order: a flow's or a tree's, or those of each lane in turn. */
export const cardsIn = (c: Chart): string[] => (c.shape === 'lanes' ? c.lanes.flatMap(l => l.cards) : c.cards);

export function parseReply(json: unknown): MyraReply {
  const parsed = z.safeParse(reply, json);
  return parsed.success ? parsed.data : {};
}

/** Her offer of a prototype board, or null without a name or a build request. sel: the cards the question was sent
 *  with, which it is made from when she names none. */
export function offerOf(r: MyraReply, sel: readonly string[]): ProtoOffer | null {
  const o = r.offerPrototype;
  return o ? readOffer({ ...o, from: o.from ?? sel }) : null;
}

/** The offer a /vibe reading carries on a board that is not a prototype. Hers gives the name, stack, device and the rest;
 *  the cards, the request and the reading are the app's own, so a reply can't send others. Without a name of hers, it is
 *  named for what they asked to make. */
export function vibeOffer(
  hers: MyraReply['offerPrototype'],
  what: string,
  from: readonly string[],
  reading: string,
): ProtoOffer | null {
  const name = hers?.name?.trim() || what.replace(/^./u, c => c.toUpperCase());
  // a vibe is a look, so it is never a process, whatever she says
  return readOffer({ ...hers, kind: undefined, name, from, build: what, vibe: reading });
}

const MAX_PAGES = 6;

// The pages she says she read that can open in the browser, once each, named by their title or else their site.
export function webPagesOf(r: MyraReply): WebPage[] {
  const out: WebPage[] = [];
  for (const p of r.pages ?? []) {
    const page = p && webPage(p.url, p.title ?? '');
    if (!page || out.some(o => o.url === page.url)) continue;
    out.push(page);
    if (out.length === MAX_PAGES) break;
  }
  return out;
}

// At most this many boards or folders from one reply. A board opens as it is made and has no one-click undo, so a list
// longer than a year of months is more likely a slip than a wish.
export const MAX_MADE = 12;

// What she asked to make: the names that can be made, and how many good ones came after the cap.
export type Wanted<T> = { items: T[]; over: number };
export type FolderWish = { name: string; project: string };

const oneLine = (v: unknown) => nameLine(v, NAME_MAX);

function distinct<T>(items: readonly T[], keyOf: (t: T) => string): Wanted<T> {
  const seen = new Set<string>(),
    kept: T[] = [];
  let over = 0;
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    if (kept.length < MAX_MADE) kept.push(item);
    else over++;
  }
  return { items: kept, over };
}

const namesOf = (list: readonly unknown[] = []) =>
  distinct(list.map(oneLine).filter(Boolean), name => name.toLowerCase());

export const boardsToMake = (r: MyraReply) => namesOf(r.boards?.create);
export const projectsToMake = (r: MyraReply) => namesOf(r.projects?.create);

// project: the name of the project it goes in, or none for the one she is in
export function foldersToMake(r: MyraReply): Wanted<FolderWish> {
  const wishes = (r.folders?.create ?? []).flatMap((o): FolderWish[] => {
    const name = oneLine(typeof o === 'string' ? o : o?.name);
    return name ? [{ name, project: oneLine(typeof o === 'string' ? '' : o?.project) }] : [];
  });
  return distinct(wishes, f => `${f.project}\n${f.name}`.toLowerCase());
}
